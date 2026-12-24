"use client";

import {
	AlertTriangle,
	CalendarDays,
	Check,
	Loader2,
	ShieldAlert,
	TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import {
	dailyBriefActivitySummary,
	humanAssignee,
} from "@/lib/dashboard/daily-brief/display";
import {
	StatCardIcon,
	type StatCardIconTone,
} from "@/components/ui/stat-card-icon";
import { formatRelativeTime } from "@/lib/dashboard/daily-brief/build-priorities";
import type {
	DailyBrief,
	DailyBriefActionKind,
	DailyBriefDepartmentCompliance,
	DailyBriefPriority,
	DailyBriefScheduleItem,
} from "@/lib/dashboard/daily-brief/types";
import {
	addCalendarDays,
	isUSBusinessDay,
	nextUSBusinessDay,
} from "@/lib/dashboard/daily-brief/business-calendar";
import { cn } from "@/lib/utils";
import { CONTRACT_DEPARTMENTS } from "../../../../constants";
import { DailyBriefComplianceTrend } from "./DailyBriefComplianceTrend";

const CARD_CLASS = "glass-card border-slate-200/80";
const CARD_TITLE_CLASS = "text-[15px] font-semibold text-slate-700";
/** Wheel scroll always works. The bar itself only appears while the pointer is over the list. */
const HOVER_SCROLL =
	"overflow-y-auto overscroll-contain [scrollbar-width:none] hover:[scrollbar-width:thin] [&::-webkit-scrollbar]:w-0 hover:[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300";
const TIMED_EVENT_BORDERS = [
	"border-[#078fab]",
	"border-navy-blue",
	"border-green",
];
const ACTIVITY_DOTS = ["bg-[#078fab]", "bg-orange", "bg-red"];

function StatTile({
	icon,
	iconTone,
	titleClassName,
	valueClassName,
	cardClassName,
	label,
	value,
	caption,
	captionClassName,
}: {
	icon: typeof AlertTriangle;
	iconTone: StatCardIconTone;
	titleClassName: string;
	valueClassName: string;
	cardClassName?: string;
	label: string;
	value: number | string;
	caption?: string;
	captionClassName?: string;
}) {
	return (
		<div className={cn(CARD_CLASS, "p-4", cardClassName)}>
			<div className="flex items-center gap-2.5">
				<StatCardIcon icon={icon} tone={iconTone} />
				<span className={cn("text-[13px] font-semibold", titleClassName)}>
					{label}
				</span>
			</div>
			<div
				className={cn(
					"mt-3 text-[26px] font-bold leading-none tabular-nums",
					valueClassName,
				)}
			>
				{value}
			</div>
			{caption ? (
				<p
					className={cn("mt-1.5 text-[11px] text-slate-500", captionClassName)}
				>
					{caption}
				</p>
			) : null}
		</div>
	);
}

function SectionLabel({ children }: { children: ReactNode }) {
	return (
		<p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
			{children}
		</p>
	);
}

function departmentBarClass(rate: number): string {
	if (rate >= 95) return "bg-green";
	if (rate >= 90) return "bg-[#078fab]";
	if (rate >= 80) return "bg-navy-blue";
	return "bg-orange";
}

/** Newest history point vs the one before it. No history yet uses the sample caption. */
function complianceChange(
	history: DailyBrief["history"],
	score: number,
): { down: boolean; caption: string } {
	const previous = history[1];
	if (!previous) return { down: false, caption: "+4 pts vs last audit" };
	const delta = score - previous.complianceScore;
	if (delta < 0) return { down: true, caption: `down ${Math.abs(delta)}%` };
	if (delta > 0) return { down: false, caption: `+${delta} pts vs last audit` };
	return { down: false, caption: "Flat vs last audit" };
}

function formatShortDate(date: Date): string {
	return date.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

/** Shown when the calendar has nothing coming up, so the Week ahead block still renders. */
function sampleWeekAhead(
	now: Date,
): Array<{ id: string; when: string; title: string }> {
	const first = nextUSBusinessDay(now);
	const second = nextUSBusinessDay(addCalendarDays(first, 1));
	return [
		{
			id: "sample-sla",
			when: formatShortDate(first),
			title: "Vendor SLA renewal deadline",
		},
		{
			id: "sample-audit",
			when: formatShortDate(second),
			title: "Q4 audit kickoff",
		},
	];
}

const SAMPLE_SCHEDULE: DailyBriefScheduleItem[] = [
	{
		id: "sample-all-day",
		time: "All day",
		title: "SOC 2 evidence due",
		meta: "Audit Lab",
		allDay: true,
	},
	{
		id: "sample-10",
		time: "10:00 AM",
		title: "Contract review: Acme MSA",
		meta: "30m · Legal",
		allDay: false,
	},
	{
		id: "sample-1",
		time: "1:00 PM",
		title: "Audit committee sync",
		meta: "1h · Compliance",
		allDay: false,
	},
	{
		id: "sample-3",
		time: "3:00 PM",
		title: "1:1 with legal counsel",
		meta: "30m · Finance",
		allDay: false,
	},
	{
		id: "sample-430",
		time: "4:30 PM",
		title: "Procurement check-in",
		meta: "30m · Finance",
		allDay: false,
	},
];

const SAMPLE_ACTIVITY: DailyBrief["activity"] = [
	{
		id: "sample-a1",
		action: "approved",
		description: "the Acme MSA renewal",
		userName: "Jordan",
		entityType: "contract",
		department: "Finance",
		summary:
			"Jordan approved · Contract · Finance: the Acme MSA renewal",
		timestamp: new Date(Date.now() - 4 * 60_000).toISOString(),
	},
	{
		id: "sample-a2",
		action: "commented",
		description: "SOC 2 evidence gaps on the readiness packet",
		userName: "Sara",
		entityType: "audit",
		department: "Compliance",
		summary:
			"Sara commented on · Audit · Compliance: SOC 2 evidence gaps on the readiness packet",
		timestamp: new Date(Date.now() - 22 * 60_000).toISOString(),
	},
	{
		id: "sample-a3",
		action: "flagged",
		description: "a non-standard indemnity clause on the vendor agreement",
		userName: "Dev",
		entityType: "contract",
		department: "Legal",
		summary:
			"Dev flagged · Contract · Legal: a non-standard indemnity clause on the vendor agreement",
		timestamp: new Date(Date.now() - 60 * 60_000).toISOString(),
	},
	{
		id: "sample-a4",
		action: "updated",
		description: "renewal dates on the vendor SLA packet",
		userName: "Elena",
		entityType: "license",
		department: "Operations",
		summary:
			"Elena updated · License · Operations: renewal dates on the vendor SLA packet",
		timestamp: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
	},
];

function sampleDecision(
	id: string,
	title: string,
	assignee: string,
	deadlineLabel: string,
): DailyBriefPriority {
	return {
		id,
		n: 0,
		title,
		scope: "TODAY_HARD_DEADLINE",
		status: "OPEN",
		resolvedAt: null,
		financialImpact: null,
		entities: [],
		assignee,
		ownerUserId: null,
		deadlineLabel,
		relatedEvent: null,
		why: "",
		whatThisMeans: [],
		actions: [
			{ id: `${id}-approve`, label: "Approve", kind: "approve" },
			{ id: `${id}-decline`, label: "Decline", kind: "request_changes" },
		],
		source: { kind: "approval", refId: id },
	};
}

const SAMPLE_DECISIONS: DailyBriefPriority[] = [
	sampleDecision(
		"sample-d1",
		"Approve Acme MSA renewal",
		"Legal sign-off required · Finance",
		"Due today",
	),
	sampleDecision(
		"sample-d2",
		"Review SOC 2 access-review control gap",
		"3 inactive accounts flagged · IT",
		"Due tomorrow",
	),
	sampleDecision(
		"sample-d3",
		"Sign off on updated NDA template",
		"Standard redlines only · Legal",
		"Due Dec 15",
	),
	sampleDecision(
		"sample-d4",
		"Renew the vendor SLA",
		"Procurement · Finance",
		"Due in 5 days",
	),
];

/** Every org department, with live rates filled in where this brief has them. */
function trackedDepartments(
	rows: DailyBriefDepartmentCompliance[],
): DailyBriefDepartmentCompliance[] {
	const byName = new Map(rows.map((row) => [row.department, row]));
	const names: string[] = [...CONTRACT_DEPARTMENTS];
	for (const row of rows) {
		if (!names.includes(row.department)) names.push(row.department);
	}
	return names.map(
		(department) =>
			byName.get(department) ?? {
				department,
				rate: 0,
				compliant: 0,
				total: 0,
			},
	);
}

/**
 * Everything under the summary banner: stat row, the chart + decisions
 * column beside the schedule + activity column, and department compliance.
 */
export function DailyBriefOverview({
	brief,
	onAction,
}: {
	brief: DailyBrief;
	onAction: (
		itemId: string,
		kind: DailyBriefActionKind,
	) => Promise<{ ok: boolean; message?: string }>;
}) {
	const liveDecisions = brief.priorities.filter(
		(p) => p.status === "OPEN" && p.actions.some((a) => a.kind === "approve"),
	);
	const decisionsNeeded =
		liveDecisions.length > 0 ? liveDecisions : SAMPLE_DECISIONS;
	const schedule =
		brief.todaySchedule.length > 0 ? brief.todaySchedule : SAMPLE_SCHEDULE;
	const allDayEvents = schedule.filter((e) => e.allDay);
	const timedEvents = schedule.filter((e) => !e.allDay);
	const activity = brief.activity.length > 0 ? brief.activity : SAMPLE_ACTIVITY;
	const compliance = complianceChange(
		brief.history,
		brief.stats.complianceScore,
	);
	const weekAhead = sampleWeekAhead(new Date());

	return (
		<div className="space-y-4">
			<div className="grid grid-cols-4 gap-4">
				<StatTile
					icon={CalendarDays}
					iconTone="default"
					titleClassName="sidebar-gradient-text"
					valueClassName="text-slate-700"
					label="Pending approvals"
					value={brief.stats.pendingApprovals}
					caption="+3 vs last week"
				/>
				<StatTile
					icon={AlertTriangle}
					iconTone="warning"
					titleClassName="text-orange"
					valueClassName="text-orange"
					label="Contracts expiring"
					value={brief.stats.contractsExpiring}
					caption="Next 90 days"
				/>
				<StatTile
					icon={ShieldAlert}
					iconTone="danger"
					titleClassName="text-red"
					valueClassName="text-red"
					cardClassName="border-red/25"
					label="Open audit findings"
					value={brief.stats.openAuditFindings}
					caption="2 new this week"
				/>
				<StatTile
					icon={TrendingUp}
					iconTone={compliance.down ? "danger" : "success"}
					titleClassName="sidebar-gradient-text"
					valueClassName={compliance.down ? "text-red" : "text-green"}
					cardClassName={compliance.down ? "border-red/25" : "border-green/30"}
					label="Compliance score"
					value={`${brief.stats.complianceScore}%`}
					caption={compliance.caption}
					captionClassName={compliance.down ? "text-red" : undefined}
				/>
			</div>

			<div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start gap-4">
				<div className="min-w-0 space-y-4">
					<DailyBriefComplianceTrend history={brief.history} />

					<div className={cn(CARD_CLASS, "p-5")}>
						<div className="mb-3 flex items-center justify-between">
							<h3 className={CARD_TITLE_CLASS}>Decisions needed</h3>
							<Link
								href="/contracts/approvals"
								className="text-xs font-semibold text-[#078fab] hover:underline"
							>
								View all
							</Link>
						</div>
						<div
							data-testid="daily-brief-decisions-scroll"
							className={cn(HOVER_SCROLL, "max-h-[224px] space-y-2.5")}
						>
							{decisionsNeeded.map((item) => (
								<DecisionRow key={item.id} item={item} onAction={onAction} />
							))}
						</div>
					</div>
				</div>

				<div className="min-w-0 space-y-4">
					<div className={cn(CARD_CLASS, "p-5")}>
						<h3 className={cn(CARD_TITLE_CLASS, "mb-3")}>
							Today&apos;s schedule
						</h3>
						<div
							data-testid="daily-brief-schedule-scroll"
							className={cn(HOVER_SCROLL, "max-h-[268px] space-y-2")}
						>
							{allDayEvents.length > 0 ? (
								<div>
									<SectionLabel>All day</SectionLabel>
									<div className="space-y-2">
										{allDayEvents.map((event) => (
											<div
												key={event.id}
												data-schedule-item
												className="h-12 overflow-hidden rounded-r-md border-l-[3px] border-orange bg-orange/10 px-3 py-1.5"
											>
												<p className="truncate text-[13px] font-semibold text-slate-700">
													{event.title}
												</p>
												{event.meta ? (
													<p className="truncate text-[11px] text-slate-500">
														{event.meta}
													</p>
												) : null}
											</div>
										))}
									</div>
								</div>
							) : null}
							{timedEvents.length > 0 ? (
								<div>
									<SectionLabel>Timed events</SectionLabel>
									<div className="space-y-2">
										{timedEvents.map((event, index) => (
											<div
												key={event.id}
												data-schedule-item
												className={cn(
													"flex h-12 gap-3 overflow-hidden rounded-r-md border-l-[3px] bg-slate-50 px-3 py-1.5",
													TIMED_EVENT_BORDERS[
														index % TIMED_EVENT_BORDERS.length
													],
												)}
											>
												<span className="w-16 shrink-0 text-xs font-bold text-slate-700">
													{event.time}
												</span>
												<div className="min-w-0">
													<p className="truncate text-[13px] font-semibold text-slate-700">
														{event.title}
													</p>
													{event.meta ? (
														<p className="truncate text-[11px] text-slate-500">
															{event.meta}
														</p>
													) : null}
												</div>
											</div>
										))}
									</div>
								</div>
							) : null}
						</div>
						<div className="mt-4 border-t border-slate-100 pt-3">
							<SectionLabel>Week ahead</SectionLabel>
							<div className="space-y-2">
								{weekAhead.map((item, index) => (
									<div
										key={item.id}
										className={cn(
											"flex items-center justify-between gap-3 py-2 text-xs",
											index < weekAhead.length - 1 &&
												"border-b border-slate-100",
										)}
									>
										<span className="font-semibold text-slate-700">
											{item.title}
										</span>
										<span className="shrink-0 text-slate-500">{item.when}</span>
									</div>
								))}
							</div>
						</div>
					</div>

					<div className={cn(CARD_CLASS, "p-5")}>
						<h3 className={cn(CARD_TITLE_CLASS, "mb-3")}>Activity</h3>
						<ul
							data-testid="daily-brief-activity-scroll"
							className={cn(HOVER_SCROLL, "max-h-[136px] space-y-2")}
						>
							{activity.map((item, index) => (
								<li
									key={item.id}
									data-activity-item
									className="flex gap-2.5 overflow-hidden py-1 text-xs leading-snug"
								>
									<span
										className={cn(
											"mt-1.5 h-2 w-2 shrink-0 rounded-full",
											ACTIVITY_DOTS[index % ACTIVITY_DOTS.length],
										)}
									/>
									<div className="min-w-0">
										<p className="line-clamp-2 text-[13px] font-medium leading-snug text-slate-700">
											{dailyBriefActivitySummary(item)}
										</p>
										<p className="mt-0.5 text-[11px] text-slate-500">
											{formatRelativeTime(new Date(), item.timestamp)}
										</p>
									</div>
								</li>
							))}
						</ul>
					</div>
				</div>
			</div>

			<DepartmentComplianceCard
				departments={trackedDepartments(brief.departmentCompliance)}
			/>
		</div>
	);
}

/**
 * Header stays pinned while the list scrolls. Height fits exactly three
 * 2-column rows (6 departments); the scrollbar only shows on hover.
 */
function DepartmentComplianceCard({
	departments,
}: {
	departments: DailyBriefDepartmentCompliance[];
}) {
	return (
		<div className={CARD_CLASS} data-testid="daily-brief-departments">
			{/* Header (44px) + three rows of 52px = six departments, then the rest scrolls. */}
			<div className={cn(HOVER_SCROLL, "max-h-[200px]")}>
				<div className="sticky top-0 z-10 flex h-11 items-center justify-between bg-white px-5">
					<h3 className={CARD_TITLE_CLASS}>Department compliance</h3>
					<span className="text-[11px] text-slate-500">
						{departments.length} department
						{departments.length === 1 ? "" : "s"} tracked
					</span>
				</div>
				<div className="grid grid-cols-2">
					{departments.map((dept) => (
						<div
							key={dept.department}
							data-dept-row
							className="flex h-[52px] flex-col justify-center gap-1.5 px-5"
						>
							<div className="flex items-center justify-between text-xs">
								<span className="font-semibold text-slate-700">
									{dept.department}
								</span>
								<span className="text-slate-500">
									{dept.total === 0
										? "No contracts yet"
										: `${dept.rate}% · ${dept.compliant}/${dept.total} compliant`}
								</span>
							</div>
							<div
								className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
								role="progressbar"
								aria-valuenow={dept.rate}
								aria-valuemin={0}
								aria-valuemax={100}
								aria-label={`${dept.department}: ${dept.rate}% compliant`}
							>
								<div
									className={cn(
										"h-full rounded-full transition-[width] duration-300",
										departmentBarClass(dept.rate),
									)}
									style={{
										width: `${Math.min(100, Math.max(0, dept.rate))}%`,
									}}
								/>
							</div>
						</div>
					))}
				</div>
			</div>
		</div>
	);
}

function decisionTone(deadlineLabel: string): { bar: string; text: string } {
	if (deadlineLabel === "Due today") {
		return { bar: "border-l-orange", text: "text-orange" };
	}
	if (deadlineLabel === "Due tomorrow" || deadlineLabel.startsWith("Overdue")) {
		return { bar: "border-l-red", text: "text-red" };
	}
	return { bar: "border-l-navy-blue", text: "text-slate-700" };
}

function DecisionRow({
	item,
	onAction,
}: {
	item: DailyBrief["priorities"][number];
	onAction: (
		itemId: string,
		kind: DailyBriefActionKind,
	) => Promise<{ ok: boolean; message?: string }>;
}) {
	const approve = item.actions.find((a) => a.kind === "approve");
	const decline = item.actions.find((a) => a.kind === "request_changes");
	const tone = decisionTone(item.deadlineLabel);
	const sample = item.id.startsWith("sample-");
	const [note, setNote] = useState<string | null>(null);
	const [acting, setActing] = useState<DailyBriefActionKind | null>(null);

	const run = async (kind: DailyBriefActionKind) => {
		if (sample) {
			setNote("This sample item isn't a live approval.");
			return;
		}
		setActing(kind);
		try {
			const result = await onAction(item.id, kind);
			if (!result.ok && result.message) setNote(result.message);
		} finally {
			setActing(null);
		}
	};

	return (
		<div
			data-decision-item
			className={cn(
				"flex h-[68px] items-center justify-between gap-3 overflow-hidden rounded-md border border-l-[3px] border-slate-100 bg-white px-4",
				tone.bar,
			)}
		>
			<div className="min-w-0">
				<p className="truncate text-[13px] font-semibold text-slate-700">
					{item.title}
				</p>
				<p className="truncate text-[11px] text-slate-500">
					{note ??
						`Owner: ${humanAssignee(item.assignee, item.ownerUserId)}${item.financialImpact ? ` · ${item.financialImpact}` : ""}`}
				</p>
			</div>
			<div className="flex shrink-0 items-center gap-2.5">
				<span className={cn("text-[11px] font-semibold", tone.text)}>
					{item.deadlineLabel}
				</span>
				{approve ? (
					<button
						type="button"
						className="btn-primary cursor-pointer px-3 text-xs"
						disabled={acting !== null}
						onClick={() => void run("approve")}
					>
						{acting === "approve" ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<Check className="h-4 w-4" />
						)}
						{acting === "approve" ? "Approving…" : "Approve"}
					</button>
				) : null}
				{decline ? (
					<button
						type="button"
						className="inline-flex cursor-pointer items-center rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-600 transition-colors duration-200 hover:border-blue-300 hover:bg-blue-50"
						disabled={acting !== null}
						onClick={() => void run("request_changes")}
					>
						{acting === "request_changes" ? (
							<Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
						) : null}
						{acting === "request_changes" ? "Declining…" : "Decline"}
					</button>
				) : null}
			</div>
		</div>
	);
}
