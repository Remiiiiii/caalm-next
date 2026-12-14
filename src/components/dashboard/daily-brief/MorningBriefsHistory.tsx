"use client";

import type { DailyBriefHistoryEntry } from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";

function formatHistoryLabel(dateKey: string, isToday: boolean): string {
	const [year, month, day] = dateKey.split("-").map(Number);
	const date = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
	const label = date.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
	});
	return isToday ? `${label} (today)` : label;
}

/**
 * Left column of the expanded "Today's priorities" accordion: the last two
 * weeks of generated briefs, newest first. Only today's entry links to full
 * priority detail (that's all the history log keeps — see cache.ts) — past
 * entries show their one-line summary only, not fabricated detail.
 */
export function MorningBriefsHistory({
	history,
}: {
	history: DailyBriefHistoryEntry[];
}) {
	if (history.length === 0) {
		return (
			<p className="text-xs text-slate-500">
				No prior briefs yet — this is the first one recorded.
			</p>
		);
	}

	return (
		<div className="space-y-1.5">
			<h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
				Morning briefs
			</h3>
			{history.map((entry, index) => {
				const isToday = index === 0;
				return (
					<div
						key={entry.date}
						className={cn(
							"rounded-lg border px-3 py-2",
							isToday
								? "border-[#0f5384]/30 bg-[#0f5384]/5"
								: "border-transparent bg-slate-50",
						)}
					>
						<p
							className={cn(
								"text-xs font-semibold",
								isToday ? "text-[#0f5384]" : "text-slate-600",
							)}
						>
							{formatHistoryLabel(entry.date, isToday)}
						</p>
						<p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
							{entry.summary}
						</p>
					</div>
				);
			})}
		</div>
	);
}
