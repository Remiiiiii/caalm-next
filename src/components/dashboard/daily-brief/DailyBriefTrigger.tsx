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
				className="btn-primary cursor-pointer"
				onClick={() => setOpen(true)}
			>
				<Rss className="h-4 w-4" />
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
