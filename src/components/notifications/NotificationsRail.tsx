"use client";

import {
	AlertTriangle,
	CheckCircle2,
	FileText,
	Inbox,
	Info,
	ListTodo,
	Shield,
	Clock as SnoozeIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { NotificationGroup } from "@/lib/notifications/groups";
import { cn } from "@/lib/utils";
import type { NotificationView } from "./useNotificationsInbox";

const VIEWS: Array<{ key: NotificationView; label: string }> = [
	{ key: "inbox", label: "Inbox" },
	{ key: "action", label: "Needs action" },
	{ key: "snoozed", label: "Snoozed" },
	{ key: "done", label: "Done" },
];

const GROUPS: Array<{
	key: NotificationGroup;
	label: string;
	icon: ReactNode;
}> = [
	{ key: "contracts", label: "Contracts", icon: <FileText className="h-4 w-4" /> },
	{ key: "licenses", label: "Licenses", icon: <Shield className="h-4 w-4" /> },
	{ key: "audits", label: "Audits", icon: <CheckCircle2 className="h-4 w-4" /> },
	{
		key: "compliance",
		label: "Compliance",
		icon: <AlertTriangle className="h-4 w-4" />,
	},
	{ key: "tasks", label: "Tasks", icon: <ListTodo className="h-4 w-4" /> },
	{ key: "files", label: "Files", icon: <FileText className="h-4 w-4" /> },
	{ key: "system", label: "System", icon: <Info className="h-4 w-4" /> },
];

export function NotificationsRail({
	view,
	onViewChange,
	group,
	onGroupChange,
	counts,
}: {
	view: NotificationView;
	onViewChange: (view: NotificationView) => void;
	group: NotificationGroup | null;
	onGroupChange: (group: NotificationGroup | null) => void;
	counts?: {
		inboxUnread: number;
		actionUnread: number;
		snoozedTotal: number;
		groups: Partial<Record<NotificationGroup, number>>;
	};
}) {
	const countFor = (key: NotificationView) => {
		switch (key) {
			case "inbox":
				return counts?.inboxUnread;
			case "action":
				return counts?.actionUnread;
			case "snoozed":
				return counts?.snoozedTotal;
			default:
				return undefined;
		}
	};

	const viewIcon = (key: NotificationView) => {
		switch (key) {
			case "inbox":
				return <Inbox className="h-4 w-4" />;
			case "action":
				return <AlertTriangle className="h-4 w-4" />;
			case "snoozed":
				return <SnoozeIcon className="h-4 w-4" />;
			case "done":
				return <CheckCircle2 className="h-4 w-4" />;
		}
	};

	return (
		<nav
			aria-label="Notification views"
			className="flex w-52.5 shrink-0 flex-col gap-4 overflow-y-auto border-r border-slate-200 px-3 py-3"
		>
			<ul className="flex flex-col gap-0.5">
				{VIEWS.map((v) => {
					const count = countFor(v.key);
					const selected = view === v.key;
					return (
						<li key={v.key}>
							<button
								type="button"
								aria-current={selected ? "page" : undefined}
								onClick={() => {
									onViewChange(v.key);
									onGroupChange(null);
								}}
								className={cn(
									"flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors",
									selected
										? "bg-[#0f5384]/10 font-semibold text-[#0f5384]"
										: "text-slate-600 hover:bg-slate-100",
								)}
							>
								<span className="flex items-center gap-2">
									{viewIcon(v.key)}
									{v.label}
								</span>
								{count ? (
									<span
										className={cn(
											"rounded-full px-1.5 py-0.5 text-[11px] font-semibold",
											selected
												? "bg-[#0f5384] text-white"
												: "bg-slate-200 text-slate-600",
										)}
									>
										{count}
									</span>
								) : null}
							</button>
						</li>
					);
				})}
			</ul>

			<div className="flex flex-col gap-0.5">
				<span className="px-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
					Types
				</span>
				<ul className="flex flex-col gap-0.5">
					{GROUPS.map((g) => {
						const count = counts?.groups?.[g.key];
						const selected = group === g.key;
						return (
							<li key={g.key}>
								<button
									type="button"
									aria-current={selected ? "true" : undefined}
									onClick={() => onGroupChange(selected ? null : g.key)}
									className={cn(
										"flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors",
										selected
											? "bg-[#0f5384]/10 font-semibold text-[#0f5384]"
											: "text-slate-600 hover:bg-slate-100",
									)}
								>
									<span className="flex items-center gap-2">
										{g.icon}
										{g.label}
									</span>
									{count ? (
										<span className="text-xs text-slate-400">{count}</span>
									) : null}
								</button>
							</li>
						);
					})}
				</ul>
			</div>
		</nav>
	);
}
