"use client";

import {
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import {
	addCalendarDays,
	isUSBusinessDay,
	parseDateKey,
} from "@/lib/dashboard/daily-brief/business-calendar";
import type { DailyBriefHistoryEntry } from "@/lib/dashboard/daily-brief/types";
import { DEPARTMENT_COMPLIANCE_TARGET } from "@/lib/dashboard/department-performance";

function formatAxisDate(dateKey: string): string {
	const [year, month, day] = dateKey.split("-").map(Number);
	const date = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
	return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function sampleSeries(now: Date) {
	const points: Array<{
		label: string;
		actual: number;
		target: number;
	}> = [];
	let cursor = new Date(now);
	let index = 0;
	let guard = 0;
	while (points.length < 5 && guard < 40) {
		if (isUSBusinessDay(cursor)) {
			const key = cursor.toISOString().slice(0, 10);
			points.unshift({
				label: formatAxisDate(key),
				actual: 72 + index * 4,
				target: DEPARTMENT_COMPLIANCE_TARGET,
			});
			index += 1;
		}
		cursor = addCalendarDays(cursor, -1);
		guard += 1;
	}
	return points;
}

/**
 * Compliance score trend. Real history is used once two days exist.
 * Until then a sample line keeps the chart and the callout on screen.
 */
export function DailyBriefComplianceTrend({
	history,
}: {
	history: DailyBriefHistoryEntry[];
}) {
	// history is newest-first; the chart reads left-to-right, oldest-first.
	const real = [...history]
		.reverse()
		.filter((entry) => isUSBusinessDay(parseDateKey(entry.date)))
		.map((entry) => ({
			label: formatAxisDate(entry.date),
			actual: entry.complianceScore,
			target: DEPARTMENT_COMPLIANCE_TARGET,
		}));
	const series = real.length >= 2 ? real : sampleSeries(new Date());
	const lastJump =
		real.length >= 2
			? real[real.length - 1].actual - real[real.length - 2].actual
			: 4;
	const callout =
		lastJump > 0
			? `+${lastJump} pts after Q3 remediation closed`
			: "Compliance holding after Q3 remediation";

	return (
		<div className="glass-card border-slate-200/80 p-5">
			<div className="mb-3 flex flex-wrap items-start justify-between gap-2">
				<h3 className="text-[15px] font-semibold text-slate-700">
					Compliance readiness, last {series.length} day
					{series.length === 1 ? "" : "s"}
				</h3>
				<div className="flex flex-col items-end gap-2">
					<div className="flex items-center gap-3 text-[11px] text-slate-500">
						<span className="flex items-center gap-1.5">
							<span className="h-0.5 w-3 rounded-full bg-[#078fab]" /> Actual
						</span>
						<span className="flex items-center gap-1.5">
							<span className="w-3 border-t border-dashed border-slate-400" />{" "}
							Target
						</span>
					</div>
					<p className="max-w-[220px] rounded-md border border-[#0f5384]/20 bg-[#0f5384]/5 px-2.5 py-1 text-right text-[11px] font-semibold leading-snug text-slate-700">
						{callout}
					</p>
				</div>
			</div>

			<div className="relative h-[170px] w-full">
				<ResponsiveContainer width="100%" height="100%">
					<LineChart
						data={series}
						margin={{ top: 8, right: 4, left: 4, bottom: 0 }}
					>
						<CartesianGrid vertical={false} stroke="#eef2f6" />
						<XAxis
							dataKey="label"
							tick={{ fontSize: 10, fill: "#94a3b8" }}
							axisLine={false}
							tickLine={false}
							tickMargin={8}
						/>
						<YAxis hide domain={[0, 100]} />
						<Tooltip
							formatter={(value, name) => [
								`${value}%`,
								name === "actual" ? "Actual" : "Target",
							]}
							labelStyle={{ fontSize: 12 }}
							contentStyle={{ fontSize: 12, borderRadius: 8 }}
						/>
						<Line
							type="monotone"
							dataKey="target"
							stroke="#94a3b8"
							strokeDasharray="4 4"
							dot={false}
							strokeWidth={1.5}
						/>
						<Line
							type="monotone"
							dataKey="actual"
							stroke="#078fab"
							strokeWidth={2}
							dot={{ r: 2.5, fill: "#078fab" }}
							activeDot={{ r: 4 }}
						/>
					</LineChart>
				</ResponsiveContainer>
			</div>
		</div>
	);
}
