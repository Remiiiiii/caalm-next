"use client";

import { ChevronDown, Sparkles } from "lucide-react";
import { useState } from "react";
import { useDailyBrief } from "@/hooks/useDailyBrief";
import { cn } from "@/lib/utils";
import { DailyBriefDropdown } from "./DailyBriefDropdown";

export function DailyBriefBanner({ division }: { division?: string }) {
	const [expanded, setExpanded] = useState(false);
	const {
		data: brief,
		isLoading,
		error,
		resolveItem,
	} = useDailyBrief(division);

	if (isLoading || error || !brief) return null;

	return (
		<div className="relative z-40 mb-6">
			<div
				className="rounded-t-2xl px-6 pb-3.5 pt-5 text-white"
				style={{
					backgroundImage:
						"linear-gradient(120deg, #0e638f 0%, #078fab 55%, #00c1cb 100%)",
					borderRadius: expanded ? "1rem 1rem 0 0" : "1rem",
				}}
			>
				<div className="flex flex-wrap items-center justify-between gap-4">
					<div className="min-w-0 flex-1 basis-[560px]">
						<div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-white/85">
							<Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
							<span>Daily briefing by Ask CAALM</span>
						</div>
						<p className="text-base font-medium leading-snug">
							{brief.summary}
						</p>
					</div>
					<div className="max-w-[170px] flex-shrink-0 text-center">
						<div className="text-[34px] font-bold leading-none">
							{brief.scoreBreakdown.score}%
						</div>
						<div className="text-[11px] text-white/85">Compliance score</div>
						<div className="mt-1 text-[10px] leading-tight text-white/75">
							{brief.scoreBreakdown.summary}
						</div>
					</div>
				</div>

				<button
					type="button"
					onClick={() => setExpanded((v) => !v)}
					aria-expanded={expanded}
					className="mt-4 flex w-full cursor-pointer items-center justify-center gap-1.5 border-t border-white/25 pt-3 text-xs font-semibold text-white hover:bg-white/5"
				>
					<span>Today&apos;s priorities</span>
					<ChevronDown
						className={cn(
							"h-3.5 w-3.5 transition-transform duration-200",
							expanded && "rotate-180",
						)}
					/>
				</button>
			</div>

			{expanded ? (
				<DailyBriefDropdown
					brief={brief}
					onResolve={resolveItem}
					onClose={() => setExpanded(false)}
				/>
			) : null}

			{expanded ? (
				// Scrim: plain dim overlay, no backdrop-filter — a large blurred
				// surface renders as a mirrored/tiled mess in some Chromium
				// builds, so this dims without blurring.
				<button
					type="button"
					aria-label="Close today's priorities"
					onClick={() => setExpanded(false)}
					className="fixed inset-0 z-20 cursor-default bg-slate-300/40"
				/>
			) : null}
		</div>
	);
}
