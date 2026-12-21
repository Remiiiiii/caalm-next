"use client";

import {
	ArrowLeft,
	Check,
	Download,
	FileSpreadsheet,
	ShieldX,
	UserRound,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import Avatar from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Label } from "@/components/ui/label";
import { PageIndex } from "@/components/ui/page-index";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
	PERMISSION_DEFINITIONS,
	isSensitivePermission,
} from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { closeBlocker } from "@/lib/rbac/access-review-logic";
import { formatUserLastActiveLabel } from "@/lib/users/user-management-display";
import { cn } from "@/lib/utils";

type Decision = "pending" | "keep" | "revoke";

type QueueFilter =
	| "all"
	| "pending"
	| "keep"
	| "revoke"
	| "attention";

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
	selfEscalated: boolean;
	reviewedPermissionKeys: string[];
	lastActiveAt: string | null;
	otherRoleNames: string[];
}

interface ReviewSummary {
	total: number;
	pending: number;
	keep: number;
	revoke: number;
	revokeApplied: number;
	revokePending: number;
}

interface ReviewInfo {
	$id: string;
	name: string;
	status: "open" | "closed";
	dueAt?: string | null;
	permissionKeys?: string[];
}

const PERM_PAGE_SIZE = 12;

const permByKey = new Map(
	PERMISSION_DEFINITIONS.map((p) => [p.key, p] as const),
);

function decisionLabel(decision: Decision): string {
	if (decision === "keep") return "Keep";
	if (decision === "revoke") return "Revoke";
	return "Pending";
}

