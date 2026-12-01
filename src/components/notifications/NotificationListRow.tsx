"use client";

import { formatInTimezone } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import type { Notification } from "@/types/notifications";

function relativeTime(dateStr: string, now: Date, timeZone: string): string {
	const date = new Date(dateStr);
	const diffMs = now.getTime() - date.getTime();
	const diffHours = diffMs / (1000 * 60 * 60);
	if (diffHours < 1) {
		const minutes = Math.max(1, Math.floor(diffMs / (1000 * 60)));
		return `${minutes}m`;
	}
	if (diffHours < 24) return `${Math.floor(diffHours)}h`;
	if (diffHours < 24 * 6) return formatInTimezone(date, "EEE", timeZone);
	return formatInTimezone(date, "MMM d", timeZone);
}

export function NotificationListRow({
	notification,
	selected,
	typeLabel,
	timeZone,
	onSelect,
}: {
	notification: Notification;
	selected: boolean;
	typeLabel: string;
	timeZone: string;
	onSelect: (id: string) => void;
}) {
	return (
		<li
			id={`notification-row-${notification.$id}`}
			role="option"
			aria-selected={selected}
			onClick={() => onSelect(notification.$id)}
			className={cn(
				"flex cursor-pointer flex-col gap-1 border-l-[3px] px-3 py-2.5 transition-colors",
				selected
					? "border-l-[#0f5384] bg-[#0f5384]/5"
					: "border-l-transparent hover:bg-slate-50",
			)}
		>
			<div className="flex items-center justify-between gap-2">
				<div className="flex min-w-0 items-center gap-1.5">
					{!notification.read ? (
						<span
							aria-hidden
							className="h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500"
						/>
					) : (
						<span aria-hidden className="h-1.5 w-1.5 shrink-0" />
					)}
					<span className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-400">
						{typeLabel}
					</span>
				</div>
				<span className="shrink-0 text-xs text-slate-400">
					{relativeTime(notification.$createdAt, new Date(), timeZone)}
				</span>
			</div>
			<p
				className={cn(
					"line-clamp-2 text-sm text-slate-700",
					!notification.read && "font-semibold text-slate-900",
				)}
			>
				{notification.title}
			</p>
			<p className="line-clamp-1 text-xs text-slate-500">
				{notification.message}
			</p>
		</li>
	);
}
