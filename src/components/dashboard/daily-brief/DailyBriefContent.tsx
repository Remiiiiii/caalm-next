"use client";

import { ChevronDown, PenLine } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type {
	DailyBrief,
	DailyBriefAction,
	DailyBriefActionKind,
	DailyBriefPriority,
} from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";
import { DailyBriefOverview } from "./DailyBriefOverview";
import { DraftSummaryEmailDialog } from "./DraftSummaryEmailDialog";
import { MorningBriefsHistory } from "./MorningBriefsHistory";

const SCOPE_STYLE: Record<DailyBriefPriority["scope"], string> = {
	TODAY_HARD_DEADLINE: "bg-red/10 text-red border border-red/25",
	UPCOMING_SLA: "bg-[#0f5384]/10 text-[#0f5384] border border-[#0f5384]/20",
};

const SCOPE_LABEL: Record<DailyBriefPriority["scope"], string> = {
	TODAY_HARD_DEADLINE: "Today · hard deadline",
	UPCOMING_SLA: "Upcoming SLA",
};

function PriorityPill({ children }: { children: React.ReactNode }) {
	return (
		<span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
			{children}
		</span>
	);
}

function ActionButton({
	action,
	pending,
	onRun,
}: {
	action: DailyBriefAction;
	pending: boolean;
	onRun: (kind: DailyBriefActionKind) => void;
}) {
	if (action.kind === "navigate") {
		return (
			<Link
				href={action.href || "#"}
				className="inline-flex items-center gap-1 rounded-md border border-[#0f5384]/25 px-3 py-1.5 text-xs font-semibold text-[#0f5384] hover:bg-[#0f5384]/5"
			>
				{action.label}
			</Link>
		);
	}

	const isPrimary = action.kind === "approve";
	return (
		<button
			type="button"
			disabled={pending}
			className={cn(
				isPrimary
					? "btn-primary cursor-pointer px-3 text-xs disabled:cursor-not-allowed disabled:opacity-60"
					: "inline-flex items-center gap-1 rounded-md border border-[#0f5384]/25 px-3 py-1.5 text-xs font-semibold text-[#0f5384] hover:bg-[#0f5384]/5 disabled:cursor-not-allowed disabled:opacity-60",
			)}
			onClick={() => onRun(action.kind as DailyBriefActionKind)}
		>
			{pending ? "Working…" : action.label}
		</button>
	);
}

