"use client";

import {
	AlertTriangle,
	BarChart3,
	Building2,
	Calendar,
	CalendarClock,
	Check,
	Clock,
	Eye,
	ExternalLink,
	FileText,
	FolderKanban,
	GitBranch,
	HardDrive,
	ListTodo,
	Loader2,
	type LucideIcon,
	Mail,
	MessageSquare,
	MoreVertical,
	Tag,
	Ticket as TicketIcon,
	Undo2,
	User,
	UserCheck,
	UserPlus,
} from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import Avatar from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	TicketSeverityPill,
	TicketStatusPill,
} from "@/components/tickets/TicketStatusPill";
import { resolveCalendarDueAt } from "@/lib/notifications/calendarDueAt";
import {
	notificationSupportsSnooze,
	notificationTypeLabel,
} from "@/lib/notifications/groups";
import type { Fact } from "@/lib/notifications/metadataFacts";
import type { TicketSeverity, TicketStatus } from "@/lib/tickets/ticket.types";
import { TICKET_SEVERITIES, TICKET_STATUSES } from "@/lib/tickets/ticket.types";
import { formatInTimezone } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import type { Notification } from "@/types/notifications";
import { InactivityNudgeWidget } from "./InactivityNudgeWidget";
import { NotificationCalendarWidget } from "./NotificationCalendarWidget";
import { SnoozeMenu } from "./SnoozeMenu";

