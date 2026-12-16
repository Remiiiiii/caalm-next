"use client";

import { useMemo, useState } from "react";
import {
	listRecentBusinessDayKeys,
	parseDateKey,
	US_BUSINESS_DAYS_PER_WEEK,
} from "@/lib/dashboard/daily-brief/business-calendar";
import type { DailyBriefHistoryEntry } from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";

const HOVER_SCROLL =
	"overflow-y-auto overscroll-contain [scrollbar-width:none] hover:[scrollbar-width:thin] [&::-webkit-scrollbar]:w-0 hover:[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300";

function formatHistoryLabel(dateKey: string, isToday: boolean): string {
	const date = parseDateKey(dateKey);
	const label = date.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
	return isToday ? `${label} (today)` : label;
}

function daysAgoKey(daysAgo: number): string {
	const date = new Date();
	date.setDate(date.getDate() - daysAgo);
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${date.getFullYear()}-${month}-${day}`;
}

/** Extra rows so "All briefs" has something to open before history builds up. */
const SAMPLE_BRIEFS: DailyBriefHistoryEntry[] = [
	{
		date: daysAgoKey(1),
		summary: "SOC 2 remediation on track, 2 approvals cleared overnight.",
		complianceScore: 88,
	},
	{
		date: daysAgoKey(2),
		summary: "Quiet day. No urgent approvals, audit prep continues.",
		complianceScore: 86,
	},
	{
		date: daysAgoKey(3),
		summary: "Two contracts moved to legal review before the SLA window.",
		complianceScore: 85,
	},
	{
		date: daysAgoKey(4),
		summary: "Compliance trend held steady; one license renewal queued.",
		complianceScore: 84,
	},
	{
		date: daysAgoKey(5),
		summary: "Leadership review completed; no critical escalations.",
		complianceScore: 83,
	},
	{
		date: daysAgoKey(8),
		summary: "Older sample row (hidden until All briefs).",
		complianceScore: 82,
	},
];

function withSamples(
	history: DailyBriefHistoryEntry[],
): DailyBriefHistoryEntry[] {
	const seen = new Set(history.map((entry) => entry.date));
	return [
		...history,
		...SAMPLE_BRIEFS.filter((entry) => !seen.has(entry.date)),
	];
}

/**
 * Left column of the expanded priorities overlay. Past business days only,
 * up to one US work week (5 days). List scrolls on hover independently.
 */
export function MorningBriefsHistory({
	history,
	briefDateKey,
}: {
	history: DailyBriefHistoryEntry[];
	briefDateKey?: string;
}) {
	const [showAll, setShowAll] = useState(false);
	const anchor = briefDateKey ?? daysAgoKey(0);
	const workWeekKeys = useMemo(
		() => new Set(listRecentBusinessDayKeys(anchor, US_BUSINESS_DAYS_PER_WEEK)),
		[anchor],
	);

	const entries = useMemo(() => {
		const merged = withSamples(history);
		const onWeek = merged.filter((entry) => workWeekKeys.has(entry.date));
		return showAll ? merged : onWeek;
	}, [history, showAll, workWeekKeys]);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="mb-3 flex shrink-0 items-center justify-between gap-2">
				<h3 className="text-[13px] font-bold text-slate-700">Morning briefs</h3>
				<button
					type="button"
					className="cursor-pointer text-[11px] font-semibold text-[#078fab] hover:underline"
					onClick={() => setShowAll(true)}
					data-testid="daily-brief-all-briefs"
				>
					All briefs
				</button>
			</div>
			<div className={cn(HOVER_SCROLL, "min-h-0 flex-1 pr-1")}>
				<div className="space-y-1">
					{entries.map((entry) => {
						const isToday = entry.date === anchor;
						return (
							<div
								key={entry.date}
								className={cn(
									"rounded-md border px-3 py-2",
									isToday
										? "border-[#078fab]/30 bg-[#078fab]/10"
										: "border-transparent",
								)}
							>
								<p className="text-xs font-semibold text-slate-700">
									{formatHistoryLabel(entry.date, isToday)}
								</p>
								<p className="mt-0.5 line-clamp-3 text-[11px] leading-snug text-slate-500">
									{entry.summary}
								</p>
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}