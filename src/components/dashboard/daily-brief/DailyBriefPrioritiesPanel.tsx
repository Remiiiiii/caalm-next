"use client";

import { CalendarDays, Check, Lock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { useDailyBriefPriorityQueue } from "@/hooks/useDailyBriefPriorityQueue";
import {
	humanAssignee,
	humanizePriorityLine,
	isUnassignedPriority,
} from "@/lib/dashboard/daily-brief/display";
import {
	ROLLOVER_CEO_THRESHOLD,
	ROLLOVER_WARN_PER_DAY,
} from "@/lib/dashboard/daily-brief/rollover-policy";
import type {
	DailyBriefAction,
	DailyBriefPriority,
} from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";
import { AssignOwnerDropdown } from "./AssignOwnerDropdown";

const SCOPE_STYLE: Record<DailyBriefPriority["scope"], string> = {
	TODAY_HARD_DEADLINE: "bg-red/10 text-red border-red/25",
	UPCOMING_SLA: "bg-[#0f5384]/10 text-slate-700 border-[#0f5384]/20",
};

const SCOPE_LABEL: Record<DailyBriefPriority["scope"], string> = {
	TODAY_HARD_DEADLINE: "Today · hard deadline",
	UPCOMING_SLA: "Upcoming SLA",
};

const OUTLINE_ACTION_CLASS =
	"inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors duration-200 hover:border-blue-300 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50";

function PriorityPill({ children }: { children: ReactNode }) {
	return (
		<span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
			{children}
		</span>
	);
}

function SectionLabel({ children }: { children: ReactNode }) {
	return (
		<div className="mb-1 text-xs font-bold text-slate-500">{children}</div>
	);
}

function contractIdFor(priority: DailyBriefPriority): string | null {
	if (
		priority.source.kind === "contract_expiry" ||
		priority.source.kind === "contract_review" ||
		priority.source.kind === "approval"
	) {
		return priority.source.refId;
	}
	return priority.id;
}

function NavigateAction({
	action,
	disabled,
	onNavigate,
}: {
	action: DailyBriefAction;
	disabled: boolean;
	onNavigate: () => void;
}) {
	if (action.kind !== "navigate" || !action.href) return null;
	return (
		<Link
			href={action.href}
			className={OUTLINE_ACTION_CLASS}
			aria-disabled={disabled}
			onClick={(e) => {
				if (disabled) {
					e.preventDefault();
					return;
				}
				onNavigate();
			}}
			tabIndex={disabled ? -1 : 0}
		>
			{action.label}
		</Link>
	);
}

function PriorityBadge({
	n,
	resolved,
	muted,
	isActive,
}: {
	n: number;
	resolved: boolean;
	muted: boolean;
	isActive: boolean;
}) {
	return (
		<div className="relative flex h-[22px] w-[22px] shrink-0 items-center justify-center">
			{isActive ? (
				<>
					<span
						className="daily-brief-priority-radar absolute inset-0 rounded-full border-[#078fab]"
						aria-hidden
					/>
					<span
						className="daily-brief-priority-radar daily-brief-priority-radar-delay absolute inset-0 rounded-full border-[#0f5384]"
						aria-hidden
					/>
				</>
			) : null}
			<span
				className={cn(
					"relative flex h-[22px] w-[22px] items-center justify-center rounded-full text-[10px] font-bold text-white",
					resolved || muted ? "bg-slate-300" : "bg-[#0f5384]",
				)}
			>
				{n}
			</span>
		</div>
	);
}

/**
 * Clearance under a badge before its segment starts.
 * Keep small: large row padding (e.g. py-5 on the grid) stacks between items and
 * creates a huge empty gap from the segment end to the next number.
 */
const RAIL_GAP_PX = 6;

function PriorityRow({
	priority,
	queueState,
	onNavigateAway,
	isLast,
}: {
	priority: DailyBriefPriority;
	queueState: { locked: boolean; complete: boolean };
	onNavigateAway: (priorityId: string) => void;
	isLast: boolean;
}) {
	const resolved = priority.status === "RESOLVED";
	const muted = queueState.locked && !resolved;
	const ownerLabel = humanAssignee(priority.assignee, priority.ownerUserId);
	const contractId = contractIdFor(priority);
	const showAssign =
		!resolved && isUnassignedPriority(priority) && Boolean(contractId);
	const isActive = !resolved && !muted;

	return (
		<div
			className={cn((muted || resolved) && "opacity-70")}
			data-testid="daily-brief-priority"
			data-priority-locked={muted ? "true" : "false"}
		>
			{/*
			 * No py on the grid: padding belongs on the content column only.
			 * The rail stretches the full row height so its segment can end just
			 * above the next number (next row's small top spacer), not 40px away.
			 */}
			<div className="grid grid-cols-[2rem_1fr] gap-x-3">
				<div className="flex flex-col items-center self-stretch">
					{/* Match content column pt-2 so badge lines up with the title */}
					<div className="h-2 shrink-0" aria-hidden />
					{muted ? (
						<div className="mb-1.5 h-[18px] w-full shrink-0" aria-hidden />
					) : null}

					<PriorityBadge
						n={priority.n}
						resolved={resolved}
						muted={muted}
						isActive={isActive}
					/>

					{/* Separate segment for this item; flex-1 tracks this item's height. */}
					{!isLast ? (
						<>
							<div
								className="shrink-0"
								style={{ height: RAIL_GAP_PX }}
								aria-hidden
							/>
							<div
								className="w-px min-h-[12px] flex-1 bg-slate-300"
								style={{ marginBottom: -24 }}
								data-testid="daily-brief-priority-rail-segment"
								aria-hidden
							/>
						</>
					) : null}
				</div>

				<div
					className={cn("min-w-0 py-2", !isLast && "border-b border-slate-200")}
				>
					{muted ? (
						<p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
							<Lock className="h-3.5 w-3.5 shrink-0" />
							Complete the item above first
						</p>
					) : null}

					<div className="mb-2 flex min-h-[22px] flex-wrap items-center gap-2">
						<div
							className={cn(
								"text-[14px] font-semibold text-slate-700",
								resolved && "text-slate-400 line-through",
							)}
						>
							{priority.title}
						</div>
						{priority.rolledOverFromDate ? (
							<span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
								Rolled over
							</span>
						) : null}
						<span
							className={cn(
								"inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
								SCOPE_STYLE[priority.scope],
							)}
						>
							{SCOPE_LABEL[priority.scope]}
						</span>
						{resolved ? (
							<span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-green/30 bg-green/10 px-2 py-0.5 text-[10.5px] font-bold text-[#0f9d74]">
								<Check className="h-3 w-3" />
								Resolved {priority.resolvedAgoLabel || ""}
							</span>
						) : null}
					</div>

					<div className="mb-3 flex flex-wrap gap-1.5">
						{priority.financialImpact ? (
							<PriorityPill>{priority.financialImpact}</PriorityPill>
						) : null}
						<PriorityPill>Owner: {ownerLabel}</PriorityPill>
						<PriorityPill>{priority.deadlineLabel}</PriorityPill>
					</div>

					<div>
						<SectionLabel>Why it matters</SectionLabel>
						<p className="mb-3 text-[13px] leading-snug text-slate-600">
							{humanizePriorityLine(priority.why)}
						</p>
						<SectionLabel>What this means</SectionLabel>
						<ul className="mb-3 list-disc space-y-0.5 pl-[18px] text-[13px] leading-snug text-slate-600">
							{priority.whatThisMeans.map((line) => (
								<li key={line}>{humanizePriorityLine(line)}</li>
							))}
						</ul>
					</div>

					{!resolved && (priority.actions.length > 0 || showAssign) ? (
						<>
							<SectionLabel>Suggested actions</SectionLabel>
							<div className="flex flex-wrap items-center gap-2">
								{showAssign && contractId ? (
									<AssignOwnerDropdown
										contractId={contractId}
										onNavigate={() => onNavigateAway(priority.id)}
									/>
								) : null}
								{priority.actions.map((action) => (
									<NavigateAction
										key={action.id}
										action={action}
										disabled={muted}
										onNavigate={() => onNavigateAway(priority.id)}
									/>
								))}
								{priority.relatedEvent ? (
									<span className="inline-flex items-center gap-1.5 rounded-md border border-[#078fab]/30 bg-[#078fab]/5 px-2.5 py-1.5 text-[11.5px] font-semibold text-[#078fab]">
										<CalendarDays className="h-3.5 w-3.5" />
										Discuss in {priority.relatedEvent.time}{" "}
										{priority.relatedEvent.title}
									</span>
								) : null}
							</div>
						</>
					) : null}
				</div>
			</div>
		</div>
	);
}

export function DailyBriefPrioritiesPanel({
	priorities,
	refresh,
	orgId,
	division,
}: {
	priorities: DailyBriefPriority[];
	refresh: () => void;
	orgId: string;
	division: string;
}) {
	const { toast } = useToast();
	const { markWatching, stateFor, pollFast } = useDailyBriefPriorityQueue(
		priorities,
		refresh,
		orgId,
		division,
	);

	useEffect(() => {
		const rolled = priorities.filter((p) => p.rolledOverFromDate);
		const warnKey = `caalm:daily-brief:rollover-warn:${orgId}:${division}`;
		if (
			rolled.length >= ROLLOVER_WARN_PER_DAY &&
			typeof window !== "undefined" &&
			!sessionStorage.getItem(warnKey)
		) {
			sessionStorage.setItem(warnKey, "1");
			toast({
				title: "Several priorities rolled over",
				description: `${rolled.length} items carried into today. Finish them in order so nothing keeps slipping.`,
			});
		}
		if (rolled.length >= ROLLOVER_CEO_THRESHOLD) {
			const key = `caalm:daily-brief:ceo-escalation:${orgId}:${division}`;
			if (typeof window !== "undefined" && !sessionStorage.getItem(key)) {
				sessionStorage.setItem(key, "1");
				void fetch("/api/dashboard/daily-brief/rollover-escalation", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						orgId,
						division,
						rolloverCount: rolled.length,
					}),
				});
			}
		}
	}, [priorities, toast, orgId, division]);

	useEffect(() => {
		if (!pollFast) return;
		const id = window.setInterval(() => {
			refresh();
		}, 20000);
		return () => window.clearInterval(id);
	}, [pollFast, refresh]);

	if (priorities.length === 0) {
		return (
			<p className="py-4 text-sm text-slate-500">
				Nothing urgent today. All tracked items are resolved or on schedule.
			</p>
		);
	}

	return (
		<div className="pl-1">
			{priorities.map((priority, index) => (
				<PriorityRow
					key={priority.id}
					priority={priority}
					queueState={stateFor(priority)}
					onNavigateAway={markWatching}
					isLast={index === priorities.length - 1}
				/>
			))}
		</div>
	);
}
