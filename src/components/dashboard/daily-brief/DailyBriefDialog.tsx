"use client";

import { Rss } from "lucide-react";
import { useEffect, useState } from "react";
import { AppDialog } from "@/components/ui/app-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useDailyBrief } from "@/hooks/useDailyBrief";
import { DailyBriefContent } from "./DailyBriefContent";

function timeOfDayGreeting(date: Date): string {
	const hours = date.getHours();
	if (hours < 12) return "Good morning";
	if (hours < 18) return "Good afternoon";
	return "Good evening";
}

function firstName(name: string | undefined): string {
	const word = name?.trim().split(/\s+/)[0];
	return word || "";
}

export function DailyBriefDialog({
	open,
	onOpenChange,
	division,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	division?: string;
}) {
	const {
		data: brief,
		isLoading,
		error,
		runAction,
		refresh,
	} = useDailyBrief(division);
	const { user } = useAuth();
	const namedUser = user as { name?: string; fullName?: string } | null;
	// Clock text waits until after mount so the server and browser agree.
	const [greeting, setGreeting] = useState("Hello");
	const [dateLine, setDateLine] = useState(
		"Here's what's happening across your organization today",
	);

	useEffect(() => {
		const now = new Date();
		const hello = timeOfDayGreeting(now);
		const name = firstName(namedUser?.fullName || namedUser?.name);
		setGreeting(name ? `${hello}, ${name}` : hello);
		const date = now.toLocaleDateString("en-US", {
			weekday: "long",
			month: "long",
			day: "numeric",
		});
		setDateLine(
			`${date} · Here's what's happening across your organization today`,
		);
	}, [namedUser?.fullName, namedUser?.name]);

	return (
		<AppDialog
			open={open}
			onOpenChange={onOpenChange}
			icon={<Rss className="h-4 w-4" />}
			title="Daily Briefing"
			size="form"
			className="max-w-[1150px]"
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
				<DailyBriefContent
					brief={brief}
					greeting={greeting}
					dateLine={dateLine}
					userEmail={user?.email}
					onAction={runAction}
					refresh={() => void refresh()}
				/>
			)}
		</AppDialog>
	);
}
