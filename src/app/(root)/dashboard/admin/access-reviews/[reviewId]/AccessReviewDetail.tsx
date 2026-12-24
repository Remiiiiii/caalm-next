"use client";

import {
	ArrowLeft,
	Check,
	Loader2,
	PackageCheck,
	RefreshCw,
	ShieldX,
	SkipForward,
	StairsArrowUpRight,
	UserRound,
	X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatedBar } from "@/components/ui/animated-bar";
import Avatar from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CaalmFilterSelect } from "@/components/ui/CaalmFilterSelect";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
	AppDropdownMenuContent,
	AppDropdownMenuItem,
	DropdownMenu,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Label } from "@/components/ui/label";
import { PageIndex } from "@/components/ui/page-index";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PERMISSION_DEFINITIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	closeBlocker,
	SELF_REVIEW_ESCALATION_NOTE,
} from "@/lib/rbac/access-review-logic";
import { isSensitivePermission } from "@/lib/rbac/role-admin-helpers";
import { cn } from "@/lib/utils";

type Decision = "pending" | "keep" | "revoke";

type QueueFilter = "all" | "pending" | "keep" | "revoke" | "attention";

interface ReviewedPermission {
	key: string;
	holderCount: number;
	sensitive: boolean;
}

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
	reviewedPermissions: ReviewedPermission[];
	lastActiveAt: string | null;
	otherRoleNames: string[];
	avatarUrl: string | null;
	holderMissing: boolean;
	grantedAt: string | null;
	roleHolderCount: number;
	narrowlyHeldCount: number;
	sodPairs: Array<[string, string]>;
	revokeWouldLockOutOrg: boolean;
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
	$createdAt?: string;
	createdByName?: string | null;
}

const QUEUE_PREVIEW = 8;
const PERMISSION_PAGE_SIZE = 12;

const permByKey = new Map<string, (typeof PERMISSION_DEFINITIONS)[number]>(
	PERMISSION_DEFINITIONS.map((p) => [p.key, p]),
);

function decisionLabel(decision: Decision): string {
	if (decision === "keep") return "Keep";
	if (decision === "revoke") return "Revoke";
	return "Pending";
}

function lastActiveHeadline(iso?: string | null): string {
	if (!iso) return "Unknown";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "Unknown";
	const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
	if (days <= 0) return "Today";
	if (days === 1) return "Yesterday";
	if (days < 30) return `${days} days ago`;
	const months = Math.max(1, Math.floor(days / 30));
	if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
	const years = Math.floor(months / 12);
	return `${years} year${years === 1 ? "" : "s"} ago`;
}

