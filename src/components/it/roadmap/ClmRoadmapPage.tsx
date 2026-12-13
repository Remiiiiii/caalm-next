"use client";

import { ChevronDown } from "lucide-react";
import Image from "next/image";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { DocsMarkdown } from "@/components/docs/DocsMarkdown";
import { ITGlassPanel, ITPageShell } from "@/components/it/ITPageShell";
import { RoadmapBranchRow } from "@/components/it/roadmap/RoadmapBranchRow";
import { RoadmapProgressBar } from "@/components/it/roadmap/RoadmapProgressBar";
import { RoadmapTaskTree } from "@/components/it/roadmap/RoadmapTaskTree";
import { PageIndex } from "@/components/ui/page-index";
import { useRoadmapRealtime } from "@/hooks/useRoadmapRealtime";
import {
	displayPullRequestTitle,
	shouldStrikeRoadmapPullRequestTitle,
} from "@/lib/roadmap/github-pr-match";
import type { RoadmapOverview, RoadmapTaskTreeNode } from "@/lib/roadmap/types";
import { fetcher, roadmapOverviewFetcher } from "@/lib/swr-config";
import { cn } from "@/lib/utils";

type SectionTasksResponse = {
	sectionId: string;
	tasks: RoadmapTaskTreeNode[];
};

type SectionPullRequest = {
	number: number;
	title: string;
	state: string;
	htmlUrl: string;
	headRef: string;
	body: string;
	checksPassed?: boolean;
	tasksComplete?: boolean;
};

type SectionPullRequestsResponse = {
	sectionId: string;
	pullRequests: SectionPullRequest[];
};

function RoadmapPullRequestItem({
	pr,
	sectionComplete,
}: {
	pr: SectionPullRequest;
	sectionComplete?: boolean;
}) {
	const [expanded, setExpanded] = useState(false);
	const settled = shouldStrikeRoadmapPullRequestTitle({
		checksPassed: pr.checksPassed,
		sectionComplete,
		tasksComplete: pr.tasksComplete,
		state: pr.state as "open" | "closed" | "merged" | "unknown" | undefined,
	});

	return (
		<div className="space-y-1.5 py-3 first:pt-0 last:pb-0">
			<div className="flex items-start gap-2">
				<div className="flex-1 min-w-0 space-y-1">
					<button
						type="button"
						className="flex w-full items-center gap-2 cursor-pointer rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f5384]/40"
						aria-expanded={expanded}
						aria-label={`${expanded ? "Collapse" : "Expand"} pull request #${pr.number}`}
						onClick={() => setExpanded((open) => !open)}
					>
						<p className="min-w-0 flex-1 truncate text-xs">
							<span className="font-semibold text-slate-700">#{pr.number}</span>{" "}
							<span
								className={cn(
									settled
										? "line-through text-slate-500 font-normal"
										: "text-slate-700",
								)}
							>
								{displayPullRequestTitle(pr.title)}
							</span>
						</p>
						{pr.state && pr.state !== "unknown" ? (
							<span className="shrink-0 text-xs font-normal text-slate-500 capitalize">
								{pr.state}
								{pr.state === "merged" && pr.checksPassed !== true
									? " · waiting on CI"
									: ""}
							</span>
						) : pr.state === "unknown" ? (
							<span className="shrink-0 text-xs font-normal text-slate-500">
								Unavailable
							</span>
						) : null}
						<span
							className="shrink-0 rounded-md p-1 text-[#0f5384]"
							aria-hidden
						>
							<ChevronDown
								className={cn(
									"h-4 w-4 transition-transform duration-200",
									expanded && "rotate-180",
								)}
							/>
						</span>
					</button>
					{pr.headRef ? <RoadmapBranchRow branch={pr.headRef} /> : null}
				</div>
			</div>
			{expanded ? (
				<>
					{pr.htmlUrl ? (
						<a
							href={pr.htmlUrl}
							className="text-[11px] text-[#0f5384] underline"
							target="_blank"
							rel="noreferrer"
						>
							View on GitHub
						</a>
					) : null}
					{pr.body ? (
						<div className="text-xs text-slate-600 [&_.docs-prose]:max-w-none [&_h1]:mb-2 [&_h1]:mt-1 [&_h1]:text-sm [&_h2]:mb-1 [&_h2]:mt-3 [&_h2]:text-sm [&_h3]:mb-1 [&_h3]:mt-2 [&_h3]:text-xs [&_ol]:my-2 [&_ol]:text-xs [&_ol]:leading-5 [&_p]:my-2 [&_p]:text-xs [&_p]:leading-5 [&_pre]:my-2 [&_pre]:p-2 [&_pre]:text-[11px] [&_ul]:my-2 [&_ul]:text-xs [&_ul]:leading-5">
							<DocsMarkdown markdown={pr.body} />
						</div>
					) : pr.state === "unknown" ? (
						<p className="text-xs text-slate-600">
							Couldn&apos;t load this PR from GitHub right now (rate limit or
							auth). Open it on GitHub to read the description.
						</p>
					) : (
						<p className="text-xs text-slate-600">
							This PR has no description.
						</p>
					)}
				</>
			) : null}
		</div>
	);
}

