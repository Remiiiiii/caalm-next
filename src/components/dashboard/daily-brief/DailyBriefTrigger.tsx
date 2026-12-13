"use client";

import { Rss } from "lucide-react";
import { useState } from "react";
import { DailyBriefDialog } from "./DailyBriefDialog";

/** Left-aligned trigger placed above the risk-impact hero card on the admin/manager dashboards. */
export function DailyBriefTrigger({ division }: { division?: string }) {
	const [open, setOpen] = useState(false);

	return (
		<div className="mb-6">
			<button
				type="button"
				onClick={() => setOpen(true)}
				className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#0f5384]/20 bg-white px-3 py-1 text-xs font-semibold text-[#0f5384] shadow-sm transition-colors hover:bg-[#F1F9FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f5384]/40"
			>
				<Rss className="h-3.5 w-3.5" />
				Daily Briefing
			</button>
			<DailyBriefDialog
				open={open}
				onOpenChange={setOpen}
				division={division}
			/>
		</div>
	);
}
