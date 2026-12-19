"use client";

import { ClipboardCheck, Plus } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PermissionGate } from "@/components/PermissionGate";
import { AppDialog } from "@/components/ui/app-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	DATA_TABLE_BODY_ROW_CLICKABLE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { CaalmDatePicker } from "@/components/ui/caalm-date-picker";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { PERMISSIONS, SENSITIVE_PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

interface ReviewRow {
	$id: string;
	name: string;
	status: "open" | "closed";
	permissionKeys: string[];
	dueAt?: string | null;
	$createdAt?: string;
}

interface PermissionOption {
	key: string;
	name: string;
}

const AccessReviewsManagement = () => {
	const [reviews, setReviews] = useState<ReviewRow[]>([]);
	const [loading, setLoading] = useState(true);
	const [createOpen, setCreateOpen] = useState(false);
	const [creating, setCreating] = useState(false);
	const [newName, setNewName] = useState("");
	const [newDueAt, setNewDueAt] = useState("");
	const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
		new Set(SENSITIVE_PERMISSIONS),
	);
	const [permissionOptions, setPermissionOptions] = useState<
		PermissionOption[]
	>([]);
	const { toast } = useToast();
	const router = useRouter();
	const { orgId } = useOrganization();

	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const fetchReviews = useCallback(async () => {
		try {
			setLoading(true);
			const response = await fetch("/api/admin/access-reviews", {
				headers: orgHeaders,
			});
			const data = await response.json();
			if (data.success) {
				setReviews(data.data || []);
			} else {
				toast({
					title: "Error",
					description: data.error || "Failed to fetch access reviews",
					variant: "destructive",
				});
			}
		} finally {
			setLoading(false);
		}
	}, [orgHeaders, toast]);

	useEffect(() => {
		void fetchReviews();
	}, [fetchReviews]);

	useEffect(() => {
		fetch(`/api/admin/permissions?orgId=${orgId || ""}`)
			.then((r) => r.json())
			.then((data) => {
				if (data.success) {
					setPermissionOptions(
						(data.data.all || []).filter((p: PermissionOption) =>
							SENSITIVE_PERMISSIONS.includes(p.key),
						),
					);
				}
			})
			.catch(() => {});
	}, [orgId]);

	const createReview = async () => {
		setCreating(true);
		try {
			const response = await fetch("/api/admin/access-reviews", {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({
					name: newName,
					permissionKeys: [...selectedKeys],
					dueAt: newDueAt || undefined,
				}),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to start access review");
			}
			toast({ title: "Success", description: "Access review started" });
			setCreateOpen(false);
			setNewName("");
			setNewDueAt("");
			router.push(`/dashboard/admin/access-reviews/${data.data.$id}`);
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setCreating(false);
		}
	};

	return (
		<div className="page-container space-y-8 py-6">
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="text-3xl font-bold sidebar-gradient-text">
						Access reviews
					</h1>
					<p className="mt-2 text-slate-600">
						Periodically certify who holds sensitive access. Reviewers keep or
						revoke each holder, then the revocations apply with an audit trail.
					</p>
				</div>
				<PermissionGate permission={PERMISSIONS.ACCESS_REVIEWS.MANAGE}>
					<Button
						onClick={() => setCreateOpen(true)}
						className="primary-btn shrink-0"
					>
						<Plus className="h-4 w-4" />
						Start review
					</Button>
				</PermissionGate>
			</div>

			{loading ? (
				<LoadingSpinner
					size="lg"
					label="Loading access reviews…"
					className="min-h-[200px] !p-0 py-16"
				/>
			) : reviews.length === 0 ? (
				<div className="flex flex-col items-center justify-center text-center py-12 px-4">
					<Image
						src="/assets/icons/no-data.svg"
						alt="No access reviews found"
						width={250}
						height={250}
						className="mx-auto mb-4"
					/>
					<p className="text-2xl font-bold text-slate-700">OOPS!</p>
					<p className="body-1 text-slate-700">
						No access reviews yet. Start one to certify sensitive access.
					</p>
				</div>
			) : (
				<Card className="w-full glass-card border border-white/40 bg-white/30 shadow-lg backdrop-blur">
					<div className="glass-card-cap" />
					<CardContent className="p-6">
						<CaalmDataTable className="pb-0">
							<TableHeader className="[&_tr]:border-b-0">
								<TableRow className={DATA_TABLE_HEADER_ROW}>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}>
										Name
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Status
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Permissions reviewed
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Due
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody className="[&_tr:last-child>td]:border-b-0">
								{reviews.map((review) => (
									<TableRow
										key={review.$id}
										className={DATA_TABLE_BODY_ROW_CLICKABLE}
										onClick={() =>
											router.push(
												`/dashboard/admin/access-reviews/${review.$id}`,
											)
										}
									>
										<TableCell className="py-4">
											<p className={DATA_TABLE_PRIMARY_TITLE}>{review.name}</p>
										</TableCell>
										<TableCell className="py-4">
											<Badge
												variant={
													review.status === "open" ? "default" : "secondary"
												}
											>
												{review.status === "open" ? "Open" : "Closed"}
											</Badge>
										</TableCell>
										<TableCell
											className={`${DATA_TABLE_BODY_TEXT} whitespace-nowrap py-4`}
										>
											<span className="font-medium tabular-nums">
												{review.permissionKeys?.length ?? 0}
											</span>
										</TableCell>
										<TableCell className={`${DATA_TABLE_BODY_TEXT} py-4`}>
											{review.dueAt
												? new Date(review.dueAt).toLocaleDateString()
												: "—"}
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</CaalmDataTable>
					</CardContent>
				</Card>
			)}

			<AppDialog
				open={createOpen}
				onOpenChange={setCreateOpen}
				icon={<ClipboardCheck className="h-5 w-5" aria-hidden />}
				title="Start access review"
				description="Snapshot everyone who currently holds the selected permissions."
				size="form"
				pending={creating}
				footer={
					<>
						<Button
							type="button"
							variant="ghost"
							disabled={creating}
							onClick={() => setCreateOpen(false)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={creating || !newName.trim() || selectedKeys.size === 0}
							onClick={createReview}
							className="primary-btn px-3 sm:px-4"
						>
							<Plus className="h-4 w-4" />
							{creating ? "Starting…" : "Start review"}
						</Button>
					</>
				}
			>
				<div className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor="review-name" className="text-slate-700">
							Name
						</Label>
						<Input
							id="review-name"
							value={newName}
							onChange={(e) => setNewName(e.target.value)}
							placeholder="e.g. Q1 sensitive access certification"
							className="border-white/40 bg-white/40"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="review-due" className="text-slate-700">
							Due date (optional)
						</Label>
						<CaalmDatePicker
							id="review-due"
							value={newDueAt}
							onChange={setNewDueAt}
							placeholder="No due date"
						/>
					</div>
					<div className="space-y-2">
						<Label className="text-slate-700">Permissions to review</Label>
						<div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-white/40 bg-white/30 p-3">
							{permissionOptions.length === 0 ? (
								<p className="text-sm text-slate-500">
									No sensitive permissions found in the catalog.
								</p>
							) : (
								permissionOptions.map((p) => (
									<label
										key={p.key}
										className="flex items-center gap-2 text-sm text-slate-700"
									>
										<Checkbox
											checked={selectedKeys.has(p.key)}
											onCheckedChange={(checked) => {
												setSelectedKeys((prev) => {
													const next = new Set(prev);
													if (checked) next.add(p.key);
													else next.delete(p.key);
													return next;
												});
											}}
										/>
										{p.name}
									</label>
								))
							)}
						</div>
					</div>
				</div>
			</AppDialog>
		</div>
	);
};

export default AccessReviewsManagement;