const SECTIONS_PAGE_SIZE = 5;

function RoadmapUnavailableState({ detail }: { detail?: string }) {
	const title = detail ? "Couldn't load roadmap" : "Roadmap not found";
	return (
		<div className="flex flex-col items-center justify-center text-center py-12 px-4">
			<Image
				src="/assets/icons/no-data.svg"
				alt={title}
				width={250}
				height={250}
				className="mx-auto mb-4"
			/>
			<p className="body-1 text-slate-700">{title}</p>
			{detail ? (
				<p className="text-sm text-slate-500 mt-2 max-w-md">{detail}</p>
			) : null}
		</div>
	);
}

function RoadmapSectionCard({
	section,
	expanded,
	onToggle,
	detailExpanded,
	onToggleDetail,
}: {
	section: RoadmapOverview["sections"][number];
	expanded: boolean;
	onToggle: () => void;
	detailExpanded: boolean;
	onToggleDetail: () => void;
}) {
	const locked = section.status === "locked";
	const { data: sectionTasks, isLoading: tasksLoading } =
		useSWR<SectionTasksResponse>(
			expanded ? `/api/roadmap/sections/${section.id}/tasks` : null,
			fetcher,
			{
				refreshInterval: 120_000,
				revalidateOnFocus: true,
				keepPreviousData: true,
			},
		);
	const { data: prs, isLoading: prsLoading } =
		useSWR<SectionPullRequestsResponse>(
			expanded && detailExpanded
				? `/api/roadmap/sections/${section.id}/pull-requests`
				: null,
			fetcher,
		);

	return (
		<div
			className={cn(
				"w-full rounded-lg border p-3 transition-all duration-200",
				locked
					? "border-slate-200 bg-slate-100/80 text-slate-500"
					: "border-slate-200 bg-white",
				expanded ? "border-blue-300 ring-2 ring-[#0f5384]/20" : "",
			)}
		>
			<div
				className="flex items-start gap-2 cursor-pointer rounded-md focus-visible:ring-2 focus-visible:ring-[#0f5384]/40"
				role="button"
				tabIndex={0}
				aria-expanded={expanded}
				aria-label={`${expanded ? "Collapse" : "Expand"} ${section.title} tasks`}
				onClick={onToggle}
				onKeyDown={(e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						onToggle();
					}
				}}
			>
				<div className="flex-1 min-w-0">
					<div className="flex items-center justify-between gap-2 mb-2">
						<span className="text-sm font-semibold text-slate-700">
							{section.sectionNumber}. {section.title}
						</span>
						<span className="text-[10px] uppercase text-slate-500">
							{section.status.replace("_", " ")}
						</span>
					</div>
					<RoadmapProgressBar percent={section.progressPercent} size="sm" />
					{section.mergeBlockReason && section.status !== "complete" ? (
						<p className="text-xs text-slate-600 mt-1 text-center">
							{section.mergeBlockReason}
						</p>
					) : null}
					{section.prLinks && section.prLinks.length > 0 ? (
						<ul className="mt-2 space-y-1">
							{section.prLinks.map((pr) => {
								const title = displayPullRequestTitle(pr.title);
								return (
									<li
										key={pr.number}
										className="text-xs text-slate-600 line-clamp-2"
										title={title ? `#${pr.number} ${title}` : `#${pr.number}`}
									>
										#{pr.number}
										{title ? (
											<span
												className={cn(
													shouldStrikeRoadmapPullRequestTitle({
														checksPassed: pr.checksPassed,
														sectionComplete: section.status === "complete",
														tasksComplete: pr.tasksComplete,
														state: pr.state,
													}) && "line-through text-slate-500",
												)}
											>
												{" "}
												{title}
											</span>
										) : null}
										{pr.state && pr.state !== "unknown" ? (
											<span className="text-slate-500">
												{" "}
												· {pr.state}
												{pr.state === "merged" && pr.checksPassed !== true
													? " · waiting on CI"
													: ""}
											</span>
										) : pr.state === "unknown" ? (
											<span className="text-slate-500"> · unavailable</span>
										) : null}
									</li>
								);
							})}
						</ul>
					) : section.prTitle ? (
						<p className="text-xs text-slate-600 mt-2">{section.prTitle}</p>
					) : null}
				</div>
				<span
					className="mt-0.5 shrink-0 rounded-md p-1 text-[#0f5384] pointer-events-none"
					aria-hidden
				>
					<ChevronDown
						className={cn(
							"h-4 w-4 transition-transform duration-200",
							expanded && "rotate-180",
						)}
					/>
				</span>
			</div>

			{expanded ? (
				<div className="mt-3 pt-3 border-t border-slate-200 space-y-3">
					{tasksLoading ? (
						<p className="text-sm text-slate-600">Loading tasks…</p>
					) : (
						<RoadmapTaskTree tasks={sectionTasks?.tasks || []} />
					)}
					<div
						className="flex items-center justify-between gap-2 cursor-pointer rounded-md pt-2 border-t border-slate-200 focus-visible:ring-2 focus-visible:ring-[#0f5384]/40"
						role="button"
						tabIndex={0}
						aria-expanded={detailExpanded}
						aria-label={`${detailExpanded ? "Collapse" : "Expand"} pull request detail`}
						onClick={onToggleDetail}
						onKeyDown={(e) => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								onToggleDetail();
							}
						}}
					>
						<span className="text-xs font-medium text-slate-500">
							Pull request
						</span>
						<span
							className="shrink-0 rounded-md p-1 text-[#0f5384] pointer-events-none"
							aria-hidden
						>
							<ChevronDown
								className={cn(
									"h-4 w-4 transition-transform duration-200",
									detailExpanded && "rotate-180",
								)}
							/>
						</span>
					</div>
					{detailExpanded ? (
						prsLoading ? (
							<p className="text-xs text-slate-600">Loading pull request…</p>
						) : !prs?.pullRequests.length ? (
							<p className="text-xs text-slate-600">
								No catalog PRs linked to this section.
							</p>
						) : (
							<div className="divide-y divide-slate-200">
								{prs.pullRequests.map((pr) => (
									<RoadmapPullRequestItem
										key={pr.number}
										pr={pr}
										sectionComplete={section.status === "complete"}
									/>
								))}
							</div>
						)
					) : null}
				</div>
			) : null}
		</div>
	);
}

