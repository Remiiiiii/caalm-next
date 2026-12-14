"use client";

import {
	Activity,
	AlertTriangle,
	CalendarClock,
	CalendarDays,
	CheckCircle,
	ShieldAlert,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/dashboard/daily-brief/build-priorities";
import type {
	DailyBrief,
	DailyBriefActionKind,
} from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";
import { DailyBriefComplianceTrend } from "./DailyBriefComplianceTrend";

function StatTile({
	icon: Icon,
	iconClass,
	label,
	value,
	caption,
}: {
	icon: typeof AlertTriangle;
	iconClass: string;
	label: string;
	value: number | string;
	caption?: string;
}) {
	return (
		<div className="rounded-xl border border-slate-200 bg-white p-3.5">
			<div className="mb-2 flex items-center gap-2">
				<span
					className={cn(
						"flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
						iconClass,
					)}
				>
					<Icon className="h-3.5 w-3.5" />
				</span>
				<span className="text-xs font-semibold text-slate-600">{label}</span>
			</div>
			<div className="text-2xl font-bold text-slate-800">{value}</div>
			{caption ? (
				<p className="mt-0.5 text-[11px] text-slate-500">{caption}</p>
			) : null}
		</div>
	);
}

/**
 * The "dashboard design" above the Today's priorities accordion: a stat
 * row, today's schedule, a condensed decisions-needed list (derived from
 * the same priorities the accordion shows in full), department compliance,
 * and recent activity — the parts of the approved mockup that always show,
 * not behind the dropdown.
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
	const decisionsNeeded = brief.priorities.filter(
		(p) => p.status === "OPEN" && p.actions.some((a) => a.kind === "approve"),
	);

	return (
		<div className="space-y-5">
			<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<StatTile
					icon={CalendarClock}
					iconClass="bg-[#0f5384]/10 text-[#0f5384]"
					label="Pending approvals"
					value={brief.stats.pendingApprovals}
				/>
				<StatTile
					icon={AlertTriangle}
					iconClass="bg-orange/10 text-orange"
					label="Contracts expiring"
					value={brief.stats.contractsExpiring}
					caption="Next 90 days"
				/>
				<StatTile
					icon={ShieldAlert}
					iconClass="bg-red/10 text-red"
					label="Open audit findings"
					value={brief.stats.openAuditFindings}
				/>
				<StatTile
					icon={CheckCircle}
					iconClass="bg-green/10 text-[#0f9d74]"
					label="Compliance score"
					value={`${brief.stats.complianceScore}%`}
				/>
			</div>

			<DailyBriefComplianceTrend history={brief.history} />

			{decisionsNeeded.length > 0 ? (
				<div className="rounded-xl border border-slate-200 bg-white p-4">
					<h3 className="mb-3 text-sm font-bold text-slate-700">
						Decisions needed
					</h3>
					<div className="space-y-2.5">
						{decisionsNeeded.map((item) => (
							<DecisionRow key={item.id} item={item} onAction={onAction} />
						))}
					</div>
				</div>
			) : null}

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="rounded-xl border border-slate-200 bg-white p-4">
					<h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-700">
						<CalendarDays className="h-4 w-4" />
						Today&apos;s schedule
					</h3>
					{brief.todaySchedule.length === 0 ? (
						<p className="text-xs text-slate-500">
							Nothing on the calendar today.
						</p>
					) : (
						<ul className="space-y-2">
							{brief.todaySchedule.map((event) => (
								<li key={event.id} className="flex items-start gap-2.5 text-xs">
									<span className="w-16 shrink-0 font-semibold text-slate-500">
										{event.time}
									</span>
									<div className="min-w-0">
										<p className="truncate font-medium text-slate-700">
											{event.title}
										</p>
										{event.meta ? (
											<p className="text-[11px] text-slate-500">{event.meta}</p>
										) : null}
									</div>
								</li>
							))}
						</ul>
					)}
				</div>

				<div className="rounded-xl border border-slate-200 bg-white p-4">
					<h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-700">
						<Activity className="h-4 w-4" />
						Activity
					</h3>
					{brief.activity.length === 0 ? (
						<p className="text-xs text-slate-500">No recent activity.</p>
					) : (
						<ul className="space-y-2">
							{brief.activity.slice(0, 5).map((item) => (
								<li key={item.id} className="text-xs leading-snug">
									<span className="font-semibold text-slate-700">
										{item.userName || "Someone"}
									</span>{" "}
									<span className="text-slate-600">{item.description}</span>
									<p className="text-[11px] text-slate-400">
										{formatRelativeTime(new Date(), item.timestamp)}
									</p>
								</li>
							))}
						</ul>
					)}
				</div>
			</div>

			{brief.departmentCompliance.length > 0 ? (
				<div className="rounded-xl border border-slate-200 bg-white p-4">
					<div className="mb-3 flex items-center justify-between">
						<h3 className="text-sm font-bold text-slate-700">
							Department compliance
						</h3>
						<span className="text-[11px] text-slate-400">
							{brief.departmentCompliance.length} department
							{brief.departmentCompliance.length === 1 ? "" : "s"} tracked
						</span>
					</div>
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						{brief.departmentCompliance.map((dept) => (
							<div key={dept.department}>
								<div className="mb-1 flex items-center justify-between text-xs">
									<span className="font-semibold text-slate-700">
										{dept.department}
									</span>
									<span className="text-slate-500">
										{dept.rate}% · {dept.compliant}/{dept.total} compliant
									</span>
								</div>
								<div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
									<div
										className={cn(
											"h-full rounded-full",
											dept.rate >= 90
												? "bg-[#0f9d74]"
												: dept.rate >= 75
													? "bg-[#0f5384]"
													: "bg-orange",
										)}
										style={{ width: `${Math.min(100, dept.rate)}%` }}
									/>
								</div>
							</div>
						))}
					</div>
				</div>
			) : null}
		</div>
	);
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

	return (
		<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
			<div className="min-w-0">
				<p className="truncate text-[13px] font-semibold text-slate-700">
					{item.title}
				</p>
				<p className="text-[11px] text-slate-500">{item.deadlineLabel}</p>
			</div>
			<div className="flex shrink-0 items-center gap-2">
				{approve ? (
					<button
						type="button"
						className="btn-primary cursor-pointer px-3 text-xs"
						onClick={() => onAction(item.id, "approve")}
					>
						Approve
					</button>
				) : null}
				{decline ? (
					<button
						type="button"
						className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
						onClick={() => onAction(item.id, "request_changes")}
					>
						Decline
					</button>
				) : null}
			</div>
		</div>
	);
}
