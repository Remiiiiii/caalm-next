"use client";

import {
	ArrowLeft,
	Check,
	Download,
	FileText,
	Lock,
	ShieldX,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import Avatar from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	DATA_TABLE_BODY_ROW_BASE,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { LoadingSpinner } from "@/components/ui/loading";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

type Decision = "pending" | "keep" | "revoke";

interface ReviewItem {
	$id: string;
	userId: string;
	userName: string | null;
	roleId: string;
	roleName: string | null;
	viaGroupId: string | null;
	groupName: string | null;
	decision: Decision;
	reviewerId: string | null;
	reviewerName: string | null;
	decidedAt: string | null;
	note: string | null;
	appliedAt: string | null;
	isSelf: boolean;
}

interface ReviewSummary {
	total: number;
	pending: number;
	keep: number;
	revoke: number;
	revokeApplied: number;
}

interface ReviewInfo {
	$id: string;
	name: string;
	status: "open" | "closed";
	dueAt?: string | null;
}

const AccessReviewDetail = ({ reviewId }: { reviewId: string }) => {
	const [loading, setLoading] = useState(true);
	const [review, setReview] = useState<ReviewInfo | null>(null);
	const [summary, setSummary] = useState<ReviewSummary | null>(null);
	const [items, setItems] = useState<ReviewItem[]>([]);
	const [pendingDecisions, setPendingDecisions] = useState<
		Record<string, Decision>
	>({});
	const [saving, setSaving] = useState(false);
	const [applyOpen, setApplyOpen] = useState(false);
	const [closeOpen, setCloseOpen] = useState(false);
	const router = useRouter();
	const { toast } = useToast();
	const { orgId } = useOrganization();

	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
				headers: orgHeaders,
			});
			const data = await response.json();
			if (data.success) {
				setReview(data.data.review);
				setSummary(data.data.summary);
				setItems(data.data.items);
				setPendingDecisions({});
			} else {
				toast({
					title: "Error",
					description: data.error || "Failed to load access review",
					variant: "destructive",
				});
			}
		} finally {
			setLoading(false);
		}
	}, [reviewId, orgHeaders, toast]);

	useEffect(() => {
		void load();
	}, [load]);

	const decisionFor = (item: ReviewItem): Decision =>
		pendingDecisions[item.$id] ?? item.decision;

	const hasUnsaved = useMemo(
		() =>
			items.some(
				(item) => !item.appliedAt && decisionFor(item) !== item.decision,
			),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[items, pendingDecisions],
	);

	const saveDecisions = async () => {
		setSaving(true);
		try {
			const decisions = items
				.filter(
					(item) => !item.appliedAt && decisionFor(item) !== item.decision,
				)
				.map((item) => ({ itemId: item.$id, decision: decisionFor(item) }));
			if (decisions.length === 0) return;
			const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({ action: "decide", decisions }),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to save decisions");
			}
			toast({ title: "Saved", description: "Decisions recorded" });
			void load();
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	const applyRevocations = async () => {
		const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", ...orgHeaders },
			body: JSON.stringify({ action: "apply" }),
		});
		const data = await response.json();
		if (!data.success) {
			throw new Error(data.error || "Failed to apply revocations");
		}
		toast({
			title: "Applied",
			description: `${data.data.applied} role${data.data.applied === 1 ? "" : "s"} revoked`,
		});
		void load();
	};

	const closeReview = async () => {
		const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", ...orgHeaders },
			body: JSON.stringify({ action: "close" }),
		});
		const data = await response.json();
		if (!data.success) {
			throw new Error(data.error || "Failed to close review");
		}
		toast({ title: "Closed", description: "Access review closed" });
		void load();
	};

	const exportUrl = (format: "csv" | "pdf") =>
		`/api/admin/access-reviews/${reviewId}/export?format=${format}`;

	if (loading) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<LoadingSpinner
					size="lg"
					label="Loading access review…"
					className="min-h-[240px] !p-0 py-16"
				/>
			</div>
		);
	}

	if (!review) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<div className="py-16 text-center text-slate-600">
					Access review not found
				</div>
			</div>
		);
	}

	const closeBlocked = summary
		? summary.pending > 0
			? "Every item needs a decision before closing."
			: summary.revoke > summary.revokeApplied
				? "Apply the revocations before closing."
				: null
		: null;

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="mb-4 shrink-0 text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30 transition-all duration-300"
				onClick={() => router.push("/dashboard/admin/access-reviews")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>

			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<div className="flex items-center gap-2">
						<h1 className="h1 capitalize sidebar-gradient-text">
							{review.name}
						</h1>
						<Badge variant={review.status === "open" ? "default" : "secondary"}>
							{review.status === "open" ? "Open" : "Closed"}
						</Badge>
					</div>
					{summary ? (
						<p className="mt-2 text-sm text-slate-600 sm:text-base">
							{summary.total} holders · {summary.pending} pending ·{" "}
							{summary.keep} keep · {summary.revoke} revoke (
							{summary.revokeApplied} applied)
						</p>
					) : null}
				</div>
				<div className="flex shrink-0 flex-wrap items-center gap-2">
					<Button
						variant="ghost"
						onClick={() => window.open(exportUrl("csv"), "_blank")}
						className="text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30"
					>
						<Download className="h-4 w-4" />
						Export CSV
					</Button>
					<Button
						variant="ghost"
						onClick={() => window.open(exportUrl("pdf"), "_blank")}
						className="text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30"
					>
						<FileText className="h-4 w-4" />
						Export PDF
					</Button>
				</div>
			</div>

			<Card className="glass-card mt-8 w-full">
				<div className="glass-card-cap" />
				<CardContent className="p-6">
					{items.length === 0 ? (
						<p className="body-2 py-10 text-center text-slate-500">
							Nobody holds the reviewed permissions.
						</p>
					) : (
						<CaalmDataTable className="pb-0">
							<TableHeader className="[&_tr]:border-b-0">
								<TableRow className={DATA_TABLE_HEADER_ROW}>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}>
										Holder
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Role
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Via
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Decision
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody className="[&_tr:last-child>td]:border-b-0">
								{items.map((item) => {
									const decision = decisionFor(item);
									const locked =
										review.status !== "open" || Boolean(item.appliedAt);
									return (
										<TableRow
											key={item.$id}
											className={DATA_TABLE_BODY_ROW_BASE}
										>
											<TableCell className="py-3">
												<div className="flex items-center gap-3">
													<Avatar
														name={item.userName || "Unknown"}
														userId={item.userId}
														size="sm"
													/>
													<span className={DATA_TABLE_PRIMARY_TITLE}>
														{item.userName || "Unknown user"}
													</span>
													{item.isSelf ? (
														<Badge variant="secondary" className="text-xs">
															You
														</Badge>
													) : null}
												</div>
											</TableCell>
											<TableCell className="px-3 py-3 text-sm text-slate-700">
												{item.roleName || item.roleId}
											</TableCell>
											<TableCell className="px-3 py-3 text-sm text-slate-600">
												{item.groupName ? `Group: ${item.groupName}` : "Direct"}
											</TableCell>
											<TableCell className="px-3 py-3">
												{item.appliedAt ? (
													<Badge variant="secondary" className="gap-1 text-xs">
														<ShieldX className="h-3 w-3" />
														Revoked
													</Badge>
												) : locked || item.isSelf ? (
													<span className="text-sm capitalize text-slate-600">
														{decision}
														{item.isSelf ? (
															<span className="ml-1 inline-flex items-center gap-1 text-xs text-slate-400">
																<Lock className="h-3 w-3" />
																Self
															</span>
														) : null}
													</span>
												) : (
													<div className="inline-flex gap-1">
														<Button
															type="button"
															size="sm"
															variant={
																decision === "keep" ? "default" : "ghost"
															}
															className={
																decision === "keep"
																	? "primary-btn h-8 px-2"
																	: "h-8 px-2 text-slate-600"
															}
															onClick={() =>
																setPendingDecisions((prev) => ({
																	...prev,
																	[item.$id]: "keep",
																}))
															}
														>
															<Check className="h-3.5 w-3.5" />
															Keep
														</Button>
														<Button
															type="button"
															size="sm"
															variant={
																decision === "revoke" ? "default" : "ghost"
															}
															className={
																decision === "revoke"
																	? "delete-btn h-8 px-2"
																	: "h-8 px-2 text-slate-600"
															}
															onClick={() =>
																setPendingDecisions((prev) => ({
																	...prev,
																	[item.$id]: "revoke",
																}))
															}
														>
															<X className="h-3.5 w-3.5" />
															Revoke
														</Button>
													</div>
												)}
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</CaalmDataTable>
					)}
				</CardContent>
			</Card>

			{review.status === "open" ? (
				<footer className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
					<p className="text-sm text-slate-600">
						{closeBlocked || "Every item has a decision. Ready to close."}
					</p>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							onClick={saveDecisions}
							disabled={saving || !hasUnsaved}
							className="primary-btn shrink-0"
						>
							{saving ? "Saving…" : "Save decisions"}
						</Button>
						{summary && summary.revoke > summary.revokeApplied ? (
							<Button
								type="button"
								variant="ghost"
								onClick={() => setApplyOpen(true)}
								className="delete-btn shrink-0"
							>
								<ShieldX className="h-4 w-4" />
								Apply revocations
							</Button>
						) : null}
						<Button
							type="button"
							variant="ghost"
							disabled={Boolean(closeBlocked)}
							onClick={() => setCloseOpen(true)}
							className="text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30"
						>
							Close review
						</Button>
					</div>
				</footer>
			) : null}

			<ConfirmDialog
				open={applyOpen}
				onOpenChange={setApplyOpen}
				variant="destructive"
				icon={<ShieldX className="h-5 w-5" aria-hidden />}
				confirmIcon={<ShieldX className="h-4 w-4" aria-hidden />}
				title="Apply revocations"
				description={`This removes the role from everyone marked "revoke" right away.`}
				summaryRows={
					summary
						? [
								{
									label: "To revoke",
									value: String(summary.revoke - summary.revokeApplied),
									lead: true,
								},
							]
						: undefined
				}
				confirmLabel="Apply revocations"
				pendingLabel="Applying…"
				requireStepUp
				onConfirm={applyRevocations}
			/>

			<ConfirmDialog
				open={closeOpen}
				onOpenChange={setCloseOpen}
				icon={<Check className="h-5 w-5" aria-hidden />}
				confirmIcon={<Check className="h-4 w-4" aria-hidden />}
				title="Close access review"
				description="This locks every decision. You can still export evidence afterward."
				confirmLabel="Close review"
				pendingLabel="Closing…"
				onConfirm={closeReview}
			/>
		</div>
	);
};

export default AccessReviewDetail;
