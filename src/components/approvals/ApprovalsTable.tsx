"use client";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { agingLabel } from "@/components/approvals/ApprovalsAttentionStrip";
import ApprovalsMobileList from "@/components/approvals/ApprovalsMobileList";
import { useApprovalsView } from "@/components/approvals/ApprovalsViewContext";
import FormattedDateTime from "@/components/FormattedDateTime";
import { Badge } from "@/components/ui/badge";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	DATA_TABLE_ACTIONS_HEAD,
	DATA_TABLE_ACTIONS_TRIGGER,
	DATA_TABLE_BODY_ROW_CLICKABLE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_SUBTEXT,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { Checkbox } from "@/components/ui/checkbox";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { PERMISSIONS } from "@/constants/permissions";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/usePermissions";
import {
	type ApprovalQueueItem,
	isSlaAtRisk,
	isSlaBreached,
	slaBadgeClasses,
	slaBadgeLabel,
	statusBadgeClasses,
	statusLabel,
} from "@/lib/approvals/approvalsListUtils";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

interface ApprovalsTableProps {
	items: ApprovalQueueItem[];
	canDecide: boolean;
}

export default function ApprovalsTable({
	items,
	canDecide,
}: ApprovalsTableProps) {
	const {
		selectedIds,
		toggleSelected,
		selectAll,
		clearSelection,
		setPreviewItem,
		entity,
	} = useApprovalsView();
	const { permissions } = usePermissions();
	const router = useRouter();
	const pathname = usePathname();
	const { toast } = useToast();
	const [busyId, setBusyId] = useState<string | null>(null);

	const allSelected =
		items.length > 0 && items.every((i) => selectedIds.includes(i.id));

	const canReview =
		entity === "contract"
			? permissions.includes(PERMISSIONS.CONTRACTS.REVIEW) || canDecide
			: canDecide;

	const decideLicenseStep = async (licenseId: string) => {
		const res = await fetch(
			`/api/licenses/${licenseId}/approval-workflow/decide`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					decision: "approved",
					path: pathname || "/licenses/approvals",
				}),
			},
		);
		const json = await res.json();
		if (!res.ok || !json.success) {
			throw new Error(json.error || "Failed to approve step");
		}
		return json.data;
	};

	const decideContractStep = async (contractId: string) => {
		const res = await fetch(
			`/api/contracts/${contractId}/approval-workflow/decide`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					decision: "approved",
					path: pathname || "/contracts/approvals",
				}),
			},
		);
		const json = await res.json();
		if (!res.ok || !json.success) {
			throw new Error(json.error || "Failed to approve step");
		}
		return json.data;
	};

	const quickApprove = async (item: ApprovalQueueItem) => {
		if (!canDecide) return;
		setBusyId(item.id);
		try {
			if (item.entity === "contract") {
				const result = await decideContractStep(item.decisionId);
				toast({
					title: "Step approved",
					description:
						result?.contractStatus === "active"
							? "Contract is now active."
							: "Approval workflow advanced.",
				});
				router.refresh();
			} else {
				const result = await decideLicenseStep(item.decisionId);
				toast({
					title: "Step approved",
					description:
						result?.contractStatus === "active"
							? "License is now active."
							: "Approval workflow advanced.",
				});
				router.refresh();
			}
		} catch (err) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(
					err,
					"Could not approve this item. Please try again.",
				),
				variant: "destructive",
			});
		} finally {
			setBusyId(null);
		}
	};

	if (items.length === 0) {
		return (
			<div className="flex flex-col items-center justify-center text-center py-12 px-4">
				<Image
					src="/assets/icons/no-data.svg"
					alt="No approvals found"
					width={200}
					height={200}
					className="mx-auto mb-4 opacity-60"
				/>
				<p className="body-1 text-slate-700">No items in this queue</p>
			</div>
		);
	}

	return (
		<>
			<ApprovalsMobileList
				items={items}
				selectedIds={selectedIds}
				busyId={busyId}
				canReview={canReview}
				canDecide={canDecide}
				onToggleSelected={toggleSelected}
				onPreview={setPreviewItem}
				onQuickApprove={quickApprove}
			/>
			<CaalmDataTable className="hidden md:block">
				<TableHeader className="[&_tr]:border-b-0">
					<TableRow className={DATA_TABLE_HEADER_ROW}>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-2 w-10`}>
							<Checkbox
								checked={allSelected}
								onCheckedChange={(checked) => {
									if (checked) selectAll(items.map((i) => i.id));
									else clearSelection();
								}}
								aria-label="Select all"
								className="cursor-pointer"
							/>
						</TableHead>
						<TableHead
							className={`${DATA_TABLE_HEADER_CELL} px-3 sticky left-10 z-10 backdrop-blur-md bg-transparent`}
						>
							Item
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Type
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Department
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Assigned
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Submitted
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							SLA
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Status
						</TableHead>
						<TableHead className={DATA_TABLE_ACTIONS_HEAD}>
							<span className="sr-only">Actions</span>
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody className="[&_tr:last-child>td]:border-b-0">
					{items.map((item) => (
						<TableRow
							key={item.id}
							className={cn(
								DATA_TABLE_BODY_ROW_CLICKABLE,
								"group",
								selectedIds.includes(item.id) &&
									"bg-blue/10 [&>td:first-child]:relative [&>td:first-child]:before:absolute [&>td:first-child]:before:inset-y-0 [&>td:first-child]:before:left-0 [&>td:first-child]:before:w-0.5 [&>td:first-child]:before:bg-navy-blue",
							)}
							onClick={() => canReview && setPreviewItem(item)}
						>
							<TableCell
								className="py-3 pl-4 pr-2"
								onClick={(e) => e.stopPropagation()}
							>
								<Checkbox
									checked={selectedIds.includes(item.id)}
									onCheckedChange={() => toggleSelected(item.id)}
									aria-label={`Select ${item.title}`}
									className="cursor-pointer"
								/>
							</TableCell>
							<TableCell className="py-3 sticky left-10 z-10 backdrop-blur-md bg-white/10 group-hover:bg-white/25 border-r border-white/30">
								<div className="min-w-0 max-w-[220px]">
									<p
										className={cn(DATA_TABLE_PRIMARY_TITLE, "truncate")}
										title={item.title}
									>
										{item.title}
									</p>
									{item.subtitle && (
										<p className={cn(DATA_TABLE_PRIMARY_SUBTEXT, "truncate")}>
											{item.subtitle}
										</p>
									)}
								</div>
							</TableCell>
							<TableCell
								className={cn(
									DATA_TABLE_BODY_TEXT,
									"whitespace-nowrap py-3",
								)}
							>
								{item.itemType || "—"}
							</TableCell>
							<TableCell
								className={cn(
									DATA_TABLE_BODY_TEXT,
									"whitespace-nowrap py-3",
								)}
							>
								{item.department || "—"}
							</TableCell>
							<TableCell
								className={cn(
									DATA_TABLE_BODY_TEXT,
									"max-w-[140px] truncate whitespace-nowrap py-3",
								)}
							>
								{item.assignees.length > 0 ? item.assignees.join(", ") : "—"}
							</TableCell>
							<TableCell
								className={cn(
									DATA_TABLE_BODY_TEXT,
									"whitespace-nowrap py-3",
								)}
							>
								<FormattedDateTime date={item.submittedAt} className="body-2" />
							</TableCell>
							<TableCell className="py-3 whitespace-nowrap">
								{item.slaStatus || item.dueAt ? (
									<span
										className={cn(
											"inline-block px-2 py-0.5 text-xs rounded-full border",
											slaBadgeClasses(item.slaStatus),
										)}
									>
										{slaBadgeLabel(item) || agingLabel(item)}
									</span>
								) : (
									<span
										className={cn(
											"text-sm",
											isSlaAtRisk(item) || isSlaBreached(item)
												? "text-orange font-medium"
												: "text-slate-600",
										)}
									>
										{agingLabel(item)}
									</span>
								)}
							</TableCell>
							<TableCell className="py-3 whitespace-nowrap">
								<Badge
									variant="outline"
									className={cn(
										"border capitalize",
										statusBadgeClasses(item.status),
									)}
								>
									{statusLabel(item.status)}
								</Badge>
							</TableCell>
							<TableCell
								className="py-3 text-right"
								onClick={(e) => e.stopPropagation()}
							>
								<div
									className={cn(
										"flex items-center justify-end gap-2",
										DATA_TABLE_ACTIONS_TRIGGER,
									)}
								>
									{canReview && (
										<Button
											type="button"
											size="sm"
											variant="outline"
											className="cursor-pointer h-8"
											onClick={() => setPreviewItem(item)}
										>
											Review
										</Button>
									)}
									{canDecide &&
										(item.status === "pending-review" ||
											item.status === "action-required") && (
											<Button
												type="button"
												size="sm"
												className="primary-btn px-3 h-8 cursor-pointer"
												disabled={busyId === item.id}
												onClick={() => quickApprove(item)}
											>
												<PendingActionLabel
													pending={busyId === item.id}
													idleLabel="Approve"
													pendingLabel="Approving…"
												/>
											</Button>
										)}
								</div>
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</CaalmDataTable>
		</>
	);
}