type ContextReminder = {
	days: number;
	date: string | null;
	status: "sent" | "this_one" | "upcoming";
};
type ContextData =
	| {
			unavailable: true;
	  }
	| {
			unavailable?: false;
			facts: Fact[] | null;
			dueAt: string | null;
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

const IDENTITY_LABELS = new Set([
	"contract",
	"license",
	"audit",
	"ticket",
	"file",
	"name",
	"email",
	"category",
	"department",
	"organization",
	"type",
	"size",
	"affected service",
	"requested access",
	"ends",
]);
const STATUS_LABELS = new Set([
	"owner",
	"approval stage",
	"progress",
	"priority",
	"status",
	"submitted by",
	"assigned to",
	"shared by",
	"access",
	"shared on",
	"requested on",
	"assigned by",
	"reassigned by",
	"approved by",
	"organizer",
]);

/** Known fact labels get a real icon. Unknown labels get no icon (never a ?). */
function factIcon(label: string): LucideIcon | null {
	switch (label.trim().toLowerCase()) {
		case "contract":
		case "license":
		case "audit":
		case "file":
		case "summary":
			return FileText;
		case "ticket":
			return TicketIcon;
		case "category":
			return Tag;
		case "type":
		case "affected service":
			return FolderKanban;
		case "department":
		case "organization":
			return Building2;
		case "ends":
		case "due date":
		case "requested on":
		case "shared on":
			return CalendarClock;
		case "date":
			return Calendar;
		case "time":
			return Clock;
		case "meeting":
			return Calendar;
		case "task":
			return ListTodo;
		case "name":
			return UserPlus;
		case "email":
			return Mail;
		case "requested access":
			return UserCheck;
		case "owner":
		case "submitted by":
		case "shared by":
		case "organizer":
			return User;
		case "assigned to":
		case "assigned by":
		case "reassigned by":
		case "approved by":
			return UserCheck;
		case "priority":
			return AlertTriangle;
		case "status":
		case "approval stage":
			return Check;
		case "progress":
			return BarChart3;
		case "github":
			return GitBranch;
		case "access":
			return Eye;
		case "size":
			return HardDrive;
		case "reason":
			return MessageSquare;
		default:
			return null;
	}
}

function asTicketSeverity(value: string): TicketSeverity | null {
	const key = value.trim().toLowerCase().split("·")[0]?.trim();
	return (TICKET_SEVERITIES as readonly string[]).includes(key || "")
		? (key as TicketSeverity)
		: null;
}

function asTicketStatus(value: string): TicketStatus | null {
	const key = value.trim().toUpperCase().replaceAll(" ", "_");
	return (TICKET_STATUSES as readonly string[]).includes(key)
		? (key as TicketStatus)
		: null;
}

function splitFactGroups(facts: Fact[]): {
	identity: Fact[];
	status: Fact[];
	other: Fact[];
} {
	const identity: Fact[] = [];
	const status: Fact[] = [];
	const other: Fact[] = [];
	for (const fact of facts) {
		const key = fact.label.trim().toLowerCase();
		if (IDENTITY_LABELS.has(key)) identity.push(fact);
		else if (STATUS_LABELS.has(key)) status.push(fact);
		else other.push(fact);
	}
	return { identity, status, other };
}

function FactValue({ fact }: { fact: Fact }) {
	const key = fact.label.trim().toLowerCase();

	if (fact.ownerId) {
		return (
			<span className="inline-flex min-w-0 items-center gap-2">
				<Avatar
					name={fact.value}
					userId={fact.ownerId}
					size="md"
					imageUrl={fact.ownerImageUrl}
				/>
				<span className="min-w-0 truncate">{fact.value}</span>
			</span>
		);
	}

	if (key === "priority") {
		const severity = asTicketSeverity(fact.value);
		if (severity) {
			return <TicketSeverityPill severity={severity} />;
		}
	}

	if (key === "status") {
		const status = asTicketStatus(fact.value);
		if (status) {
			return <TicketStatusPill status={status} />;
		}
		const pending = /pending/i.test(fact.value);
		return (
			<span
				className={cn(
					"inline-flex items-center rounded-full border px-2 py-0.5 text-xs capitalize",
					pending
						? "border-orange/20 bg-orange/10 text-orange"
						: "border-slate-200 bg-slate-100 text-slate-600",
				)}
			>
				{fact.value}
			</span>
		);
	}

	if (key === "access") {
		return (
			<span className="inline-flex items-center rounded-full border border-blue/20 bg-blue/10 px-2 py-0.5 text-xs text-blue">
				{fact.value}
			</span>
		);
	}

	if (key === "github" && /^https?:\/\//i.test(fact.value)) {
		return (
			<a
				href={fact.value}
				target="_blank"
				rel="noreferrer"
				className="inline-flex min-w-0 items-center gap-1 font-medium text-[#078FAB] hover:underline"
			>
				<span className="min-w-0 truncate">Open on GitHub</span>
				<ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
			</a>
		);
	}

	if (key === "approval stage") {
		return (
			<span className="inline-flex items-center gap-1 rounded-full border border-green/20 bg-green/10 px-2 py-0.5 text-xs text-green">
				<Check className="h-3 w-3 shrink-0" aria-hidden />
				{fact.value}
			</span>
		);
	}

	if (
		typeof fact.progressCompleted === "number" &&
		typeof fact.progressTotal === "number" &&
		fact.progressTotal > 0
	) {
		const pct = Math.round((fact.progressCompleted / fact.progressTotal) * 100);
		const label =
			fact.progressLabel ?? `${fact.progressCompleted} of ${fact.progressTotal}`;
		return (
			<div className="flex min-w-0 flex-col gap-1.5">
				<div
					className="h-[5px] w-full overflow-hidden rounded-full bg-slate-200"
					role="img"
					aria-label={`${fact.progressCompleted} of ${fact.progressTotal} steps complete`}
				>
					<div
						className="h-full rounded-full bg-gradient-to-r from-[#078FAB] to-navy-blue"
						style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
					/>
				</div>
				<span className="tabular-nums text-slate-700">{label}</span>
			</div>
		);
	}

	return (
		<span>
			{fact.value}
			{fact.subText ? (
				<>
					{" · "}
					<span className="text-slate-500">{fact.subText}</span>
				</>
			) : null}
			{fact.dangerText ? (
				<>
					{" · "}
					<span className="font-semibold text-red">{fact.dangerText}</span>
				</>
			) : null}
		</span>
	);
}

function FactRow({ fact }: { fact: Fact }) {
	const Icon = factIcon(fact.label);
	return (
		<div className="grid grid-cols-[20px_100px_minmax(0,1fr)] items-start gap-x-2">
			{Icon ? (
				<Icon
					className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500"
					aria-hidden
				/>
			) : (
				<span className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
			)}
			<dt className="w-[100px] text-[11px] font-semibold leading-[1.4] text-slate-500">
				{fact.label}
			</dt>
			<dd className="min-w-0 text-[12.5px] font-medium leading-[1.4] text-slate-700">
				<FactValue fact={fact} />
			</dd>
		</div>
	);
}

function FactGroup({ facts }: { facts: Fact[] }) {
	if (facts.length === 0) return null;
	return (
		<div className="flex flex-col gap-3">
			{facts.map((fact) => (
				<FactRow key={fact.label} fact={fact} />
			))}
		</div>
	);
}

function NotificationFactsPane({ facts }: { facts: Fact[] }) {
	const { identity, status, other } = splitFactGroups(facts);
	const groups = [identity, status, other].filter((g) => g.length > 0);

	return (
		<div className="mt-4 shrink-0 rounded-lg border border-slate-200 bg-white/80">
			<dl className="px-5 py-[18px]">
				{groups.map((group, index) => (
					<div
						key={group.map((f) => f.label).join("|")}
						className={cn(index > 0 && "mt-4 border-t border-slate-200 pt-4")}
					>
						<FactGroup facts={group} />
					</div>
				))}
			</dl>
		</div>
	);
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
	onMarkDone: () => void | Promise<void>;
	onMoveToInbox: () => void | Promise<void>;
	onSnooze: (snoozeUntil: string) => void;
	onNavigate: (url: string) => void;
	onDelete: () => void;
}) {
	const { data } = useSWR<{ success: boolean; data: ContextData }>(
		notification ? `/api/notifications/${notification.$id}/context` : null,
		fetcher,
	);
	const { user: currentUser } = useAuth();
	const [markingDone, setMarkingDone] = useState(false);
	const [movingToInbox, setMovingToInbox] = useState(false);

	if (!notification) {
		return (
			<div className="flex flex-1 items-center justify-center text-sm text-slate-400">
				Select a notification to see details.
			</div>
		);
	}

	const context = data?.data;
	const isDone = Boolean(notification.doneAt);
	const unavailable = Boolean(context?.unavailable);
	// Narrowed in this same expression so TS can tell the data branch apart
	// from { unavailable: true } — a separately-stored boolean can't do that.
	const available = context && !context.unavailable ? context : null;
	const dueRaw =
		available?.dueAt ??
		resolveCalendarDueAt({
			dueAt: notification.dueAt,
			metadata: notification.metadata,
			message: notification.message,
			title: notification.title,
		});
	const dueDate = dueRaw ? new Date(dueRaw) : null;
	const showCalendar = Boolean(dueDate && !Number.isNaN(dueDate.getTime()));

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5">
			<div className="flex items-center gap-2 text-xs text-slate-500">
				<span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5">
					{notificationTypeLabel(
						notification.type,
						notification.entityType,
						notification.title,
					)}
				</span>
				{notification.priority === "high" ||
				notification.priority === "urgent" ? (
					<span
						className={cn(
							"rounded-full border px-2 py-0.5 capitalize",
							priorityPillClass(notification.priority),
						)}
					>
						{notification.priority}
					</span>
				) : null}
				<span>
					{formatInTimezone(notification.$createdAt, "MMM d, yyyy p", timeZone)}
				</span>
			</div>

			<h2 className="sidebar-gradient-text mt-3 text-[22px] font-semibold leading-tight">
				{notification.title}
			</h2>
			<p className="mt-2 text-sm text-slate-600">{notification.message}</p>

			{unavailable ? (
				<p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
					This record was deleted or you no longer have access.
				</p>
			) : available?.facts && available.facts.length > 0 ? (
				<NotificationFactsPane facts={available.facts} />
			) : null}

			{showCalendar && dueDate ? (
				<NotificationCalendarWidget date={dueDate} />
			) : null}

			{notification.type === "inactivity-nudge" ? (
				<InactivityNudgeWidget
					notification={notification}
					timeZone={timeZone}
					firstName={currentUser?.name?.split(" ")[0] || "there"}
				/>
			) : null}

			{available && available.reminders.length > 0 ? (
				<div className="mt-4">
					<p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
						Reminders for this{" "}
						{available.facts?.[0]?.label.toLowerCase() || "record"}
					</p>
					<div className="mt-1.5 flex flex-wrap gap-1.5">
						{available.reminders.map((r) => (
							<span
								key={r.days}
								className={cn(
									"rounded-full border px-2 py-0.5 text-xs",
									r.status === "this_one"
										? "border-navy-blue bg-navy-blue/10 font-semibold text-navy-blue"
										: r.status === "sent"
											? "border-slate-200 bg-slate-50 text-slate-400"
											: "border-slate-200 text-slate-600",
								)}
							>
								{r.days} days ·{" "}
								{r.status === "this_one"
									? "this one"
									: r.status === "sent"
										? `sent ${r.date ? formatInTimezone(r.date, "MMM d", timeZone) : ""}`
										: r.date
											? formatInTimezone(r.date, "MMM d", timeZone)
											: "upcoming"}
							</span>
						))}
					</div>
				</div>
			) : null}

			<div className="mt-auto flex flex-wrap items-center gap-3 pt-5 text-sm [&>*:not(:last-child)]:border-r [&>*:not(:last-child)]:border-slate-200 [&>*:not(:last-child)]:pr-3">
				{available?.actions.primary ? (
					<button
						type="button"
						onClick={() => onNavigate(available.actions.primary!.url)}
						className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:underline"
					>
						<ExternalLink className="h-3.5 w-3.5 text-navy-blue" />
						{available.actions.primary.label}
					</button>
				) : notification.actionUrl ? (
					<button
						type="button"
						onClick={() => onNavigate(notification.actionUrl!)}
						className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:underline"
					>
						<ExternalLink className="h-3.5 w-3.5 text-navy-blue" />
						{notification.actionText || "View"}
					</button>
				) : null}

				{notificationSupportsSnooze(
					notification.type,
					notification.metadata,
				) ? (
					<SnoozeMenu
						timeZone={timeZone}
						dueAt={dueRaw}
						onSnooze={onSnooze}
					/>
				) : null}

				{isDone ? (
					<button
						type="button"
						disabled={movingToInbox}
						onClick={() => {
							setMovingToInbox(true);
							void Promise.resolve(onMoveToInbox()).finally(() =>
								setMovingToInbox(false),
							);
						}}
						className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
					>
						{movingToInbox ? (
							<Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
						) : (
							<Undo2 className="h-3.5 w-3.5 text-emerald-600" />
						)}
						{movingToInbox ? "Moving…" : "Move to Inbox"}
					</button>
				) : (
					<button
						type="button"
						disabled={markingDone}
						onClick={() => {
							setMarkingDone(true);
							void Promise.resolve(onMarkDone()).finally(() =>
								setMarkingDone(false),
							);
						}}
						className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
					>
						{markingDone ? (
							<Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
						) : (
							<Check className="h-3.5 w-3.5 text-emerald-600" />
						)}
						{markingDone ? "Completing…" : "Mark done"}
					</button>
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
							className="text-red-600 focus:text-red-600 data-[highlighted]:text-red-600"
						>
							Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</div>
	);
}
