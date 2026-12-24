"use client";

import { Rss } from "lucide-react";
import { useState } from "react";
import ShimmerBadge from "@/components/landing/ShimmerBadge";
import { DailyBriefDialog } from "./DailyBriefDialog";

/** Left-aligned trigger placed above the risk-impact hero card on the admin/manager dashboards. */
export function DailyBriefTrigger({ division }: { division?: string }) {
	const [open, setOpen] = useState(false);

	return (
		<div className="mb-6">
			<ShimmerBadge
				as="button"
				type="button"
				animateOn="hover"
				onClick={() => setOpen(true)}
				aria-label="Open daily briefing"
				className="shrink-0"
				innerClassName="bg-white px-3 py-1 text-xs font-semibold text-navy-blue"
			>
				<Rss className="h-3.5 w-3.5" />
				Daily Briefing
			</ShimmerBadge>
			<DailyBriefDialog
				open={open}
				onOpenChange={setOpen}
				division={division}
			/>
		</div>
	);
}
