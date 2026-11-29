"use client";

import {
	MessageSquareWarning,
	ShieldAlert,
	Smile,
	ThumbsDown,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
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
	CAALM_CHART_COLORS,
	CaalmAnalyticsChartShell,
	darkChartTooltipStyle,
} from "@/components/charts/CaalmAnalyticsChartShell";
import { ITGlassPanel, ITPageShell } from "@/components/it/ITPageShell";
import { Button } from "@/components/ui/button";
import { MetricStatCard } from "@/components/ui/metric-stat-card";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import type { FeedbackRating } from "@/lib/assistant/feedback-stats";
import { cn } from "@/lib/utils";

type RangeDays = 7 | 30 | 90;
type TableFilter = "all" | "down" | "comment";

interface SummaryResponse {
	success: boolean;
	summary: {
		answersRated: number;
		answersRatedChange: { kind: string; value: number | null };
		helpfulRate: number | null;
		helpfulRateChange: { kind: string; value: number | null };
		thumbsDown: number;
		topDownReason: { label: string; count: number } | null;
		commentsCount: number;
		commentsSharePct: number;
		reasonShares: Array<{
			value: string;
			label: string;
			count: number;
			share: number;
		}>;
	};
	weeklyHelpfulRate: Array<{ weekStart: string; helpfulRate: number | null }>;
}

interface ListResponse {
	success: boolean;
	rows: FeedbackRating[];
	total: number;
	page: number;
	limit: number;
}

function formatChange(
	change: { kind: string; value: number | null },
	unit: string,
) {
	if (change.kind === "new" || change.value === null) return "New";
	const sign = change.value >= 0 ? "+" : "";
	return `${sign}${change.value.toFixed(1)}${unit} vs previous period`;
}

