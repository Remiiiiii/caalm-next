"use client";

import {
	AlertTriangle,
	CheckCircle2,
	ExternalLink,
	Eye,
	FileText,
	Info,
	Loader2,
	Users,
	X,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { agingLabel } from "@/components/approvals/ApprovalsAttentionStrip";
import { useApprovalsView } from "@/components/approvals/ApprovalsViewContext";
import ApprovalWaitingBanner from "@/components/contracts/approval/ApprovalWaitingBanner";
import ApprovalWorkflowActions from "@/components/contracts/approval/ApprovalWorkflowActions";
import ContractApprovalFlowCanvas from "@/components/contracts/approval/ContractApprovalFlowCanvas";
import ContractApprovalFlowDialog from "@/components/contracts/approval/ContractApprovalFlowDialog";
import DocumentViewer from "@/components/DocumentViewer";
import FormattedDateTime from "@/components/FormattedDateTime";
import LicenseApprovalFlowDialog from "@/components/licenses/LicenseApprovalFlowDialog";
import { PlaybookDeviationsPanel } from "@/components/playbook/PlaybookDeviationsPanel";
import EntityPreviewSheetShell from "@/components/preview/EntityPreviewSheetShell";
import {
	previewSectionClass,
	previewSectionHeaderClass,
} from "@/components/preview/previewSheetParts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PERMISSIONS } from "@/constants/permissions";
import { useToast } from "@/hooks/use-toast";
import { useContractApprovalWorkflow } from "@/hooks/useContractApprovalWorkflow";
import { useLicenseApprovalWorkflow } from "@/hooks/useLicenseApprovalWorkflow";
import { usePermissions } from "@/hooks/usePermissions";
import {
	type ApprovalQueueItem,
	slaBadgeClasses,
	slaBadgeLabel,
	statusBadgeClasses,
	statusLabel,
} from "@/lib/approvals/approvalsListUtils";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { buildSeededDeviationReport } from "@/lib/playbook/seeded-deviations";
import { cn, constructFileUrl } from "@/lib/utils";
import type { DeviationReport } from "@/types/playbook-deviations";

interface ApprovalDecideSheetProps {
	item: ApprovalQueueItem | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	canDecide: boolean;
	/** When set, review UI shows this report instead of the seeded fixture. */
	deviationReport?: DeviationReport | null;
}

type Decision = "approved" | "rejected" | "changes_requested";

export default function ApprovalDecideSheet({
	item,
	open,
	onOpenChange,
	canDecide,
	deviationReport,
}: ApprovalDecideSheetProps) {
	const { permissions } = usePermissions();
	const router = useRouter();
	const pathname = usePathname();
	const { toast } = useToast();
	const { setPreviewItem } = useApprovalsView();
	const contractIdForWorkflow =
		open && item?.entity === "contract" ? item.decisionId : null;
	const licenseIdForWorkflow =
		open && item?.entity === "license" ? item.decisionId : null;
	const {
		workflow: contractWorkflow,
		decide: decideContractWorkflow,
		reassign: reassignContractWorkflow,
		resubmit: resubmitContractWorkflow,
		claim: claimContractWorkflow,
		isLoading: contractWorkflowLoading,
		refresh: refreshContractWorkflow,
	} = useContractApprovalWorkflow(contractIdForWorkflow);
	const {
		workflow: licenseWorkflow,
		decide: decideLicenseWorkflow,
		reassign: reassignLicenseWorkflow,
		resubmit: resubmitLicenseWorkflow,
		claim: claimLicenseWorkflow,
		isLoading: licenseWorkflowLoading,
		refresh: refreshLicenseWorkflow,
	} = useLicenseApprovalWorkflow(licenseIdForWorkflow);
	const workflow =
		item?.entity === "contract" ? contractWorkflow : licenseWorkflow;
	const decideWorkflow =
		item?.entity === "contract"
			? decideContractWorkflow
			: decideLicenseWorkflow;
	const reassignWorkflow =
		item?.entity === "contract"
			? reassignContractWorkflow
			: reassignLicenseWorkflow;
	const resubmitWorkflow =
		item?.entity === "contract"
			? resubmitContractWorkflow
			: resubmitLicenseWorkflow;
	const claimWorkflow =
		item?.entity === "contract" ? claimContractWorkflow : claimLicenseWorkflow;
	const workflowLoading =
		item?.entity === "contract"
			? contractWorkflowLoading
			: licenseWorkflowLoading;
	const [notes, setNotes] = useState("");
	const [busy, setBusy] = useState(false);
	const [viewerOpen, setViewerOpen] = useState(false);
	const [managerDialogOpen, setManagerDialogOpen] = useState(false);
	const [playbookReport, setPlaybookReport] = useState<DeviationReport | null>(
		null,
	);
	const [playbookLoading, setPlaybookLoading] = useState(false);
	const [playbookSeeded, setPlaybookSeeded] = useState(false);

	useEffect(() => {
		if (!open) setManagerDialogOpen(false);
	}, [open]);

	useEffect(() => {
		if (!open || item?.entity !== "contract") {
			setPlaybookReport(null);
			setPlaybookLoading(false);
			setPlaybookSeeded(false);
			return;
		}

		if (deviationReport !== undefined) {
			setPlaybookReport(deviationReport);
			setPlaybookLoading(false);
			setPlaybookSeeded(false);
			return;
		}

		// 5.4 AC: review UI shows severity for seeded deviations until live
		// document extract is wired into this sheet.
		setPlaybookLoading(true);
		const report = buildSeededDeviationReport();
		setPlaybookReport(report);
		setPlaybookSeeded(true);
		setPlaybookLoading(false);
	}, [open, item?.entity, item?.id, deviationReport]);

	if (!item) return null;

	const canReview =
		item.entity === "contract"
			? permissions.includes(PERMISSIONS.CONTRACTS.REVIEW) || canDecide
			: canDecide;

	const docUrl =
		item.bucketFileId && item.entity === "contract"
			? constructFileUrl(item.bucketFileId)
			: item.documentUrl;

	const handleDecision = async (decision: Decision) => {
		if (
			!workflow?.canDecideAsAssignee &&
			!workflow?.canAdminOverrideActiveStep &&
			!workflow?.canAdminOverrideCompleted
		)
			return;
		if (decision === "rejected" && !workflow.canReject) return;
		if (
			(decision === "rejected" || decision === "changes_requested") &&
			!notes.trim()
		) {
			toast({
				title: "Notes required",
				description: "Add a short note for deny or request changes.",
				variant: "destructive",
			});
			return;
		}

		setBusy(true);
		try {
			await decideWorkflow({
				decision,
				notes,
				path:
					pathname ||
					(item.entity === "contract"
						? "/contracts/approvals"
						: "/licenses/approvals"),
			});
			toast({
				title:
					decision === "approved"
						? "Step approved"
						: decision === "changes_requested"
							? "Changes requested"
							: "Rejected",
				description: "Approval workflow updated.",
			});
			router.refresh();
			if (notes.trim()) {
				toast({
					title: "Decision recorded",
					description: `Notes: ${notes.trim().slice(0, 80)}${notes.trim().length > 80 ? "…" : ""}`,
				});
			}
			setNotes("");
			setPreviewItem(null);
			onOpenChange(false);
		} catch (err) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(
					err,
					"Could not complete that decision. Please try again.",
				),
				variant: "destructive",
			});
		} finally {
			setBusy(false);
		}
	};

	const isPending =
		item.status === "pending-review" || item.status === "action-required";

	const canActOnWorkflow =
		!!(workflow?.canDecideAsAssignee || workflow?.canAdminOverrideActiveStep) &&
		isPending;

	return (
		<>
			<EntityPreviewSheetShell
				open={open}
				onOpenChange={onOpenChange}
				title={item.title}
				description={
					item.subtitle ||
					(item.entity === "contract" ? "Contract review" : "License review")
				}
				icon={FileText}
				statusBanner={
					<div className="flex flex-wrap items-center justify-center gap-2 border-b border-white/45 px-5 py-2.5">
						<Badge
							variant="outline"
							className={cn(
								"border capitalize",
								statusBadgeClasses(item.status),
							)}
						>
							{statusLabel(item.status)}
						</Badge>
						<Badge
							variant="outline"
							className={cn(
								"border",
								item.slaStatus
									? slaBadgeClasses(item.slaStatus)
									: "border-white/50 bg-white/60 text-slate-600",
							)}
						>
							{slaBadgeLabel(item) || `Waiting ${agingLabel(item)}`}
						</Badge>
					</div>
				}
				footer={
					<div className="flex w-full flex-col gap-3">
						{(canReview &&
							docUrl &&
							item.entity === "contract" &&
							item.bucketFileId) ||
						docUrl ? (
							<div className="flex flex-wrap items-center gap-2">
								{canReview &&
									docUrl &&
									item.entity === "contract" &&
									item.bucketFileId && (
										<Button
											type="button"
											variant="outline"
											className="primary-btn cursor-pointer px-3 sm:px-4"
											onClick={() => setViewerOpen(true)}
										>
											<FileText className="h-4 w-4" />
											Open document
										</Button>
									)}
								{docUrl ? (
									<Button
										asChild
										variant="outline"
										className="primary-btn cursor-pointer px-3 sm:px-4"
									>
										<a href={docUrl} target="_blank" rel="noopener noreferrer">
											<ExternalLink className="h-4 w-4" />
											Open link
										</a>
									</Button>
								) : null}
							</div>
						) : null}

						{canActOnWorkflow ? (
							<div className="flex flex-wrap items-center justify-between gap-2">
								{workflow?.canReject ? (
									<Button
										type="button"
										variant="outline"
										className="cursor-pointer text-red border-red/20 hover:bg-red/10"
										disabled={busy}
										onClick={() => handleDecision("rejected")}
									>
										{busy ? (
											<Loader2 className="h-4 w-4 animate-spin" />
										) : (
											<X className="h-4 w-4" />
										)}
										{busy ? "Denying…" : "Deny"}
									</Button>
								) : (
									<span />
								)}
								<div className="flex flex-wrap items-center gap-2">
									<Button
										type="button"
										variant="outline"
										className="primary-btn cursor-pointer px-3 sm:px-4"
										disabled={busy}
										onClick={() => handleDecision("changes_requested")}
									>
										{busy ? (
											<Loader2 className="h-4 w-4 animate-spin" />
										) : null}
										{busy ? "Requesting…" : "Request changes"}
									</Button>
									<Button
										type="button"
										className="primary-btn cursor-pointer px-3 sm:px-4"
										disabled={busy}
										onClick={() => handleDecision("approved")}
									>
										{busy ? (
											<Loader2 className="h-4 w-4 animate-spin" />
										) : (
											<CheckCircle2 className="h-4 w-4" />
										)}
										{busy ? "Approving…" : "Approve"}
									</Button>
								</div>
							</div>
						) : null}
					</div>
				}
			>
				{(item.entity === "contract" || item.entity === "license") && (
					<section className={cn(previewSectionClass, "overflow-hidden p-0")}>
						<div
							className={cn(
								previewSectionHeaderClass,
								"flex items-center justify-between gap-2",
							)}
						>
							<p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
								Approval workflow
							</p>
							{workflow ? (
								<button
									type="button"
									aria-label="Open approval workflow"
									className="cursor-pointer rounded-md p-1 text-navy-blue transition-colors duration-200 hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-blue/40"
									onClick={() => setManagerDialogOpen(true)}
								>
									<Eye className="h-4 w-4" />
								</button>
							) : null}
						</div>
						<div className="p-3">
							{workflowLoading ? (
								<div className="flex h-24 items-center justify-center text-xs text-slate-500">
									<Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
									Loading workflow…
								</div>
							) : workflow ? (
								<div className="space-y-3">
									<div className="overflow-x-auto">
										<ContractApprovalFlowCanvas workflow={workflow} />
									</div>
									<ApprovalWaitingBanner
										workflow={workflow}
										entityLabel={
											item.entity === "license" ? "license" : "contract"
										}
									/>
									<ApprovalWorkflowActions
										workflow={workflow}
										busy={busy}
										onClaim={async () => {
											await claimWorkflow({
												path:
													pathname ||
													(item.entity === "contract"
														? "/contracts/approvals"
														: "/licenses/approvals"),
											});
											toast({
												title: "Step claimed",
												description: "You are now assigned to this step.",
											});
											router.refresh();
										}}
										onReassign={async (assigneeUserIds, reason) => {
											await reassignWorkflow({
												assigneeUserIds,
												reason,
												path:
													pathname ||
													(item.entity === "contract"
														? "/contracts/approvals"
														: "/licenses/approvals"),
											});
											toast({
												title: "Step reassigned",
												description: "Approval assignees were updated.",
											});
											router.refresh();
										}}
										onResubmit={async () => {
											await resubmitWorkflow({
												path:
													pathname ||
													(item.entity === "contract"
														? "/contracts/approvals"
														: "/licenses/approvals"),
											});
											toast({
												title: "Resubmitted",
												description: "Department review restarted.",
											});
											router.refresh();
										}}
									/>
								</div>
							) : (
								<p className="text-xs text-slate-500">Workflow unavailable</p>
							)}
						</div>
					</section>
				)}

				{item.entity === "contract" ? (
					<section className={cn(previewSectionClass, "overflow-hidden p-0")}>
						<div className={previewSectionHeaderClass}>
							<p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
								Playbook check
							</p>
						</div>
						<div className="p-3">
							<PlaybookDeviationsPanel
								report={playbookReport}
								loading={playbookLoading}
								seeded={playbookSeeded}
							/>
						</div>
					</section>
				) : null}

				<section className={cn(previewSectionClass, "space-y-3 p-4")}>
					<div className="flex items-start gap-3">
						<Users className="mt-0.5 h-4 w-4 shrink-0 text-navy-blue" />
						<div className="min-w-0">
							<p className="text-xs text-slate-500">Department / Assignees</p>
							<p className="text-sm text-slate-700">
								{item.department || "—"}
								{item.assignees.length > 0
									? ` · ${item.assignees.join(", ")}`
									: ""}
							</p>
						</div>
					</div>
					<div className="flex items-start gap-3">
						<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-navy-blue" />
						<div className="min-w-0">
							<p className="text-xs text-slate-500">Type</p>
							<p className="text-sm text-slate-700">{item.itemType || "—"}</p>
						</div>
					</div>
					<div className="flex items-start gap-3">
						<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-navy-blue" />
						<div className="min-w-0">
							<p className="text-xs text-slate-500">Submitted</p>
							<p className="text-sm text-slate-700">
								<FormattedDateTime date={item.submittedAt} className="body-2" />
							</p>
						</div>
					</div>
					{item.vendor ? (
						<div>
							<p className="text-xs text-slate-500">Vendor</p>
							<p className="text-sm text-slate-700">{item.vendor}</p>
						</div>
					) : null}
					{typeof item.amount === "number" && item.amount > 0 ? (
						<div>
							<p className="text-xs text-slate-500">Amount</p>
							<p className="text-sm text-slate-700">
								$
								{new Intl.NumberFormat("en-US", {
									minimumFractionDigits: 2,
									maximumFractionDigits: 2,
								}).format(item.amount)}
							</p>
						</div>
					) : null}
				</section>

				{canActOnWorkflow ? (
					<div className="space-y-2">
						<label
							htmlFor="approval-notes"
							className="text-sm font-medium text-slate-700"
						>
							Decision notes
						</label>
						<Textarea
							id="approval-notes"
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							placeholder="Required for deny or request changes"
							className="min-h-[88px] border-[0.25px] border-slate-300 bg-white shadow-none focus-visible:border-[#078FAB]"
						/>
						<p className="flex items-start gap-2 text-xs text-slate-500">
							<Info
								className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500"
								aria-hidden
							/>
							<span>Notes are shared with the submitter log.</span>
						</p>
					</div>
				) : null}
			</EntityPreviewSheetShell>

			{item.entity === "contract" && item.bucketFileId && (
				<DocumentViewer
					isOpen={viewerOpen}
					onClose={() => setViewerOpen(false)}
					file={{
						id: item.id,
						name: item.title,
						type: item.fileExtension || "pdf",
						size: String(item.fileSize ?? "Unknown"),
						url: constructFileUrl(item.bucketFileId),
						createdAt: item.submittedAt,
						createdBy: item.ownerLabel || "Unknown",
					}}
				/>
			)}
			{item.entity === "contract" ? (
				<ContractApprovalFlowDialog
					open={managerDialogOpen}
					onOpenChange={(next) => {
						setManagerDialogOpen(next);
						if (!next) {
							void refreshContractWorkflow();
							router.refresh();
						}
					}}
					contractId={item.decisionId}
					contractName={item.title}
				/>
			) : (
				<LicenseApprovalFlowDialog
					open={managerDialogOpen}
					onOpenChange={(next) => {
						setManagerDialogOpen(next);
						if (!next) {
							void refreshLicenseWorkflow();
							router.refresh();
						}
					}}
					licenseId={item.decisionId}
					licenseName={item.title}
				/>
			)}
		</>
	);
}
