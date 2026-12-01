"use client";

import { Check, ExternalLink, MoreVertical, Undo2 } from "lucide-react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatInTimezone } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import type { Notification } from "@/types/notifications";
import { SnoozeMenu } from "./SnoozeMenu";

type ContextFacts = {
	name: string;
	department: string | null;
	dueAt: string | null;
	daysLeft: number | null;
	owner: string | null;
};
type ContextReminder = { days: number; status: "sent" | "this_one" | "upcoming" };
type ContextData =
	| {
			unavailable: true;
	  }
	| {
			unavailable?: false;
			facts: ContextFacts | null;
			reminders: ContextReminder[];
			actions: {
				primary: { label: string; url: string } | null;
				secondary: { label: string; url: string }[];
			};
	  };

const fetcher = async (url: string) => {
	const res = await fetch(url, { cache: "no-store" });
	if (!res.ok) throw new Error("Failed to load");
	return res.json();
};

function priorityPillClass(priority?: string): string {
	switch (priority) {
		case "urgent":
			return "bg-red-100 text-red-700 border-red-200";
		case "high":
			return "bg-orange-100 text-orange-700 border-orange-200";
		default:
			return "bg-slate-100 text-slate-600 border-slate-200";
	}
}

export function NotificationDetail({
	notification,
	timeZone,
	onMarkRead,
	onMarkDone,
	onMoveToInbox,
	onSnooze,
	onNavigate,
	onDelete,
}: {
	notification: Notification | null;
	timeZone: string;
	onMarkRead: (read: boolean) => void;
	onMarkDone: () => void;
	onMoveToInbox: () => void;
	onSnooze: (snoozeUntil: string) => void;
	onNavigate: (url: string) => void;
	onDelete: () => void;
}) {
	const { data } = useSWR<{ success: boolean; data: ContextData }>(
		notification ? `/api/notifications/${notification.$id}/context` : null,
		fetcher,
	);

	if (!notification) {
		return (
			<div className="flex flex-1 items-center justify-center text-sm text-slate-400">
				Select a notification to see details.
			</div>
		);
	}

	const context = data?.data;
	const isDone = Boolean(notification.doneAt);
	const unavailable = context && "unavailable" in context && context.unavailable;

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
			<div className="flex items-center gap-2 text-xs text-slate-500">
				<span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5">
					{notification.type.replace(/[-_]/g, " ")}
				</span>
				{notification.priority === "high" || notification.priority === "urgent" ? (
					<span
						className={cn(
							"rounded-full border px-2 py-0.5 capitalize",
							priorityPillClass(notification.priority),
						)}
					>
						{notification.priority}
					</span>
				) : null}
				<span>{formatInTimezone(notification.$createdAt, "MMM d, yyyy p", timeZone)}</span>
			</div>

			<h2 className="sidebar-gradient-text mt-3 text-[22px] font-semibold leading-tight">
				{notification.title}
			</h2>
			<p className="mt-2 text-sm text-slate-600">{notification.message}</p>

			{unavailable ? (
				<p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
					This record was deleted or you no longer have access.
				</p>
			) : context?.facts ? (
				<div className="mt-4 rounded-lg border border-slate-200 p-3 text-sm">
					<dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
						<dt className="text-slate-400">Name</dt>
						<dd className="text-slate-700">{context.facts.name}</dd>
						{context.facts.department ? (
							<>
								<dt className="text-slate-400">Department</dt>
								<dd className="text-slate-700">{context.facts.department}</dd>
							</>
						) : null}
						{context.facts.dueAt ? (
							<>
								<dt className="text-slate-400">Due</dt>
								<dd className="text-slate-700">
									{formatInTimezone(context.facts.dueAt, "MMM d, yyyy", timeZone)}
									{context.facts.daysLeft !== null
										? ` (${context.facts.daysLeft}d left)`
										: ""}
								</dd>
							</>
						) : null}
						{context.facts.owner ? (
							<>
								<dt className="text-slate-400">Owner</dt>
								<dd className="text-slate-700">{context.facts.owner}</dd>
							</>
						) : null}
					</dl>
				</div>
			) : null}

			{!unavailable && context && context.reminders.length > 0 ? (
				<div className="mt-4">
					<p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
						Reminder schedule
					</p>
					<div className="mt-1.5 flex flex-wrap gap-1.5">
						{context.reminders.map((r) => (
							<span
								key={r.days}
								className={cn(
									"rounded-full border px-2 py-0.5 text-xs",
									r.status === "this_one"
										? "border-[#0f5384] bg-[#0f5384]/10 font-semibold text-[#0f5384]"
										: r.status === "sent"
											? "border-slate-200 bg-slate-50 text-slate-400"
											: "border-slate-200 text-slate-600",
								)}
							>
								{r.days}d
							</span>
						))}
					</div>
				</div>
			) : null}

			<div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
				{!unavailable && context?.actions.primary ? (
					<Button
						size="sm"
						onClick={() => onNavigate(context.actions.primary!.url)}
						className="gap-1.5"
					>
						<ExternalLink className="h-3.5 w-3.5" />
						{context.actions.primary.label}
					</Button>
				) : notification.actionUrl ? (
					<Button
						size="sm"
						onClick={() => onNavigate(notification.actionUrl!)}
						className="gap-1.5"
					>
						<ExternalLink className="h-3.5 w-3.5" />
						{notification.actionText || "View"}
					</Button>
				) : null}

				<SnoozeMenu
					timeZone={timeZone}
					dueAt={context?.facts ? context.facts.dueAt : null}
					onSnooze={onSnooze}
				/>

				{isDone ? (
					<Button
						size="sm"
						variant="outline"
						onClick={onMoveToInbox}
						className="gap-1.5"
					>
						<Undo2 className="h-3.5 w-3.5" /> Move to Inbox
					</Button>
				) : (
					<Button size="sm" variant="outline" onClick={onMarkDone} className="gap-1.5">
						<Check className="h-3.5 w-3.5" /> Mark done
					</Button>
				)}

				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button size="sm" variant="ghost" className="ml-auto h-8 w-8 p-0">
							<MoreVertical className="h-4 w-4" />
							<span className="sr-only">More actions</span>
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onSelect={() => onMarkRead(!notification.read)}>
							{notification.read ? "Mark unread" : "Mark read"}
						</DropdownMenuItem>
						<DropdownMenuItem
							onSelect={onDelete}
							className="text-red-600 focus:text-red-600"
						>
							Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</div>
	);
}
