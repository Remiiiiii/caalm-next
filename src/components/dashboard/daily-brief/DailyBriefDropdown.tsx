"use client";

import { X } from "lucide-react";
import Link from "next/link";
import type {
	DailyBrief,
	DailyBriefPriority,
} from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";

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

function PriorityRow({
	priority,
	onResolve,
}: {
	priority: DailyBriefPriority;
	onResolve: (itemId: string) => void;
}) {
	const resolved = priority.status === "RESOLVED";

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
						{priority.actions.map((action) =>
							action.kind === "resolve" ? (
								<button
									key={action.id}
									type="button"
									className="btn-primary cursor-pointer px-3 text-xs"
									onClick={() => onResolve(priority.id)}
								>
									{action.label}
								</button>
							) : (
								<Link
									key={action.id}
									href={action.href || "#"}
									className="inline-flex items-center gap-1 rounded-md border border-[#0f5384]/25 px-3 py-1.5 text-xs font-semibold text-[#0f5384] hover:bg-[#0f5384]/5"
								>
									{action.label}
								</Link>
							),
						)}
						{priority.relatedEvent ? (
							<span className="inline-flex items-center gap-1 rounded-md border border-[#078fab]/25 bg-[#078fab]/5 px-2.5 py-1 text-[11.5px] font-medium text-[#078fab]">
								📅 Discuss in {priority.relatedEvent.time}{" "}
								{priority.relatedEvent.title}
							</span>
						) : null}
					</div>
				) : null}
			</div>
		</div>
	);
}

export function DailyBriefDropdown({
	brief,
	onResolve,
	onClose,
}: {
	brief: DailyBrief;
	onResolve: (itemId: string) => void;
	onClose: () => void;
}) {
	return (
		<div
			className="absolute left-0 right-0 top-full z-30 overflow-hidden rounded-b-2xl bg-white shadow-[0_24px_48px_-12px_rgba(15,23,42,0.28)]"
			data-testid="daily-brief-dropdown"
		>
			<div className="flex items-center justify-between gap-2 px-7 pb-1 pt-6">
				<h2 className="text-[16px] font-bold text-slate-800">
					Today&apos;s priorities
				</h2>
				<button
					type="button"
					aria-label="Close today's priorities"
					onClick={onClose}
					className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
				>
					<X className="h-4 w-4" />
				</button>
			</div>
			<div className="px-7 pb-7 pt-3">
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
							onResolve={onResolve}
						/>
					))
				)}
			</div>
		</div>
	);
}
