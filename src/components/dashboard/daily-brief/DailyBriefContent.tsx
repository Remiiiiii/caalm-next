"use client";

import {
	AlertTriangle,
	ChevronDown,
	Lightbulb,
	PenLine,
	RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useOrganization } from "@/contexts/OrganizationContext";
import { formatRelativeTime } from "@/lib/dashboard/daily-brief/build-priorities";
import type {
	DailyBrief,
	DailyBriefActionKind,
} from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";
import { DailyBriefOverview } from "./DailyBriefOverview";
import { DailyBriefPrioritiesPanel } from "./DailyBriefPrioritiesPanel";
import { DraftSummaryEmailDialog } from "./DraftSummaryEmailDialog";
import { MorningBriefsHistory } from "./MorningBriefsHistory";

const BANNER_PILL_CLASS =
	"inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white transition-colors duration-200 hover:bg-white/20";

const HOVER_SCROLL =
	"overflow-y-auto overscroll-contain [scrollbar-width:none] hover:[scrollbar-width:thin] [&::-webkit-scrollbar]:w-0 hover:[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300";

/** Bolds any priority title the summary mentions, like the mockup's highlighted names. */
function highlightTitles(summary: string, titles: string[]): ReactNode[] {
	const unique = [...new Set(titles.filter(Boolean))].sort(
		(a, b) => b.length - a.length,
	);
	if (unique.length === 0) return [summary];
	const pattern = new RegExp(
		`(${unique.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
		"g",
	);
	let offset = 0;
	return summary.split(pattern).map((part) => {
		const key = offset;
		offset += part.length;
		return unique.includes(part) ? (
			<strong key={key} className="font-extrabold">
				{part}
			</strong>
		) : (
			<span key={key}>{part}</span>
		);
	});
}

export function DailyBriefContent({
	brief,
	greeting,
	dateLine,
	onAction,
	refresh,
}: {
	brief: DailyBrief;
	greeting: string;
	dateLine: string;
	/** Kept for call-site compat; draft dialog uses AuthContext for the sender. */
	userEmail?: string | null;
	onAction: (
		itemId: string,
		kind: DailyBriefActionKind,
	) => Promise<{ ok: boolean; message?: string }>;
	refresh: () => void;
}) {
	const [showPriorities, setShowPriorities] = useState(false);
	const [showDraftEmail, setShowDraftEmail] = useState(false);
	const { orgId } = useOrganization();
	const effectiveOrgId = orgId || "default_organization";

	return (
		<div data-testid="daily-brief-dropdown" className="space-y-4 pb-6">
			<div className="border-b border-slate-100 pb-4">
				<h2 className="text-[22px] font-bold leading-tight tracking-tight text-slate-700">
					{greeting}
				</h2>
				<p className="mt-1 text-sm text-slate-500">{dateLine}</p>
			</div>

			<div className="relative z-20">
				<div
					className={cn(
						"relative overflow-hidden rounded-lg bg-gradient-to-r from-[#0f5384] via-[#078fab] to-[#00c1cb] px-6 pt-5 text-white shadow-[0_8px_32px_0_rgba(31,38,135,0.15)]",
						showPriorities && "rounded-b-none",
					)}
				>
					<svg
						className="pointer-events-none absolute -left-12 -top-12 size-48 text-white/[0.07]"
						viewBox="0 0 100 100"
						aria-hidden="true"
					>
						<circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" />
						<circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" />
						<circle cx="50" cy="50" r="24" fill="none" stroke="currentColor" />
					</svg>
					<svg
						className="pointer-events-none absolute -right-[72px] top-1/2 size-72 -translate-y-1/2 text-white/[0.07]"
						viewBox="0 0 100 100"
						aria-hidden="true"
						data-testid="daily-brief-banner-rings-right"
					>
						<circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" />
						<circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" />
						<circle cx="50" cy="50" r="24" fill="none" stroke="currentColor" />
					</svg>

					<div className="relative flex items-start justify-between gap-8">
						<div className="min-w-0 flex-1">
							<p className="mb-2 flex items-center gap-1.5 text-[11px] text-white/80">
								<Lightbulb className="h-3.5 w-3.5" />
								<span className="font-semibold text-white">
									Daily briefing by Ask CAALM
								</span>
								<span>
									· Updated {formatRelativeTime(new Date(), brief.generatedAt)}
								</span>
							</p>
							<p className="text-[15px] font-semibold leading-snug">
								{highlightTitles(
									brief.summary,
									brief.priorities.map((p) => p.title),
								)}
							</p>
							<div className="mt-3 flex flex-wrap gap-2">
								<Link href="/contracts/approvals" className={BANNER_PILL_CLASS}>
									<RefreshCw className="h-3 w-3" />
									Reassign approvals
								</Link>
								<Link href="/contracts" className={BANNER_PILL_CLASS}>
									<AlertTriangle className="h-3 w-3" />
									Show at-risk contracts
								</Link>
								<button
									type="button"
									onClick={() => setShowDraftEmail(true)}
									className={BANNER_PILL_CLASS}
									data-testid="daily-brief-draft-email"
								>
									<PenLine className="h-3 w-3" />
									Draft summary email
								</button>
							</div>
						</div>
						<div className="shrink-0 text-center">
							<div className="text-[34px] font-bold leading-none tabular-nums">
								{brief.scoreBreakdown.score}%
							</div>
							<div className="mt-1 text-xs font-semibold">Compliance score</div>
							<p className="mt-0.5 max-w-[190px] text-[10.5px] leading-snug text-white/80">
								{brief.scoreBreakdown.summary}
							</p>
						</div>
					</div>

					<div className="relative mt-4 border-t border-white/20">
						<button
							type="button"
							onClick={() => setShowPriorities((v) => !v)}
							className="mx-auto flex cursor-pointer items-center gap-1 py-2.5 text-xs font-semibold text-white hover:text-white/80"
							aria-expanded={showPriorities}
						>
							Today&apos;s priorities
							<ChevronDown
								className={cn(
									"h-3.5 w-3.5 transition-transform duration-200",
									showPriorities && "rotate-180",
								)}
							/>
						</button>
					</div>
				</div>

				{showPriorities ? (
					<div
						data-testid="daily-brief-priorities-overlay"
						className="absolute inset-x-0 top-full z-30 grid h-[min(520px,60vh)] max-h-[min(520px,60vh)] grid-cols-[220px_1fr] grid-rows-1 overflow-hidden rounded-b-lg border border-t-0 border-white/40 bg-white/75 shadow-xl backdrop-blur-md"
					>
						<div className="flex min-h-0 flex-col border-r border-slate-200/70 p-4">
							<MorningBriefsHistory
								history={brief.history}
								briefDateKey={brief.workCalendar?.briefDateKey}
							/>
						</div>
						<div className="flex h-full min-h-0 flex-col overflow-hidden">
							<div className="shrink-0 border-b border-slate-100 bg-white/95 px-5 py-3 backdrop-blur-sm">
								<h3 className="text-[15px] font-bold text-slate-700">
									Today&apos;s priorities
								</h3>
							</div>
							<div
								className={cn(
									HOVER_SCROLL,
									"min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2",
								)}
							>
								{brief.workCalendar?.isNonWorkDay ? (
									<p className="mb-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-600">
										{brief.workCalendar.holidayName
											? `${brief.workCalendar.holidayName} (no office day). Priorities stay on the last business day until the next workday.`
											: "Non-work day. Priorities stay on the last business day until the next workday."}
									</p>
								) : null}
								<DailyBriefPrioritiesPanel
									priorities={brief.priorities}
									refresh={refresh}
									orgId={effectiveOrgId}
									division={brief.division}
								/>
							</div>
						</div>
					</div>
				) : null}
			</div>

			<DraftSummaryEmailDialog
				open={showDraftEmail}
				onOpenChange={setShowDraftEmail}
				brief={brief}
			/>

			<DailyBriefOverview brief={brief} onAction={onAction} />
		</div>
	);
}
