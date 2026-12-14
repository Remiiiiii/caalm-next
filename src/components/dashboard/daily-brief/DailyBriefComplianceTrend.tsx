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
import type { DailyBriefHistoryEntry } from "@/lib/dashboard/daily-brief/types";
import { DEPARTMENT_COMPLIANCE_TARGET } from "@/lib/dashboard/department-performance";

function formatAxisDate(dateKey: string): string {
	const [year, month, day] = dateKey.split("-").map(Number);
	const date = new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
	return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Compliance score trend from the same "Morning briefs" history log — real
 * accumulated data only, never backfilled. Starts as a single point the day
 * this shipped and grows a real trend from there.
 */
export function DailyBriefComplianceTrend({
	history,
}: {
	history: DailyBriefHistoryEntry[];
}) {
	// history is newest-first; the chart reads left-to-right, oldest-first.
	const series = [...history].reverse().map((entry) => ({
		label: formatAxisDate(entry.date),
		actual: entry.complianceScore,
		target: DEPARTMENT_COMPLIANCE_TARGET,
	}));

	return (
		<div className="rounded-xl border border-slate-200 bg-white p-4">
			<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
				<h3 className="text-sm font-bold text-slate-700">
					Compliance readiness — last {series.length} day
					{series.length === 1 ? "" : "s"}
				</h3>
				<div className="flex items-center gap-3 text-[11px] text-slate-500">
					<span className="flex items-center gap-1.5">
						<span className="h-0.5 w-3 rounded-full bg-[#078fab]" /> Actual
					</span>
					<span className="flex items-center gap-1.5">
						<span className="h-0.5 w-3 rounded-full border-t border-dashed border-slate-400" />{" "}
						Target
					</span>
				</div>
			</div>

			{series.length < 2 ? (
				<p className="py-6 text-center text-xs text-slate-500">
					Trend builds up day by day — check back tomorrow to see it grow.
				</p>
			) : (
				<div className="h-[160px] w-full">
					<ResponsiveContainer width="100%" height="100%">
						<LineChart
							data={series}
							margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
						>
							<CartesianGrid
								strokeDasharray="3 3"
								vertical={false}
								stroke="#e2e8f0"
							/>
							<XAxis
								dataKey="label"
								tick={{ fontSize: 10, fill: "#64748b" }}
								axisLine={false}
								tickLine={false}
							/>
							<YAxis
								domain={[0, 100]}
								tick={{ fontSize: 10, fill: "#64748b" }}
								axisLine={false}
								tickLine={false}
								width={28}
							/>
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
			)}
		</div>
	);
}
