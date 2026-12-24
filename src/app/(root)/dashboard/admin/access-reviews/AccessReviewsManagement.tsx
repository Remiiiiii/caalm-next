"use client";

import { ArrowLeft, ClipboardCheck, Lock, Play, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	type AccessReviewPermission,
	AccessReviewPermissionPicker,
} from "@/components/admin/AccessReviewPermissionPicker";
import { PermissionGate } from "@/components/PermissionGate";
import { AppDialog } from "@/components/ui/app-dialog";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	CaalmDataTableSkeleton,
	DATA_TABLE_BODY_ROW_CLICKABLE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { CaalmDatePicker } from "@/components/ui/caalm-date-picker";
import { Card, CardContent } from "@/components/ui/card";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { PERMISSIONS, SENSITIVE_PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { uniqueHolderCount } from "@/lib/rbac/access-review-logic";
import { cn } from "@/lib/utils";

interface ReviewRow {
	$id: string;
	name: string;
	status: "open" | "closed";
	permissionKeys: string[];
	dueAt?: string | null;
	$createdAt?: string;
}

type PermissionOption = AccessReviewPermission;

type StatusFilter = "all" | "open" | "closed";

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
	const [catalogLoading, setCatalogLoading] = useState(false);
	const [catalogError, setCatalogError] = useState(false);
	const [pickerQuery, setPickerQuery] = useState("");
	const [activeCategory, setActiveCategory] = useState<string | null>(null);
	const [holderCounts, setHolderCounts] = useState<Record<
		string,
		number
	> | null>(null);
	const [holderIds, setHolderIds] = useState<Record<string, string[]> | null>(
		null,
	);
	const [searchTerm, setSearchTerm] = useState("");
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
	const [loadError, setLoadError] = useState<string | null>(null);
	const { toast } = useToast();
	const router = useRouter();
	const { orgId } = useOrganization();
	const { ensureStepUp } = useStepUp();

	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const fetchReviews = useCallback(async () => {
		try {
			setLoading(true);
			setLoadError(null);
			const response = await fetch("/api/admin/access-reviews", {
				headers: orgHeaders,
			});
			const data = await response.json();
			if (data.success) {
				setReviews(data.data || []);
			} else {
				setLoadError(data.error || "Failed to fetch access reviews");
			}
		} catch {
			setLoadError("Failed to fetch access reviews");
		} finally {
			setLoading(false);
		}
	}, [orgHeaders]);

	useEffect(() => {
		void fetchReviews();
	}, [fetchReviews]);

	const fetchCatalog = useCallback(async () => {
		setCatalogLoading(true);
		setCatalogError(false);
		try {
			const response = await fetch(
				`/api/admin/permissions?orgId=${orgId || ""}`,
				{ headers: orgHeaders },
			);
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to load the permission catalog");
			}
			const options = (data.data.all || []).filter((p: PermissionOption) =>
				SENSITIVE_PERMISSIONS.includes(p.key),
			) as PermissionOption[];
			setPermissionOptions(options);
			setSelectedKeys(new Set(options.map((p) => p.key)));
			setActiveCategory(options[0]?.category ?? null);
		} catch {
			// Surface the failure instead of swallowing it: Start stays disabled
			// while the picker can't load, so a review never starts with no scope.
			setCatalogError(true);
			setPermissionOptions([]);
		} finally {
			setCatalogLoading(false);
		}
	}, [orgId, orgHeaders]);

	const fetchHolderCounts = useCallback(async () => {
		// Counts are a hint. A failure must not block Start.
		try {
			const response = await fetch("/api/admin/permissions/holder-counts", {
				headers: orgHeaders,
			});
			const data = await response.json();
			if (!data.success) {
				setHolderCounts(null);
				setHolderIds(null);
				return;
			}
			setHolderCounts(
				(data.data?.counts as Record<string, number> | undefined) ?? null,
			);
			setHolderIds(
				(data.data?.holderIds as Record<string, string[]> | undefined) ?? null,
			);
		} catch {
			setHolderCounts(null);
			setHolderIds(null);
		}
	}, [orgHeaders]);

	const openCreate = () => {
		setCreateOpen(true);
		setPickerQuery("");
		setNewName("");
		setNewDueAt("");
		void fetchCatalog();
		void fetchHolderCounts();
	};

	const createReview = async () => {
		if (!(await ensureStepUp())) return;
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

	const startBlockReason = !newName.trim()
		? "Give the review a name"
		: catalogError
			? "The permission list failed to load"
			: catalogLoading
				? "Loading permissions"
				: selectedKeys.size === 0
					? "Pick at least one permission"
					: null;

	const uniquePeople =
		holderIds != null ? uniqueHolderCount(holderIds, selectedKeys) : null;

	const filteredReviews = useMemo(() => {
		const q = searchTerm.trim().toLowerCase();
		return reviews.filter((review) => {
			const matchesStatus =
				statusFilter === "all" || review.status === statusFilter;
			const matchesSearch = !q || review.name.toLowerCase().includes(q);
			return matchesStatus && matchesSearch;
		});
	}, [reviews, searchTerm, statusFilter]);

	return (
		<div className="page-container space-y-8 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
				onClick={() => router.push("/settings/roles")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="h1 sidebar-gradient-text">Access reviews</h1>
					<p className="mt-2 text-slate-600">
						Periodically certify who holds sensitive access. Reviewers keep or
						revoke each holder, then the revocations apply with an audit trail.
					</p>
				</div>
				<PermissionGate permission={PERMISSIONS.ACCESS_REVIEWS.MANAGE}>
					<Button onClick={openCreate} className="primary-btn shrink-0">
						<Play className="h-4 w-4" />
						Start review
					</Button>
				</PermissionGate>
			</div>

			{loading ? (
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="p-6">
						<CaalmDataTableSkeleton columns={4} rows={5} />
					</CardContent>
				</Card>
			) : loadError ? (
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center gap-3 py-16 text-center">
						<p className="h5 sidebar-gradient-text">
							Could not load access reviews
						</p>
						<p className="body-2 max-w-md text-slate-600">{loadError}</p>
						<Button
							type="button"
							className="primary-btn"
							onClick={() => void fetchReviews()}
						>
							Try again
						</Button>
					</CardContent>
				</Card>
			) : reviews.length === 0 ? (
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center justify-center gap-2 py-16 text-center">
						<ClipboardCheck className="h-10 w-10 text-slate-400" aria-hidden />
						<p className="h5 sidebar-gradient-text">No access reviews yet</p>
						<p className="body-2 max-w-md text-slate-600">
							Start one to snapshot who holds sensitive access and certify it.
						</p>
					</CardContent>
				</Card>
			) : (
				<div className="space-y-4">
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<SearchField
							value={searchTerm}
							onChange={(e) => setSearchTerm(e.target.value)}
							placeholder="Search reviews by name"
							aria-label="Search access reviews"
						/>
						<SegmentedToggle<StatusFilter>
							value={statusFilter}
							onChange={setStatusFilter}
							ariaLabel="Filter by status"
							tabs={[
								{ value: "all", label: "All" },
								{ value: "open", label: "Open" },
								{ value: "closed", label: "Closed" },
							]}
						/>
					</div>
					<Card className="glass-card overflow-hidden">
						<div className="glass-card-cap" />
						<CardContent className="p-6">
							{filteredReviews.length === 0 ? (
								<p className="py-10 text-center text-sm text-slate-600">
									No reviews match your search.
								</p>
							) : (
								<CaalmDataTable className="pb-0">
									<TableHeader className="[&_tr]:border-b-0">
										<TableRow className={DATA_TABLE_HEADER_ROW}>
											<TableHead
												className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}
											>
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
										{filteredReviews.map((review) => (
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
													<p className={DATA_TABLE_PRIMARY_TITLE}>
														{review.name}
													</p>
												</TableCell>
												<TableCell className="py-4">
													<span
														className={cn(
															"caalm-pill",
															review.status === "open"
																? "bg-green/10 text-greenInk border-green/30"
																: "border-slate-300 bg-white/50 text-slate-600",
														)}
													>
														{review.status === "open" ? "Open" : "Closed"}
													</span>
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
							)}
						</CardContent>
					</Card>
				</div>
			)}

			<AppDialog
				open={createOpen}
				onOpenChange={setCreateOpen}
				icon={<ClipboardCheck className="h-5 w-5" aria-hidden />}
				title="Start access review"
				description="Snapshot everyone who currently holds the selected permissions."
				size="wide"
				pending={creating}
				footerClassName="-mx-4 -mb-4 justify-between gap-4 border-t border-[#e8edf3] bg-[#f9fbff] px-[26px] py-[14px] sm:-mx-6 sm:-mb-6"
				footer={
					<>
						<p className="flex min-w-0 flex-1 items-start gap-1 text-[10.5px] leading-snug text-slate-400">
							<Lock
								className="mt-0.5 h-3 w-3 shrink-0 text-slate-500"
								aria-hidden
							/>
							Asks for your emailed code
						</p>
						{startBlockReason && newName.trim() ? (
							<p className="text-xs text-slate-500">{startBlockReason}</p>
						) : null}
						<div className="flex shrink-0 items-center gap-2.5">
							<Button
								type="button"
								variant="ghost"
								className={DIALOG_CANCEL_BTN_CLASS}
								disabled={creating}
								onClick={() => setCreateOpen(false)}
							>
								Cancel
							</Button>
							<Button
								type="button"
								disabled={creating || Boolean(startBlockReason)}
								onClick={createReview}
								className="btn-primary px-3 sm:px-4"
							>
								<PendingActionLabel
									pending={creating}
									idleIcon={Play}
									idleLabel="Start review"
									pendingLabel="Starting…"
								/>
							</Button>
						</div>
					</>
				}
			>
				<div className="space-y-4 pb-4">
					<div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-[1.6fr_1fr]">
						<div className="space-y-2">
							<Label htmlFor="review-name" className="text-slate-700">
								Name
							</Label>
							<Input
								id="review-name"
								value={newName}
								onChange={(e) => setNewName(e.target.value)}
								placeholder="e.g. Q1 sensitive access certification"
								className="glass-form-control"
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="review-due" className="text-slate-700">
								Due date
							</Label>
							<CaalmDatePicker
								id="review-due"
								value={newDueAt}
								onChange={setNewDueAt}
								placeholder="No due date"
							/>
						</div>
					</div>
					{!catalogLoading &&
					!catalogError &&
					permissionOptions.length === 0 ? (
						<p className="rounded-lg border border-white/40 bg-white/30 p-3 text-sm text-slate-500">
							No sensitive permissions found in the catalog.
						</p>
					) : (
						<AccessReviewPermissionPicker
							permissions={permissionOptions}
							selectedKeys={selectedKeys}
							onSelectionChange={setSelectedKeys}
							query={pickerQuery}
							onQueryChange={setPickerQuery}
							activeCategory={activeCategory}
							onActiveCategoryChange={setActiveCategory}
							holderCounts={holderCounts}
							loading={catalogLoading}
							catalogError={catalogError}
							onRetry={() => void fetchCatalog()}
						/>
					)}
					{uniquePeople != null && selectedKeys.size > 0 ? (
						<div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
							<Users
								className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
								aria-hidden
							/>
							<p>
								About {uniquePeople}{" "}
								{uniquePeople === 1 ? "person holds" : "people hold"} these{" "}
								{selectedKeys.size} permissions today. The review snapshots
								holders when you start.
							</p>
						</div>
					) : null}
				</div>
			</AppDialog>
		</div>
	);
};

export default AccessReviewsManagement;