export default function AssistantFeedbackPage() {
	const [range, setRange] = useState<RangeDays>(30);
	const [filter, setFilter] = useState<TableFilter>("all");
	const [page, setPage] = useState(1);
	const [summary, setSummary] = useState<SummaryResponse | null>(null);
	const [list, setList] = useState<ListResponse | null>(null);
	const [forbidden, setForbidden] = useState(false);
	const [loading, setLoading] = useState(true);
	const [openRow, setOpenRow] = useState<FeedbackRating | null>(null);
	const chartId = useId();

	const loadSummary = useCallback(async () => {
		const res = await fetch(
			`/api/it/assistant-feedback/summary?range=${range}`,
		);
		if (res.status === 403) {
			setForbidden(true);
			return;
		}
		const data = (await res.json()) as SummaryResponse;
		setSummary(data);
	}, [range]);

	const loadList = useCallback(async () => {
		const res = await fetch(
			`/api/it/assistant-feedback?range=${range}&filter=${filter}&page=${page}`,
		);
		if (res.status === 403) {
			setForbidden(true);
			return;
		}
		const data = (await res.json()) as ListResponse;
		setList(data);
	}, [range, filter, page]);

	useEffect(() => {
		setLoading(true);
		Promise.all([loadSummary(), loadList()]).finally(() => setLoading(false));
	}, [loadSummary, loadList]);

	useEffect(() => {
		setPage(1);
	}, [range, filter]);

	const chartData = useMemo(
		() =>
			(summary?.weeklyHelpfulRate ?? []).map((p) => ({
				label: p.weekStart,
				helpfulRate: p.helpfulRate,
			})),
		[summary],
	);

	if (forbidden) {
		return (
			<ITPageShell title="Ask CAALM Feedback">
				<ITGlassPanel>
					<div className="flex items-center gap-3 text-slate-700">
						<ShieldAlert className="h-5 w-5 text-red" />
						<p className="text-sm">
							You don't have access to this page. Ask an admin for the audit
							viewer permission if you need it.
						</p>
					</div>
				</ITGlassPanel>
			</ITPageShell>
		);
	}

	const s = summary?.summary;

	return (
		<ITPageShell
			title="Ask CAALM Feedback"
			subtitle="Thumbs up and down from people using Ask CAALM, with the reasons they picked and what they wrote."
			headerControls={
				<div className="flex items-center gap-3">
					<SegmentedToggle<string>
						value={String(range)}
						onChange={(v) => setRange(Number(v) as RangeDays)}
						ariaLabel="Date range"
						tabs={[
							{ value: "7", label: "7 days" },
							{ value: "30", label: "30 days" },
							{ value: "90", label: "90 days" },
						]}
					/>
					<Button asChild variant="outline" className="cursor-pointer">
						<a
							href={`/api/it/assistant-feedback/export?range=${range}&filter=${filter}`}
						>
							Export CSV
						</a>
					</Button>
				</div>
			}
		>
			<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
				<MetricStatCard
					title="Answers rated"
					value={s ? s.answersRated : "—"}
					description={s ? formatChange(s.answersRatedChange, "%") : undefined}
					icon={Smile}
				/>
				<MetricStatCard
					title="Helpful rate"
					value={
						s && s.helpfulRate !== null ? `${s.helpfulRate.toFixed(1)}%` : "—"
					}
					description={
						s ? formatChange(s.helpfulRateChange, " pts") : undefined
					}
					icon={Smile}
				/>
				<MetricStatCard
					title="Thumbs down"
					value={s ? s.thumbsDown : "—"}
					description={
						s?.topDownReason
							? `Top reason: ${s.topDownReason.label} (${s.topDownReason.count})`
							: "No thumbs-down yet"
					}
					icon={ThumbsDown}
				/>
				<MetricStatCard
					title="Left a comment"
					value={s ? s.commentsCount : "—"}
					description={
						s ? `${s.commentsSharePct.toFixed(0)}% of all ratings` : undefined
					}
					icon={MessageSquareWarning}
				/>
			</div>

			<div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
				<CaalmAnalyticsChartShell
					className="lg:col-span-2"
					title="Helpful rate by week"
					subtitle="Share of ratings that were thumbs up, last 12 weeks"
				>
					<ResponsiveContainer width="100%" height={260}>
						<LineChart data={chartData}>
							<CartesianGrid
								strokeDasharray="3 3"
								stroke="rgba(148,163,184,0.2)"
							/>
							<XAxis dataKey="label" tick={{ fontSize: 11 }} />
							<YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
							<Tooltip contentStyle={darkChartTooltipStyle} />
							<Line
								type="monotone"
								dataKey="helpfulRate"
								stroke={CAALM_CHART_COLORS.primary}
								strokeWidth={2}
								dot={false}
								connectNulls={false}
							/>
						</LineChart>
					</ResponsiveContainer>
				</CaalmAnalyticsChartShell>

				<ITGlassPanel>
					<h3 className="text-sm font-medium sidebar-gradient-text mb-1">
						Why answers missed
					</h3>
					<p className="text-xs text-slate-500 mb-4">
						Reasons on {s?.thumbsDown ?? 0} thumbs down. People can pick more
						than one.
					</p>
					<div className="space-y-3">
						{(s?.reasonShares ?? []).map((reason) => (
							<div key={reason.value}>
								<div className="flex justify-between text-sm text-slate-700 mb-1">
									<span>{reason.label}</span>
									<span>
										{reason.count} · {(reason.share * 100).toFixed(0)}%
									</span>
								</div>
								<div className="h-2 rounded-full bg-slate-200 overflow-hidden">
									<div
										className="h-full rounded-full bg-[#0f5384]"
										style={{ width: `${Math.min(100, reason.share * 100)}%` }}
									/>
								</div>
							</div>
						))}
						{s && s.reasonShares.length === 0 ? (
							<p className="text-sm text-slate-500">
								No ratings in this period.
							</p>
						) : null}
					</div>
				</ITGlassPanel>
			</div>

			<ITGlassPanel>
				<div className="flex items-center justify-between mb-4 flex-wrap gap-3">
					<h3 className="text-sm font-medium sidebar-gradient-text">
						Recent feedback
					</h3>
					<SegmentedToggle<TableFilter>
						value={filter}
						onChange={setFilter}
						ariaLabel="Table filter"
						tabs={[
							{ value: "all", label: "All" },
							{ value: "down", label: "Not helpful" },
							{ value: "comment", label: "With comment" },
						]}
					/>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full text-sm">
						<thead>
							<tr className="text-left text-slate-500 border-b border-slate-200">
								<th className="py-2 pr-4 font-medium">When</th>
								<th className="py-2 pr-4 font-medium">Person</th>
								<th className="py-2 pr-4 font-medium">Rating</th>
								<th className="py-2 pr-4 font-medium">Reasons</th>
								<th className="py-2 pr-4 font-medium">Comment</th>
								<th className="py-2 pr-4 font-medium" />
							</tr>
						</thead>
						<tbody>
							{(list?.rows ?? []).map((row) => (
								<tr
									key={`${row.userId}-${row.messageId ?? row.createdAt}`}
									className="border-b border-slate-100"
								>
									<td className="py-2 pr-4 text-slate-600">
										{new Date(row.createdAt).toLocaleString()}
									</td>
									<td className="py-2 pr-4 text-slate-800">{row.userName}</td>
									<td className="py-2 pr-4">
										<span
											className={cn(
												"inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
												row.rating === "up"
													? "bg-green/10 text-green"
													: "bg-red/10 text-red",
											)}
										>
											{row.rating === "up" ? "Helpful" : "Not helpful"}
										</span>
									</td>
									<td className="py-2 pr-4 text-slate-600">
										{row.reasons.join(", ") || "—"}
									</td>
									<td className="py-2 pr-4 text-slate-600 max-w-xs truncate">
										{row.comment || (
											<span className="text-slate-400">No comment</span>
										)}
									</td>
									<td className="py-2 pr-4">
										<button
											type="button"
											className="text-[#0f5384] hover:underline cursor-pointer"
											disabled={!row.conversationId}
											onClick={() => setOpenRow(row)}
										>
											Open conversation
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="flex items-center justify-between mt-4 text-sm text-slate-500">
					<span>
						Showing {list ? Math.min(list.rows.length, list.total) : 0} of{" "}
						{list?.total ?? 0}
					</span>
					<div className="flex gap-2">
						<Button
							variant="outline"
							className="cursor-pointer"
							disabled={page <= 1}
							onClick={() => setPage((p) => Math.max(1, p - 1))}
						>
							Previous
						</Button>
						<Button
							variant="outline"
							className="cursor-pointer"
							disabled={!list || page * (list.limit || 25) >= list.total}
							onClick={() => setPage((p) => p + 1)}
						>
							Next
						</Button>
					</div>
				</div>
				{!loading && (list?.rows.length ?? 0) === 0 ? (
					<p className="text-sm text-slate-500 mt-4">
						No feedback matches this filter.
					</p>
				) : null}
			</ITGlassPanel>

			<ConversationReviewSheet
				row={openRow}
				onClose={() => setOpenRow(null)}
				chartIdForKey={chartId}
			/>
		</ITPageShell>
	);
}

function ConversationReviewSheet({
	row,
	onClose,
	chartIdForKey,
}: {
	row: FeedbackRating | null;
	onClose: () => void;
	chartIdForKey: string;
}) {
	const [data, setData] = useState<{
		conversation: { title: string } | null;
		question: { content: string } | null;
		answer: { content: string } | null;
		answerFound: boolean;
		error?: string;
	} | null>(null);

	useEffect(() => {
		if (!row?.conversationId) {
			setData(null);
			return;
		}
		let cancelled = false;
		fetch(
			`/api/it/assistant-feedback/conversations/${row.conversationId}?messageId=${row.messageId ?? ""}`,
		)
			.then(async (res) => {
				const json = await res.json();
				if (cancelled) return;
				if (!res.ok) {
					setData({
						conversation: null,
						question: null,
						answer: null,
						answerFound: false,
						error: json.message || "This conversation was deleted.",
					});
					return;
				}
				setData(json);
			})
			.catch(() => {
				if (!cancelled) {
					setData({
						conversation: null,
						question: null,
						answer: null,
						answerFound: false,
						error: "Couldn't load this conversation.",
					});
				}
			});
		return () => {
			cancelled = true;
		};
	}, [row]);

	return (
		<Sheet open={row !== null} onOpenChange={(open) => !open && onClose()}>
			<SheetContent key={chartIdForKey} className="sm:max-w-lg">
				<SheetHeader>
					<SheetTitle>{data?.conversation?.title || "Conversation"}</SheetTitle>
				</SheetHeader>
				<div className="mt-4 space-y-4 text-sm">
					{data?.error ? (
						<p className="text-slate-500">{data.error}</p>
					) : data && !data.answerFound ? (
						<p className="text-slate-500">
							We couldn't find the exact answer that was rated.
						</p>
					) : (
						<>
							{data?.question ? (
								<div>
									<p className="text-xs uppercase text-slate-400 mb-1">
										Question
									</p>
									<p className="text-slate-700 whitespace-pre-wrap">
										{data.question.content}
									</p>
								</div>
							) : null}
							{data?.answer ? (
								<div className="rounded-lg border border-[#0f5384]/30 bg-[#0f5384]/5 p-3">
									<p className="text-xs uppercase text-slate-400 mb-1">
										Rated answer
									</p>
									<p className="text-slate-700 whitespace-pre-wrap">
										{data.answer.content}
									</p>
								</div>
							) : null}
						</>
					)}
				</div>
			</SheetContent>
		</Sheet>
	);
}