function formatDay(iso?: string | null): string {
	if (!iso) return "Unknown";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "Unknown";
	return date.toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

function permissionCopy(key: string): { name: string; description: string } {
	const def = permByKey.get(key);
	const name = def?.name?.trim() || key;
	const description =
		def?.description?.trim() || `Allows the holder to ${name.toLowerCase()}`;
	return { name, description };
}

function permissionName(key: string): string {
	return permByKey.get(key)?.name?.trim() || key;
}

function needsAttention(item: ReviewItem): boolean {
	if (item.decision !== "pending") return false;
	return item.isSelf || item.holderMissing || item.selfEscalated;
}

const AccessReviewDetail = ({ reviewId }: { reviewId: string }) => {
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [review, setReview] = useState<ReviewInfo | null>(null);
	const [summary, setSummary] = useState<ReviewSummary | null>(null);
	const [orgPeopleCount, setOrgPeopleCount] = useState(0);
	const [items, setItems] = useState<ReviewItem[]>([]);
	const [activeItemId, setActiveItemId] = useState<string | null>(null);
	const [queueFilter, setQueueFilter] = useState<QueueFilter>("pending");
	const [searchQuery, setSearchQuery] = useState("");
	const [roleFilter, setRoleFilter] = useState<string>("all");
	const [revokeReason, setRevokeReason] = useState("");
	const [showKeys, setShowKeys] = useState(false);
	const [sensitivePage, setSensitivePage] = useState(1);
	const [routinePage, setRoutinePage] = useState(1);
	const [queueExpanded, setQueueExpanded] = useState(false);
	const [deciding, setDeciding] = useState(false);
	const [escalating, setEscalating] = useState(false);
	const [applyOpen, setApplyOpen] = useState(false);
	const [closeOpen, setCloseOpen] = useState(false);
	const [exportFormat, setExportFormat] = useState<"xlsx" | "pdf">("xlsx");
	const router = useRouter();
	const { toast } = useToast();
	const { orgId } = useOrganization();

	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const load = useCallback(
		async (opts?: { silent?: boolean }) => {
			if (!opts?.silent) setLoading(true);
			setLoadError(null);
			try {
				const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
					headers: orgHeaders,
				});
				const data = await response.json();
				if (data.success) {
					setReview(data.data.review);
					setSummary(data.data.summary);
					setOrgPeopleCount(data.data.orgPeopleCount ?? 0);
					setItems(data.data.items);
				} else {
					const message = data.error || "Failed to load access review";
					setLoadError(message);
					if (!opts?.silent) {
						setReview(null);
						setSummary(null);
					}
				}
			} catch (error) {
				setLoadError(
					toUserFacingErrorMessage(
						error,
						"Could not load this access review. Try again.",
					),
				);
			} finally {
				setLoading(false);
			}
		},
		[reviewId, orgHeaders],
	);

	useEffect(() => {
		void load();
	}, [load]);

	const roleOptions = useMemo(() => {
		const names = new Set<string>();
		for (const item of items) {
			if (item.roleName) names.add(item.roleName);
		}
		return [
			{ value: "all", label: "All roles" },
			...[...names]
				.sort((a, b) => a.localeCompare(b))
				.map((name) => ({ value: name, label: name })),
		];
	}, [items]);

	const attentionCount = useMemo(
		() => items.filter(needsAttention).length,
		[items],
	);

	const filteredItems = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		return items.filter((item) => {
			if (roleFilter !== "all" && item.roleName !== roleFilter) return false;
			const hay = `${item.userName ?? ""} ${item.roleName ?? ""}`.toLowerCase();
			if (q && !hay.includes(q)) return false;
			if (queueFilter === "pending") return item.decision === "pending";
			if (queueFilter === "keep") return item.decision === "keep";
			if (queueFilter === "revoke") return item.decision === "revoke";
			if (queueFilter === "attention") return needsAttention(item);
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

	const activeItem = filteredItems.find((i) => i.$id === activeItemId) ?? null;

	useEffect(() => {
		setRevokeReason("");
		setShowKeys(false);
		setSensitivePage(1);
		setRoutinePage(1);
	}, [activeItemId]);

	const permissionRows = useMemo(() => {
		if (!activeItem) return [];
		const rows =
			activeItem.reviewedPermissions ??
			activeItem.reviewedPermissionKeys.map((key) => ({
				key,
				holderCount: 0,
				sensitive: isSensitivePermission(key),
			}));
		return rows.map((row) => {
			const copy = permissionCopy(row.key);
			return { ...row, ...copy };
		});
	}, [activeItem]);

	const sensitiveRows = permissionRows.filter((row) => row.sensitive);
	const routineRows = permissionRows.filter((row) => !row.sensitive);
	const sensitivePageCount = Math.max(
		1,
		Math.ceil(sensitiveRows.length / PERMISSION_PAGE_SIZE),
	);
	const sensitivePageSafe = Math.min(sensitivePage, sensitivePageCount);
	const sensitivePageRows = sensitiveRows.slice(
		(sensitivePageSafe - 1) * PERMISSION_PAGE_SIZE,
		sensitivePageSafe * PERMISSION_PAGE_SIZE,
	);
	const routinePageCount = Math.max(
		1,
		Math.ceil(routineRows.length / PERMISSION_PAGE_SIZE),
	);
	const routinePageSafe = Math.min(routinePage, routinePageCount);
	const routinePageRows = routineRows.slice(
		(routinePageSafe - 1) * PERMISSION_PAGE_SIZE,
		routinePageSafe * PERMISSION_PAGE_SIZE,
	);

	const decidedCount = summary ? summary.total - summary.pending : 0;
	const queueVisible = queueExpanded
		? filteredItems
		: filteredItems.slice(0, QUEUE_PREVIEW);
	const queueHidden = Math.max(0, filteredItems.length - QUEUE_PREVIEW);
	const activeIndex = activeItem
		? items.findIndex((i) => i.$id === activeItem.$id) + 1
		: 0;

	const advanceFrom = (itemId: string) => {
		const idx = filteredItems.findIndex((i) => i.$id === itemId);
		const next = filteredItems[idx + 1] ?? filteredItems[idx - 1];
		if (next) setActiveItemId(next.$id);
	};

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
			await load({ silent: true });
			advanceFrom(itemId);
		} catch (error) {
			toast({
				title: "Could not save",
				description: toUserFacingErrorMessage(
					error,
					"The decision did not save. Try again.",
				),
				variant: "destructive",
			});
		} finally {
			setDeciding(false);
		}
	};

	const escalateItem = async (itemId: string) => {
		setEscalating(true);
		try {
			const response = await fetch(`/api/admin/access-reviews/${reviewId}`, {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({ action: "escalate", itemId }),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to escalate");
			}
			toast({
				title: "Escalated",
				description: "The campaign owner can decide this row.",
			});
			await load({ silent: true });
		} catch (error) {
			toast({
				title: "Could not escalate",
				description: toUserFacingErrorMessage(
					error,
					"This row could not be sent to the campaign owner.",
				),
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
			description: `${data.data.applied} ${data.data.applied === 1 ? "role" : "roles"} revoked`,
		});
		await load({ silent: true });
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
		await load({ silent: true });
	};

	const exportUrl = (format: "csv" | "pdf" | "xlsx") =>
		`/api/admin/access-reviews/${reviewId}/export?format=${format}`;

	const closeBlockedMessage = summary ? closeBlocker(summary) : null;
	const readOnly = review?.status !== "open";

	if (loading) {
		return (
			<div
				className="page-container space-y-6 py-6"
				role="status"
				aria-busy="true"
			>
				<Skeleton className="h-8 w-24" />
				<Skeleton className="h-10 w-72" />
				<Skeleton className="h-16 w-full" />
				<GlassCardSkeleton title={false} subtitle={false}>
					<div className="grid grid-cols-[minmax(0,4.5fr)_minmax(0,14.7fr)] items-start gap-6">
						<Skeleton className="h-64 w-full" />
						<Skeleton className="h-96 w-full" />
					</div>
				</GlassCardSkeleton>
			</div>
		);
	}

	if (loadError && (!review || !summary)) {
		return (
			<div className="page-container space-y-4 py-6">
				<p className="text-sm text-slate-700">{loadError}</p>
				<Button
					type="button"
					className="btn-primary"
					onClick={() => void load()}
				>
					<RefreshCw className="h-4 w-4" />
					Try again
				</Button>
			</div>
		);
	}

	if (!review || !summary) {
		return (
			<div className="page-container py-6">
				<p className="text-sm text-slate-600">Access review not found</p>
			</div>
		);
	}

	const selfPending = items.filter(
		(i) => i.isSelf && i.decision === "pending" && !i.selfEscalated,
	).length;
	const scopeCount = review.permissionKeys?.length ?? 0;

	const tryRevoke = (item: ReviewItem) => {
		if (item.revokeWouldLockOutOrg) return;
		if (revokeReason.trim().length === 0) {
			toast({
				title: "Reason needed",
				description: "Add a short reason before you revoke access.",
				variant: "destructive",
			});
			document.getElementById("revoke-reason")?.focus();
			return;
		}
		void postDecision(item.$id, "revoke", revokeReason);
	};

	return (
		<div className="page-container space-y-6 py-6 pb-24">
			<Button
				variant="ghost"
				size="sm"
				className="shrink-0 text-slate-600 hover:text-slate-700"
				onClick={() => router.push("/dashboard/admin/access-reviews")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back to access reviews
			</Button>

			<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
				<div>
					<div className="flex flex-wrap items-center gap-2">
						<h1 className="h1 sidebar-gradient-text">{review.name}</h1>
						<span
							className={cn(
								"caalm-pill",
								review.status === "open"
									? "border-blue/30 bg-blue/10 text-navy-blue"
									: "border-slate-300 bg-white/50 text-slate-600",
							)}
						>
							{review.status === "open" ? "Open" : "Closed"}
						</span>
					</div>
					<p className="mt-1 text-sm text-slate-600">
						Started {formatDay(review.$createdAt)}
						{review.createdByName ? ` by ${review.createdByName}` : ""}
						{review.dueAt ? ` · Due ${formatDay(review.dueAt)}` : ""}
						{` · ${scopeCount} permission${scopeCount === 1 ? "" : "s"} in scope`}
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<SegmentedToggle<"xlsx" | "pdf">
						value={exportFormat}
						onChange={(format) => {
							setExportFormat(format);
							window.open(exportUrl(format), "_blank");
						}}
						ariaLabel="Export format"
						tabs={[
							{
								value: "xlsx",
								label: "Export Excel",
								iconSrc: "/assets/icons/file-excel.svg",
							},
							{
								value: "pdf",
								label: "Export PDF",
								iconSrc: "/assets/icons/file-pdf.svg",
							},
						]}
					/>
					<a className="sr-only" href={exportUrl("csv")}>
						Export Excel
					</a>
					<a className="sr-only" href={exportUrl("pdf")}>
						Export PDF
					</a>
				</div>
			</div>

			<Card className="glass-card overflow-hidden">
				<div className="glass-card-cap" />
				<CardContent className="space-y-2 p-4">
					<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
						<p className="text-sm text-slate-700">
							<span className="font-semibold tabular-nums">{decidedCount}</span>{" "}
							of <span className="tabular-nums">{summary.total}</span> decided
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
					<AnimatedBar
						label={`${decidedCount} of ${summary.total} items decided`}
						segments={[
							{
								pct:
									summary.total > 0
										? Math.round((decidedCount / summary.total) * 100)
										: 0,
								className: "bg-green",
							},
						]}
					/>
					{selfPending > 0 ? (
						<p className="text-sm text-orangeInk">
							{selfPending} self-review{" "}
							{selfPending === 1 ? "row is" : "rows are"} blocking close.
							Escalate {selfPending === 1 ? "it" : "them"} to the campaign
							owner.
						</p>
					) : null}
				</CardContent>
			</Card>

			<div className="flex items-center justify-between gap-4">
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
							count: attentionCount,
							countClassName: "text-orangeInk",
						},
					]}
				/>
				<CaalmFilterSelect
					value={roleFilter}
					onChange={setRoleFilter}
					ariaLabel="Filter by role"
					options={roleOptions}
				/>
			</div>

			<Card className="glass-card overflow-hidden">
				<div className="glass-card-cap" />
				<CardContent className="p-4 sm:p-6">
					<div className="grid grid-cols-[minmax(0,4.5fr)_minmax(0,14.7fr)] items-start gap-6">
						<div className="flex min-w-0 max-h-[70vh] flex-col">
							<div className="flex shrink-0 items-center justify-between pb-2">
								<h2 className="h5 sidebar-gradient-text">Queue</h2>
								<p className="caption text-slate-500">
									{summary.pending} pending
								</p>
							</div>
							<div className="shrink-0 pb-2">
								<SearchField
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									placeholder="Search holders"
									aria-label="Search review queue"
									containerClassName="w-full"
								/>
							</div>
							<div className="min-h-0 flex-1 overflow-y-auto rounded-xl bg-white/75 p-2">
								{filteredItems.length === 0 ? (
									<p className="px-1 py-6 text-center text-sm text-slate-600">
										Nothing matches this filter.{" "}
										<button
											type="button"
											className="text-navy-blue underline"
											onClick={() => {
												setSearchQuery("");
												setRoleFilter("all");
												setQueueFilter("all");
											}}
										>
											Clear filters
										</button>
									</p>
								) : (
									<>
										<ul className="space-y-1">
											{queueVisible.map((item) => {
												const active = item.$id === activeItemId;
												const decided = item.decision !== "pending";
												return (
													<li key={item.$id}>
														<button
															type="button"
															onClick={() => setActiveItemId(item.$id)}
															className={cn(
																"flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors",
																active ? "bg-blue/10" : "hover:bg-slate-100/80",
																decided && "opacity-70",
															)}
														>
															<span className="min-w-0 flex-1">
																<span className="flex items-center justify-between gap-2">
																	<span className="truncate text-sm font-medium text-slate-700">
																		{item.userName || "Unknown user"}
																	</span>
																	<span className="flex shrink-0 items-center gap-1">
																		{item.isSelf ? (
																			<span className="caalm-pill border-orange/30 bg-orange/10 text-orangeInk">
																				Self
																			</span>
																		) : null}
																		{item.holderMissing ? (
																			<span className="caalm-pill border-red/30 bg-red/10 text-redInk">
																				Finding
																			</span>
																		) : null}
																	</span>
																</span>
																<span className="block truncate text-xs text-slate-500">
																	{item.roleName || item.roleId}
																</span>
															</span>
															{decided ? (
																<span className="text-xs font-semibold text-slate-500">
																	{decisionLabel(item.decision)}
																</span>
															) : null}
														</button>
													</li>
												);
											})}
										</ul>
										{!queueExpanded && queueHidden > 0 ? (
											<button
												type="button"
												className="mt-2 px-2 text-sm text-navy-blue underline"
												onClick={() => setQueueExpanded(true)}
											>
												+ {queueHidden} more
											</button>
										) : null}
									</>
								)}
							</div>
						</div>

						{activeItem ? (
							<div className="min-w-0 space-y-5">
								<div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
									<div className="flex items-center gap-3">
										<Avatar
											name={activeItem.userName || "Unknown user"}
											userId={activeItem.userId}
											size="md"
											imageUrl={activeItem.avatarUrl ?? undefined}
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
												{activeIndex > 0
													? ` · item ${activeIndex} of ${items.length}`
													: ""}
											</p>
										</div>
									</div>
									{!readOnly && !activeItem.appliedAt ? (
										<DropdownMenu>
											<DropdownMenuTrigger
												className="shad-no-focus inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-transparent"
												aria-label={`Actions for ${activeItem.userName || "Unknown user"}`}
											>
												<Image
													src="/assets/icons/dots.svg"
													alt=""
													width={34}
													height={34}
												/>
											</DropdownMenuTrigger>
											<AppDropdownMenuContent align="end">
												<AppDropdownMenuItem
													icon={StairsArrowUpRight}
													disabled={escalating || activeItem.selfEscalated}
													onSelect={() => void escalateItem(activeItem.$id)}
												>
													{activeItem.selfEscalated ? "Escalated" : "Escalate"}
												</AppDropdownMenuItem>
												<AppDropdownMenuItem
													icon={SkipForward}
													onSelect={() => advanceFrom(activeItem.$id)}
												>
													Skip
												</AppDropdownMenuItem>
												{!activeItem.isSelf ? (
													<>
														<DropdownMenuSeparator />
														<AppDropdownMenuItem
															icon={PackageCheck}
															disabled={deciding}
															onSelect={() =>
																void postDecision(activeItem.$id, "keep")
															}
														>
															Keep access
														</AppDropdownMenuItem>
														<DropdownMenuSeparator />
														<AppDropdownMenuItem
															icon={ShieldX}
															tone="danger"
															disabled={
																deciding || activeItem.revokeWouldLockOutOrg
															}
															onSelect={() => tryRevoke(activeItem)}
														>
															Revoke access
														</AppDropdownMenuItem>
													</>
												) : null}
												<DropdownMenuSeparator />
												<AppDropdownMenuItem
													icon={X}
													disabled={Boolean(closeBlockedMessage)}
													onSelect={() => setCloseOpen(true)}
												>
													Close review
												</AppDropdownMenuItem>
											</AppDropdownMenuContent>
										</DropdownMenu>
									) : null}
								</div>

								<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
									<div className="rounded-lg border border-slate-200 bg-white/50 p-3">
										<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
											Last active
										</p>
										<p className="mt-1 text-sm font-semibold text-slate-700">
											{lastActiveHeadline(activeItem.lastActiveAt)}
										</p>
										<p className="text-xs text-slate-500">
											{formatDay(activeItem.lastActiveAt)}
										</p>
									</div>
									<div className="rounded-lg border border-slate-200 bg-white/50 p-3">
										<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
											Holds this role
										</p>
										<p className="mt-1 text-sm font-semibold text-slate-700">
											{activeItem.roleHolderCount} of {orgPeopleCount}
										</p>
										<p className="text-xs text-slate-500">
											people with a role in the org
										</p>
									</div>
									<div className="rounded-lg border border-slate-200 bg-white/50 p-3">
										<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
											Granted
										</p>
										<p className="mt-1 text-sm font-semibold text-slate-700">
											{formatDay(activeItem.grantedAt)}
										</p>
										<p className="text-xs text-slate-500">
											{activeItem.groupName
												? `via ${activeItem.groupName}`
												: "direct assignment"}
										</p>
									</div>
									<div
										className={cn(
											"rounded-lg border p-3",
											activeItem.narrowlyHeldCount > 0
												? "border-orange/30 bg-orange/10"
												: "border-slate-200 bg-white/50",
										)}
									>
										<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
											Narrowly held
										</p>
										<p
											className={cn(
												"mt-1 text-sm font-semibold",
												activeItem.narrowlyHeldCount > 0
													? "text-orangeInk"
													: "text-slate-700",
											)}
										>
											{`${activeItem.narrowlyHeldCount} permission${
												activeItem.narrowlyHeldCount === 1 ? "" : "s"
											}`}
										</p>
										<p className="text-xs text-slate-500">
											no one outside this role
										</p>
									</div>
								</div>

								{activeItem.holderMissing ? (
									<div className="rounded-lg border border-red/30 bg-red/10 p-3 text-sm text-slate-700">
										<p className="font-medium text-redInk">Finding</p>
										<p className="mt-1 text-slate-600">
											This holder is missing from the directory. Revoke is the
											safer choice unless you can confirm the account.
										</p>
									</div>
								) : null}

								{activeItem.sodPairs.length > 0 ||
								(activeItem.isSelf && !readOnly) ? (
									<div
										className={cn(
											"grid gap-3",
											activeItem.sodPairs.length > 0 &&
												activeItem.isSelf &&
												!readOnly
												? "lg:grid-cols-2"
												: "grid-cols-1",
										)}
									>
										{activeItem.sodPairs.length > 0 ? (
											<div className="flex h-full flex-col rounded-lg border border-orange/30 bg-orange/10 p-3 text-sm text-slate-700">
												<p className="font-medium text-orangeInk">
													Worth a second look
												</p>
												<p className="mt-1 text-slate-600">
													This role pairs{" "}
													{permissionName(activeItem.sodPairs[0][0])} with{" "}
													{permissionName(activeItem.sodPairs[0][1])}, so one
													person can both clear and execute that work.
												</p>
											</div>
										) : null}

										{activeItem.isSelf && !readOnly ? (
											<div className="flex h-full flex-col rounded-lg border border-orange/30 bg-orange/10 p-3 text-sm text-slate-700">
												<p className="font-medium">
													You cannot certify your own access
												</p>
												<p className="mt-1 text-slate-600">
													{activeItem.selfEscalated
														? "The campaign owner can decide this row."
														: "Escalate to the campaign owner so they can keep or revoke it."}
												</p>
												{!activeItem.selfEscalated ? (
													<div className="mt-auto flex justify-end pt-3">
														<Button
															type="button"
															className="btn-primary"
															disabled={escalating}
															onClick={() => void escalateItem(activeItem.$id)}
														>
															{escalating ? (
																<Loader2 className="h-4 w-4 animate-spin" />
															) : (
																<UserRound className="h-4 w-4" />
															)}
															{escalating
																? "Reassigning…"
																: "Reassign to owner"}
														</Button>
													</div>
												) : null}
											</div>
										) : null}
									</div>
								) : null}

								{activeItem.revokeWouldLockOutOrg ? (
									<div className="rounded-lg border border-orange/30 bg-orange/10 p-3 text-sm text-slate-700">
										Revoke is blocked because this is the last person who can
										manage roles in the organization.
									</div>
								) : null}

								<div className="rounded-xl bg-white/75 p-4">
									<div className="mb-2 flex flex-nowrap items-center justify-between gap-3">
										<div className="flex min-w-0 flex-nowrap items-baseline gap-2">
											<h2 className="h5 shrink-0 sidebar-gradient-text">
												{`The ${sensitiveRows.length} sensitive permission${
													sensitiveRows.length === 1 ? "" : "s"
												}`}
											</h2>
											<p className="caption min-w-0 truncate whitespace-nowrap text-slate-500">
												these are the ones to judge
											</p>
										</div>
										<button
											type="button"
											className="shrink-0 text-sm text-navy-blue underline"
											onClick={() => setShowKeys((v) => !v)}
										>
											{showKeys
												? "Hide permission keys"
												: "Show permission keys"}
										</button>
									</div>
									{sensitiveRows.length === 0 ? (
										<p className="text-sm text-slate-600">
											This role grants none of the sensitive permissions in this
											review.
										</p>
									) : (
										<>
											<div className="overflow-hidden rounded-lg border border-slate-200">
												<table className="w-full table-fixed border-collapse text-left">
													<colgroup>
														<col className="w-[28%]" />
														<col />
														<col className="w-40" />
														{showKeys ? <col className="w-48" /> : null}
													</colgroup>
													<thead>
														<tr className="bg-slate-100/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
															<th className="px-3 py-2 text-left font-semibold">
																Permission
															</th>
															<th className="px-3 py-2 text-left font-semibold">
																What it allows
															</th>
															<th className="px-3 py-2 text-left font-semibold whitespace-nowrap">
																Held by, org-wide
															</th>
															{showKeys ? (
																<th className="px-3 py-2 text-left font-semibold">
																	Key
																</th>
															) : null}
														</tr>
													</thead>
													<tbody>
														{sensitivePageRows.map((perm) => (
															<tr
																key={perm.key}
																className="border-t border-slate-200 text-sm text-slate-700"
															>
																<td className="px-3 py-2 align-top">
																	<div className="flex min-w-0 items-start gap-2">
																		<Check
																			className="mt-0.5 h-4 w-4 shrink-0 text-greenInk"
																			role="img"
																			aria-label="Granted"
																		/>
																		<p className="min-w-0 truncate font-medium">
																			{perm.name}
																		</p>
																	</div>
																</td>
																<td className="px-3 py-2 align-top">
																	<p className="truncate text-sm text-slate-600">
																		{perm.description}
																	</p>
																</td>
																<td
																	className={cn(
																		"px-3 py-2 align-top whitespace-nowrap text-left text-sm tabular-nums",
																		perm.holderCount <= 4
																			? "font-semibold text-orangeInk"
																			: "text-slate-600",
																	)}
																>
																	{perm.holderCount}{" "}
																	{perm.holderCount === 1 ? "person" : "people"}
																</td>
																{showKeys ? (
																	<td className="px-3 py-2 align-top">
																		<p className="truncate text-left text-xs text-slate-500">
																			{perm.key}
																		</p>
																	</td>
																) : null}
															</tr>
														))}
													</tbody>
												</table>
											</div>
											<PageIndex
												page={sensitivePageSafe}
												totalItems={sensitiveRows.length}
												pageSize={PERMISSION_PAGE_SIZE}
												onPageChange={setSensitivePage}
												hideWhenSinglePage
												showRange
												itemLabel="permissions"
												className="mt-3"
											/>
										</>
									)}
								</div>

								{routineRows.length > 0 ? (
									<div className="rounded-xl bg-white/75 p-4">
										<p className="mb-2 text-sm text-slate-700">
											The other {routineRows.length}{" "}
											{routineRows.length === 1 ? "is" : "are"} routine
										</p>
										<div className="overflow-hidden rounded-lg border border-slate-200">
											<table className="w-full table-fixed border-collapse text-left">
												<colgroup>
													<col className="w-[28%]" />
													<col />
													<col className="w-40" />
													{showKeys ? <col className="w-48" /> : null}
												</colgroup>
												<thead>
													<tr className="bg-slate-100/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
														<th className="px-3 py-2 text-left font-semibold">
															Permission
														</th>
														<th className="px-3 py-2 text-left font-semibold">
															What it allows
														</th>
														<th className="px-3 py-2 text-left font-semibold whitespace-nowrap">
															Held by, org-wide
														</th>
														{showKeys ? (
															<th className="px-3 py-2 text-left font-semibold">
																Key
															</th>
														) : null}
													</tr>
												</thead>
												<tbody>
													{routinePageRows.map((perm) => (
														<tr
															key={perm.key}
															className="border-t border-slate-200 text-sm text-slate-700"
														>
															<td className="px-3 py-2 align-top">
																<div className="flex min-w-0 items-start gap-2">
																	<Check
																		className="mt-0.5 h-4 w-4 shrink-0 text-greenInk"
																		role="img"
																		aria-label="Granted"
																	/>
																	<p className="min-w-0 truncate font-medium">
																		{perm.name}
																	</p>
																</div>
															</td>
															<td className="px-3 py-2 align-top">
																<p className="truncate text-sm text-slate-600">
																	{perm.description}
																</p>
															</td>
															<td
																className={cn(
																	"px-3 py-2 align-top whitespace-nowrap text-left text-sm tabular-nums",
																	perm.holderCount <= 4
																		? "font-semibold text-orangeInk"
																		: "text-slate-600",
																)}
															>
																{perm.holderCount}{" "}
																{perm.holderCount === 1 ? "person" : "people"}
															</td>
															{showKeys ? (
																<td className="px-3 py-2 align-top">
																	<p className="truncate text-left text-xs text-slate-500">
																		{perm.key}
																	</p>
																</td>
															) : null}
														</tr>
													))}
												</tbody>
											</table>
										</div>
										<PageIndex
											page={routinePageSafe}
											totalItems={routineRows.length}
											pageSize={PERMISSION_PAGE_SIZE}
											onPageChange={setRoutinePage}
											hideWhenSinglePage
											showRange
											itemLabel="permissions"
											className="mt-3"
										/>
									</div>
								) : null}

								{!readOnly && !activeItem.appliedAt && !activeItem.isSelf ? (
									<div className="space-y-2">
										<Label htmlFor="revoke-reason" className="text-slate-700">
											Reason · required to revoke
										</Label>
										<Textarea
											id="revoke-reason"
											value={revokeReason}
											onChange={(e) => setRevokeReason(e.target.value)}
											placeholder="Kept in the audit trail"
											className="glass-form-control min-h-[80px]"
										/>
										<p className="text-xs text-slate-500">
											Decisions save as you go.
										</p>
									</div>
								) : (
									<p className="text-sm text-slate-600">
										{activeItem.appliedAt
											? "Revocation already applied."
											: readOnly
												? `Recorded: ${decisionLabel(activeItem.decision)}`
												: null}
										{activeItem.reviewerName
											? ` by ${activeItem.reviewerName}`
											: ""}
										{activeItem.note &&
										activeItem.note !== SELF_REVIEW_ESCALATION_NOTE
											? ` · ${activeItem.note}`
											: ""}
									</p>
								)}
							</div>
						) : (
							<p className="min-w-0 py-12 text-center text-sm text-slate-600">
								Pick a holder from the queue, or clear the filters.
							</p>
						)}
					</div>
				</CardContent>
			</Card>

			{review.status === "open" && summary.revokePending > 0 ? (
				<footer className="flex flex-col gap-3 border-t border-slate-200 pt-6 lg:flex-row lg:items-center lg:justify-end">
					<Button
						type="button"
						onClick={() => setApplyOpen(true)}
						className="delete-btn shrink-0"
					>
						<ShieldX className="h-4 w-4" />
						Apply revocations
					</Button>
				</footer>
			) : review.status === "open" ? null : (
				<p className="text-sm text-slate-600">
					This review is closed. {summary.keep} kept, {summary.revoke} revoked,{" "}
					{summary.revokeApplied} applied.
				</p>
			)}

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