export function ClmRoadmapPage({
	title = "CLM Completion Roadmap",
	subtitle = "Interactive plan engine — A section completes only when every catalog PR merges to main with green tests.",
	progressLabel = "Overall CLM buildout",
	overviewPath = "/api/roadmap/overview",
}: {
	title?: string;
	subtitle?: string;
	progressLabel?: string;
	overviewPath?: string;
} = {}) {
	const { realtimeEnabled } = useRoadmapRealtime(overviewPath);
	const {
		data: overview,
		error: overviewError,
		isLoading: overviewLoading,
	} = useSWR<RoadmapOverview>(overviewPath, roadmapOverviewFetcher, {
		// Appwrite Realtime pushes updates; polling is a fallback only
		refreshInterval: realtimeEnabled ? 0 : 30_000,
		revalidateOnFocus: true,
		keepPreviousData: true,
	});

	const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
	const [detailOpenIds, setDetailOpenIds] = useState<Set<string>>(new Set());
	const [sectionPage, setSectionPage] = useState(1);

	const pagedSections = useMemo(() => {
		const sections = overview?.sections || [];
		const start = (sectionPage - 1) * SECTIONS_PAGE_SIZE;
		return sections.slice(start, start + SECTIONS_PAGE_SIZE);
	}, [overview?.sections, sectionPage]);

	const toggleSection = (sectionId: string) => {
		setExpandedIds((current) => {
			const next = new Set(current);
			if (next.has(sectionId)) next.delete(sectionId);
			else next.add(sectionId);
			return next;
		});
	};

	const toggleDetail = (sectionId: string) => {
		setDetailOpenIds((current) => {
			const next = new Set(current);
			if (next.has(sectionId)) next.delete(sectionId);
			else next.add(sectionId);
			return next;
		});
	};

	return (
		<ITPageShell title={title} subtitle={subtitle}>
			{overviewLoading && !overview ? (
				<p className="text-sm text-slate-600">Loading roadmap…</p>
			) : overview?.sections?.length ? (
				<div className="space-y-6">
					<ITGlassPanel>
						<RoadmapProgressBar
							percent={overview.overallProgressPercent}
							label={progressLabel}
							size="md"
						/>
						<p className="text-xs text-slate-500 mt-2">
							Progress = complete tasks ÷ total tasks (derived, not stored).
						</p>
					</ITGlassPanel>

					<div className="space-y-3">
						{pagedSections.map((section) => (
							<RoadmapSectionCard
								key={section.id}
								section={section}
								expanded={expandedIds.has(section.id)}
								onToggle={() => toggleSection(section.id)}
								detailExpanded={detailOpenIds.has(section.id)}
								onToggleDetail={() => toggleDetail(section.id)}
							/>
						))}
						<PageIndex
							page={sectionPage}
							totalItems={overview.sections.length}
							pageSize={SECTIONS_PAGE_SIZE}
							onPageChange={setSectionPage}
							hideWhenSinglePage
							showRange
							itemLabel="sections"
						/>
					</div>
				</div>
			) : (
				<RoadmapUnavailableState
					detail={
						overviewError instanceof Error ? overviewError.message : undefined
					}
				/>
			)}
		</ITPageShell>
	);
}