function PriorityRow({
	priority,
	onAction,
}: {
	priority: DailyBriefPriority;
	onAction: (
		itemId: string,
		kind: DailyBriefActionKind,
	) => Promise<{ ok: boolean; message?: string }>;
}) {
	const resolved = priority.status === "RESOLVED";
	const [pendingKind, setPendingKind] = useState<DailyBriefActionKind | null>(
		null,
	);
	const [feedback, setFeedback] = useState<{
		tone: "success" | "error";
		text: string;
	} | null>(null);

	const handleRun = async (kind: DailyBriefActionKind) => {
		setPendingKind(kind);
		setFeedback(null);
		const result = await onAction(priority.id, kind);
		setPendingKind(null);
		if (result.message) {
			setFeedback({
				tone: result.ok ? "success" : "error",
				text: result.message,
			});
		}
	};

	return (
		<div
			className="flex gap-3.5 pb-5 last:pb-0"
			data-testid="daily-brief-priority"
		>
			<span
				className={cn(
					"flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-xs font-bold text-white",
					resolved ? "bg-slate-400" : "bg-[#0f5384]",
				)}
			>
				{priority.n}
			</span>
			<div className="min-w-0 flex-1">
				<div className="mb-2 flex flex-wrap items-center gap-2">
					<div
						className={cn(
							"text-[14.5px] font-semibold text-slate-800",
							resolved && "text-slate-500 line-through",
						)}
					>
						{priority.title}
					</div>
					<span
						className={cn(
							"inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold",
							SCOPE_STYLE[priority.scope],
						)}
					>
						{SCOPE_LABEL[priority.scope]}
					</span>
					{resolved ? (
						<span className="inline-flex items-center gap-1 rounded-full border border-green/40 bg-green/10 px-2 py-0.5 text-[10.5px] font-bold text-[#0f9d74]">
							✓ Resolved {priority.resolvedAgoLabel || ""}
						</span>
					) : null}
				</div>

				<div
					className={cn(
						"mb-2.5 flex flex-wrap gap-1.5",
						resolved && "opacity-60",
					)}
				>
					{priority.financialImpact ? (
						<PriorityPill>$ {priority.financialImpact}</PriorityPill>
					) : null}
					<PriorityPill>
						Owner: {priority.assignee || "Unassigned"}
					</PriorityPill>
					<PriorityPill>{priority.deadlineLabel}</PriorityPill>
				</div>

				<div className={cn(resolved && "opacity-60")}>
					<div className="mb-0.5 text-xs font-bold text-slate-500">
						Why it matters
					</div>
					<p className="mb-2.5 text-[13px] leading-snug text-slate-700">
						{priority.why}
					</p>
					<div className="mb-0.5 text-xs font-bold text-slate-500">
						What this means
					</div>
					<ul className="mb-2.5 list-disc space-y-0.5 pl-[18px] text-[13px] leading-snug text-slate-700">
						{priority.whatThisMeans.map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</div>

				{!resolved && priority.actions.length > 0 ? (
					<div className="flex flex-wrap items-center gap-2">
						{priority.actions.map((action) => (
							<ActionButton
								key={action.id}
								action={action}
								pending={pendingKind === action.kind}
								onRun={handleRun}
							/>
						))}
						{priority.relatedEvent ? (
							<span className="inline-flex items-center gap-1 rounded-md border border-[#078fab]/25 bg-[#078fab]/5 px-2.5 py-1 text-[11.5px] font-medium text-[#078fab]">
								📅 Discuss in {priority.relatedEvent.time}{" "}
								{priority.relatedEvent.title}
							</span>
						) : null}
					</div>
				) : null}

				{feedback ? (
					<p
						className={cn(
							"mt-2 text-xs font-medium",
							feedback.tone === "success" ? "text-[#0f9d74]" : "text-red",
						)}
					>
						{feedback.text}
					</p>
				) : null}
			</div>
		</div>
	);
}

export function DailyBriefContent({
	brief,
	onAction,
}: {
	brief: DailyBrief;
	onAction: (
		itemId: string,
		kind: DailyBriefActionKind,
	) => Promise<{ ok: boolean; message?: string }>;
}) {
	const [showPriorities, setShowPriorities] = useState(false);
	const [showDraftEmail, setShowDraftEmail] = useState(false);

	return (
		<div data-testid="daily-brief-dropdown">
			<div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
				<p className="text-[13px] text-slate-700">{brief.summary}</p>
				<div className="mt-2 flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2 text-xs text-slate-500">
						<span className="font-bold text-slate-700">
							{brief.scoreBreakdown.score}% compliance
						</span>
						<span>·</span>
						<span>{brief.scoreBreakdown.summary}</span>
					</div>
					<button
						type="button"
						onClick={() => setShowDraftEmail(true)}
						className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[#0f5384]/25 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#0f5384] hover:bg-[#0f5384]/5"
					>
						<PenLine className="h-3 w-3" />
						Draft summary email
					</button>
				</div>
			</div>

			<DraftSummaryEmailDialog
				open={showDraftEmail}
				onOpenChange={setShowDraftEmail}
				brief={brief}
			/>

			<DailyBriefOverview brief={brief} onAction={onAction} />

			<button
				type="button"
				onClick={() => setShowPriorities((v) => !v)}
				className="mt-5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
				aria-expanded={showPriorities}
			>
				Today&apos;s priorities
				<ChevronDown
					className={cn(
						"h-3.5 w-3.5 transition-transform",
						showPriorities && "rotate-180",
					)}
				/>
			</button>

			{showPriorities ? (
				<div className="mt-4 grid grid-cols-1 gap-5 border-t border-slate-100 pt-4 lg:grid-cols-[200px_1fr]">
					<MorningBriefsHistory history={brief.history} />
					<div className="min-w-0">
						{brief.priorities.length === 0 ? (
							<p className="py-4 text-sm text-slate-500">
								Nothing urgent today — all tracked items are resolved or on
								schedule.
							</p>
						) : (
							brief.priorities.map((priority) => (
								<PriorityRow
									key={priority.id}
									priority={priority}
									onAction={onAction}
								/>
							))
						)}
					</div>
				</div>
			) : null}
		</div>
	);
}
