"use client";

import { Rss } from "lucide-react";
import { AppDialog } from "@/components/ui/app-dialog";
import { useDailyBrief } from "@/hooks/useDailyBrief";
import { DailyBriefContent } from "./DailyBriefContent";

export function DailyBriefDialog({
	open,
	onOpenChange,
	division,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	division?: string;
}) {
	const { data: brief, isLoading, error, runAction } = useDailyBrief(division);

	return (
		<AppDialog
			open={open}
			onOpenChange={onOpenChange}
			icon={<Rss className="h-4 w-4" />}
			title="Daily Briefing"
			description="Today's priorities for your division, assembled from real contract and approval data."
			size="form"
			className="max-w-[920px]"
		>
			{isLoading ? (
				<p className="py-10 text-center text-sm text-slate-500">
					Loading today&apos;s briefing…
				</p>
			) : error || !brief ? (
				<p className="py-10 text-center text-sm text-slate-500">
					Couldn&apos;t load today&apos;s briefing. Try again from the
					dashboard.
				</p>
			) : (
				<DailyBriefContent brief={brief} onAction={runAction} />
			)}
		</AppDialog>
	);
}