const AccessReviewDetail = ({ reviewId }: { reviewId: string }) => {
	const [loading, setLoading] = useState(true);
	const [review, setReview] = useState<ReviewInfo | null>(null);
	const [summary, setSummary] = useState<ReviewSummary | null>(null);
	const [items, setItems] = useState<ReviewItem[]>([]);
	const [activeItemId, setActiveItemId] = useState<string | null>(null);
	const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
	const [searchQuery, setSearchQuery] = useState("");
	const [roleFilter, setRoleFilter] = useState<string>("all");
	const [permPage, setPermPage] = useState(1);
	const [revokeReason, setRevokeReason] = useState("");
	const [deciding, setDeciding] = useState(false);
	const [escalating, setEscalating] = useState(false);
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

	const roleOptions = useMemo(() => {
		const names = new Set<string>();
		for (const item of items) {
			if (item.roleName) names.add(item.roleName);
		}
		return [...names].sort((a, b) => a.localeCompare(b));
	}, [items]);

	const filteredItems = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		return items.filter((item) => {
			if (roleFilter !== "all" && item.roleName !== roleFilter) return false;
			const hay = `${item.userName ?? ""} ${item.roleName ?? ""}`.toLowerCase();
			if (q && !hay.includes(q)) return false;
			if (queueFilter === "pending") return item.decision === "pending";
			if (queueFilter === "keep") return item.decision === "keep";
			if (queueFilter === "revoke") return item.decision === "revoke";
			if (queueFilter === "attention") {
				return item.isSelf && item.decision === "pending";
			}
			return true;
		});
	}, [items, searchQuery, roleFilter, queueFilter]);

	useEffect(() => {
		if (filteredItems.length === 0) {
			setActiveItemId(null);
			return;
		}
		if (!activeItemId || !filteredItems.some((i) => i.$id === activeItemId)) {
			setActiveItemId(filteredItems[0].$id);
		}
	}, [filteredItems, activeItemId]);

	const activeItem =
		filteredItems.find((i) => i.$id === activeItemId) ??
		items.find((i) => i.$id === activeItemId) ??
		null;

	useEffect(() => {
		setPermPage(1);
		setRevokeReason("");
	}, [activeItemId]);

	const permissionRows = useMemo(() => {
		if (!activeItem) return [];
		return activeItem.reviewedPermissionKeys.map((key) => {
			const def = permByKey.get(key);
			return {
				key,
				name: def?.name ?? key,
				description: def?.description?.trim() || "",
				sensitive: isSensitivePermission(key),
			};
		});
	}, [activeItem]);

	const permTotalPages = Math.max(
		1,
		Math.ceil(permissionRows.length / PERM_PAGE_SIZE),
	);
	const permSlice = permissionRows.slice(
		(permPage - 1) * PERM_PAGE_SIZE,
		permPage * PERM_PAGE_SIZE,
	);

	const decidedCount = summary
		? summary.total - summary.pending
		: 0;

	const postDecision = async (
		itemId: string,
		decision: "keep" | "revoke",
		note?: string,
	) => {
		setDeciding(true);
		try {
			const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({
					action: "decide",
					decisions: [{ itemId, decision, note: note?.trim() || undefined }],
				}),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to save decision");
			}
			toast({
				title: "Saved",
				description: "Decision recorded.",
			});
			await load();
			const idx = filteredItems.findIndex((i) => i.$id === itemId);
			const next = filteredItems[idx + 1] ?? filteredItems[idx - 1];
			if (next) setActiveItemId(next.$id);
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setDeciding(false);
		}
	};

	const escalateSelf = async (itemId: string) => {
		setEscalating(true);
		try {
			const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({ action: "reassign", itemId }),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to escalate");
			}
			toast({
				title: "Escalated",
				description: "The campaign owner can decide this row.",
			});
			await load();
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setEscalating(false);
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
		await load();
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
		await load();
	};

	const exportUrl = (format: "csv" | "pdf" | "xlsx") =>
		`/api/admin/access-reviews/${reviewId}/export?format=${format}`;

	const closeBlockedMessage = summary ? closeBlocker(summary) : null;
	const readOnly = review?.status !== "open";

	if (loading) {
		return (
			<div className="page-container space-y-6 py-6">
				<Skeleton className="h-8 w-24" />
				<Skeleton className="h-10 w-72" />
				<GlassCardSkeleton>
					<div className="grid gap-4 lg:grid-cols-[300px_1fr]">
						<Skeleton className="h-64 w-full" />
						<Skeleton className="h-96 w-full" />
					</div>
				</GlassCardSkeleton>
			</div>
		);
	}

	if (!review || !summary) {
		return (
			<div className="page-container py-6">
				<p className="text-center text-slate-600">Access review not found</p>
			</div>
		);
	}

	const selfPending = items.filter(
		(i) => i.isSelf && i.decision === "pending" && !i.selfEscalated,
	).length;

	return (
		<div className="page-container space-y-6 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
				onClick={() => router.push("/dashboard/admin/access-reviews")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>

			<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
				<div>
					<div className="flex flex-wrap items-center gap-2">
						<h1 className="h1 sidebar-gradient-text">{review.name}</h1>
						<span
							className={cn(
								"caalm-pill",
								review.status === "open"
									? "border-green/30 bg-green/10 text-greenInk"
									: "border-slate-300 bg-white/50 text-slate-600",
							)}
						>
							{review.status === "open" ? "Open" : "Closed"}
						</span>
					</div>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="ghost"
						className="border border-white/40 bg-white/20 text-slate-600 hover:bg-white/30"
						onClick={() => window.open(exportUrl("xlsx"), "_blank")}
					>
						<FileSpreadsheet className="h-4 w-4" />
						Export Excel
					</Button>
					<Button
						type="button"
						variant="ghost"
						className="border border-white/40 bg-white/20 text-slate-600 hover:bg-white/30"
						onClick={() => window.open(exportUrl("pdf"), "_blank")}
					>
						<Download className="h-4 w-4" />
						Export PDF
					</Button>
				</div>
			</div>

			<div className="rounded-lg border border-slate-200 bg-white/40 px-4 py-3">
				<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
					<p className="text-sm text-slate-700">
						<span className="font-semibold tabular-nums">{decidedCount}</span> of{" "}
						<span className="tabular-nums">{summary.total}</span> decided
						<span className="text-slate-500">
							{" "}
							· {summary.pending} still need a decision
						</span>
					</p>
					<p className="text-sm text-slate-600">
						{summary.keep} keep · {summary.revoke} revoke ·{" "}
						{summary.revokeApplied} applied
					</p>
				</div>
				<div
					className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
					role="progressbar"
					aria-valuenow={decidedCount}
					aria-valuemin={0}
					aria-valuemax={summary.total}
				>
					<div
						className="h-full bg-[#078FAB] transition-all duration-300"
						style={{
							width:
								summary.total > 0
									? `${Math.round((decidedCount / summary.total) * 100)}%`
									: "0%",
						}}
					/>
				</div>
			</div>

			<div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
				<SearchField
					value={searchQuery}
					onChange={(e) => setSearchQuery(e.target.value)}
					placeholder="Search holders"
					aria-label="Search review queue"
					containerClassName="md:max-w-xs"
				/>
				<SegmentedToggle<QueueFilter>
					value={queueFilter}
					onChange={setQueueFilter}
					ariaLabel="Filter queue"
					tabs={[
						{ value: "all", label: "All", count: items.length },
						{ value: "pending", label: "Pending", count: summary.pending },
						{ value: "keep", label: "Keep", count: summary.keep },
						{ value: "revoke", label: "Revoke", count: summary.revoke },
						{
							value: "attention",
							label: "Needs attention",
							count: selfPending,
						},
					]}
				/>
				<select
					value={roleFilter}
					onChange={(e) => setRoleFilter(e.target.value)}
					className="glass-form-control h-10 max-w-xs text-sm text-slate-700"
					aria-label="Filter by role"
				>
					<option value="all">All roles</option>
					{roleOptions.map((name) => (
						<option key={name} value={name}>
							{name}
						</option>
					))}
				</select>
			</div>

			{filteredItems.length === 0 ? (
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="py-12 text-center text-sm text-slate-600">
						Nothing matches this filter.{" "}
						<button
							type="button"
							className="text-blueInk underline"
							onClick={() => {
								setSearchQuery("");
								setRoleFilter("all");
								setQueueFilter("all");
							}}
						>
							Clear filters
						</button>
					</CardContent>
				</Card>
			) : (
				<div className="grid gap-4 lg:grid-cols-[300px_1fr]">
					<Card className="glass-card h-fit max-h-[70vh] overflow-hidden lg:sticky lg:top-4">
						<div className="glass-card-cap" />
						<CardContent className="max-h-[calc(70vh-8px)] overflow-y-auto p-2">
							<ul className="space-y-1">
								{filteredItems.map((item) => {
									const active = item.$id === activeItemId;
									return (
										<li key={item.$id}>
											<button
												type="button"
												onClick={() => setActiveItemId(item.$id)}
												className={cn(
													"flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors",
													active
														? "bg-blue/10"
														: "hover:bg-slate-100/80",
													item.decision !== "pending" && "opacity-80",
												)}
											>
												<span
													className={cn(
														"mt-1.5 h-2 w-2 shrink-0 rounded-full",
														item.decision === "keep" && "bg-greenInk",
														item.decision === "revoke" && "bg-redInk",
														item.decision === "pending" && "bg-orangeInk",
													)}
													aria-hidden
												/>
												<span className="min-w-0 flex-1">
													<span className="block truncate text-sm font-medium text-slate-700">
														{item.userName || "Unknown"}
													</span>
													<span className="block truncate text-xs text-slate-500">
														{item.roleName || item.roleId}
													</span>
												</span>
												<span className="text-[10px] font-semibold uppercase text-slate-500">
													{decisionLabel(item.decision)}
												</span>
											</button>
										</li>
									);
								})}
							</ul>
						</CardContent>
					</Card>

					{activeItem ? (
						<Card className="glass-card overflow-hidden">
							<div className="glass-card-cap" />
							<CardContent className="space-y-5 p-4 sm:p-6">
								<div className="flex items-center gap-3">
									<Avatar
										name={activeItem.userName || "Unknown"}
										userId={activeItem.userId}
										size="md"
									/>
									<div>
										<p className="text-base font-semibold text-slate-700">
											{activeItem.userName || "Unknown user"}
										</p>
										<p className="text-sm text-slate-600">
											{activeItem.roleName || activeItem.roleId}
											{activeItem.groupName
												? ` · via ${activeItem.groupName}`
												: " · direct assignment"}
										</p>
									</div>
								</div>

								<div className="grid gap-3 sm:grid-cols-2">
									<div className="rounded-lg border border-slate-200 bg-white/50 p-3">
										<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
											Last active
										</p>
										<p className="mt-1 text-sm text-slate-700">
											{formatUserLastActiveLabel(
												activeItem.lastActiveAt ?? undefined,
											)}
										</p>
									</div>
									<div className="rounded-lg border border-slate-200 bg-white/50 p-3">
										<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
											Other roles held
										</p>
										<p className="mt-1 text-sm text-slate-700">
											{activeItem.otherRoleNames.length > 0
												? activeItem.otherRoleNames.join(", ")
												: "None in this review"}
										</p>
									</div>
								</div>

								<div>
									<h2 className="text-sm font-semibold text-slate-700">
										Permissions this role grants in review
									</h2>
									<ul className="mt-2 space-y-2">
										{permSlice.map((perm) => (
											<li
												key={perm.key}
												className="flex gap-2 text-sm text-slate-700"
											>
												<Check
													className="mt-0.5 h-4 w-4 shrink-0 text-greenInk"
													aria-hidden
												/>
												<div>
													<div className="flex flex-wrap items-center gap-2">
														<span className="font-medium">{perm.name}</span>
														{perm.sensitive ? (
															<span className="caalm-pill border-red/30 bg-red/10 text-redInk">
																Sensitive
															</span>
														) : null}
													</div>
													<p className="font-mono text-[10px] text-slate-500">
														{perm.key}
													</p>
													{perm.description ? (
														<p className="text-xs text-slate-600">
															{perm.description}
														</p>
													) : null}
												</div>
											</li>
										))}
									</ul>
									{permissionRows.length > PERM_PAGE_SIZE ? (
										<div className="mt-3">
											<PageIndex
												page={permPage}
												totalItems={permissionRows.length}
												pageSize={PERM_PAGE_SIZE}
												onPageChange={setPermPage}
												itemLabel="permissions"
												showRange
											/>
										</div>
									) : null}
								</div>

								{!readOnly && !activeItem.appliedAt ? (
									<div className="space-y-3 border-t border-slate-200 pt-4">
										{activeItem.isSelf ? (
											<div className="rounded-lg border border-orange/30 bg-orange/10 p-3 text-sm text-slate-700">
												<p className="flex items-center gap-2 font-medium">
													<UserRound className="h-4 w-4 text-orangeInk" />
													You cannot certify your own access
												</p>
												<p className="mt-1 text-slate-600">
													{activeItem.selfEscalated
														? "The campaign owner can decide this row."
														: "Escalate to the campaign owner so they can keep or revoke it."}
												</p>
												{!activeItem.selfEscalated ? (
													<Button
														type="button"
														className="btn-primary mt-3"
														disabled={escalating}
														onClick={() => void escalateSelf(activeItem.$id)}
													>
														{escalating ? "Sending…" : "Reassign to owner"}
													</Button>
												) : null}
											</div>
										) : (
											<>
												<div className="space-y-2">
													<Label htmlFor="revoke-reason" className="text-slate-700">
														Reason for revoke (optional for keep)
													</Label>
													<Textarea
														id="revoke-reason"
														value={revokeReason}
														onChange={(e) => setRevokeReason(e.target.value)}
														placeholder="Required if you revoke access"
														className="glass-form-control min-h-[80px]"
													/>
												</div>
												<p className="text-xs text-slate-500">
													Decisions save as you go.
												</p>
												<div className="flex flex-wrap gap-2">
													<Button
														type="button"
														className="btn-primary"
														disabled={deciding}
														onClick={() =>
															void postDecision(activeItem.$id, "keep")
														}
													>
														<Check className="h-4 w-4" />
														Keep access
													</Button>
													<Button
														type="button"
														className="delete-btn"
														disabled={
															deciding || revokeReason.trim().length === 0
														}
														onClick={() =>
															void postDecision(
																activeItem.$id,
																"revoke",
																revokeReason,
															)
														}
													>
														<ShieldX className="h-4 w-4" />
														Revoke access
													</Button>
												</div>
											</>
										)}
									</div>
								) : (
									<p className="text-sm text-slate-600">
										{activeItem.appliedAt
											? "Revocation already applied."
											: `Recorded: ${decisionLabel(activeItem.decision)}`}
										{activeItem.reviewerName
											? ` by ${activeItem.reviewerName}`
											: ""}
									</p>
								)}
							</CardContent>
						</Card>
					) : null}
				</div>
			)}

			{review.status === "open" ? (
				<footer className="flex flex-col gap-3 border-t border-slate-200 pt-6 lg:flex-row lg:items-center lg:justify-between">
					<p className="text-sm text-slate-600">
						{closeBlockedMessage ??
							"Every item has a decision. Ready to close."}
						{selfPending > 0
							? ` ${selfPending} self-review row${selfPending === 1 ? "" : "s"} still need escalation or an owner decision.`
							: ""}
					</p>
					<div className="flex flex-wrap gap-2">
						{summary.revokePending > 0 ? (
							<Button
								type="button"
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
							disabled={Boolean(closeBlockedMessage)}
							onClick={() => setCloseOpen(true)}
							className="border border-white/40 bg-white/20 text-slate-600 hover:bg-white/30"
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
				description='This removes access for everyone marked "revoke" right away.'
				summaryRows={[
					{
						label: "To revoke",
						value: String(summary.revokePending),
						lead: true,
					},
				]}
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