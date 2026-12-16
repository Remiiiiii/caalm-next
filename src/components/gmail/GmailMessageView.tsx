"use client";

import {
	Archive,
	ArrowLeft,
	CalendarPlus,
	FileDown,
	Flag,
	Forward,
	Loader2,
	Mail,
	MailOpen,
	MoreHorizontal,
	Paperclip,
	Pin,
	Printer,
	Reply,
	ReplyAll,
	Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DocsMarkdown } from "@/components/docs/DocsMarkdown";
import { GmailActionTooltip } from "@/components/gmail/GmailActionTooltip";
import GmailHtmlFrame from "@/components/gmail/GmailHtmlFrame";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useOrganization } from "@/contexts/OrganizationContext";
import { cleanEmailBody } from "@/lib/gmail/humanize-body";
import {
	printMailMessage,
	saveMailMessageAsPdf,
} from "@/lib/gmail/print-message";
import { cn } from "@/lib/utils";

export interface GmailMessageDetailView {
	id: string;
	threadId?: string;
	subject: string;
	from: string;
	to: string;
	cc?: string;
	date: string;
	bodyText: string;
	bodyHtml: string;
	unread?: boolean;
	flagged?: boolean;
	pinned?: boolean;
	messageIdHeader?: string;
	references?: string;
}

interface GmailMessageViewProps {
	loading?: boolean;
	message: GmailMessageDetailView | null;
	onBack: () => void;
	busyAction?: string | null;
	providerLabel?: "Gmail" | "Outlook";
	onArchive?: () => void;
	onTrash?: () => void;
	onToggleRead?: () => void;
	onToggleFlag?: () => void;
	onTogglePin?: () => void;
	onReply?: () => void;
	onReplyAll?: () => void;
	onForward?: () => void;
	/** Create a calendar meeting about this email. */
	onCreateMeeting?: () => void | Promise<void>;
	/** Open compose with the original message attached as .eml. */
	onForwardAsAttachment?: () => void;
}

function parseSender(from: string): { name: string; email: string } {
	const match = from.match(/^(.*?)\s*<([^>]+)>$/);
	if (match) {
		return {
			name: match[1].replace(/^"|"$/g, "").trim() || match[2],
			email: match[2],
		};
	}
	return { name: from || "Unknown", email: from };
}

function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return "?";
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatDetailDate(raw: string): string {
	if (!raw) return "";
	const asNum = Number(raw);
	const date =
		Number.isFinite(asNum) && asNum > 1e11 ? new Date(asNum) : new Date(raw);
	if (Number.isNaN(date.getTime())) return raw;
	return date.toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

export default function GmailMessageView({
	loading,
	message,
	onBack,
	busyAction,
	providerLabel,
	onArchive,
	onTrash,
	onToggleRead,
	onToggleFlag,
	onTogglePin,
	onReply,
	onReplyAll,
	onForward,
	onCreateMeeting,
	onForwardAsAttachment,
}: GmailMessageViewProps) {
	const { orgId } = useOrganization();
	const [orgLogoUrl, setOrgLogoUrl] = useState<string | null>(null);
	const [orgLogoAlt, setOrgLogoAlt] = useState("Organization logo");
	const [meetingBusy, setMeetingBusy] = useState(false);

	useEffect(() => {
		let cancelled = false;
		const url = orgId
			? `/api/organization/default?orgId=${encodeURIComponent(orgId)}`
			: "/api/organization/default";
		void fetch(url)
			.then((res) => (res.ok ? res.json() : null))
			.then((data) => {
				if (cancelled || !data) return;
				const logo =
					typeof data.logoUrl === "string" && data.logoUrl.trim()
						? data.logoUrl.trim()
						: null;
				setOrgLogoUrl(logo);
				if (typeof data.orgName === "string" && data.orgName.trim()) {
					setOrgLogoAlt(`${data.orgName.trim()} logo`);
				}
			})
			.catch(() => {
				if (!cancelled) setOrgLogoUrl(null);
			});
		return () => {
			cancelled = true;
		};
	}, [orgId]);

	if (loading) {
		return (
			<div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-600">
				<Loader2 className="h-5 w-5 animate-spin" />
				<p className="text-sm">Loading message…</p>
			</div>
		);
	}

	if (!message) return null;

	const sender = parseSender(message.from);
	const html = (message.bodyHtml || "").trim();
	const showHtml = html.length > 0;
	const cleaned = showHtml
		? null
		: cleanEmailBody(message.bodyText || "", message.bodyHtml || "");
	const actionBusy = Boolean(busyAction);

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<div className="sticky top-0 z-10 -mx-4 mb-0 border-b border-slate-200/70 bg-white/90 px-4 py-2 backdrop-blur-md">
				<div className="flex items-center justify-between gap-2">
					<Button
						type="button"
						variant="ghost"
						size="sm"
						className="h-8 cursor-pointer -ml-2 gap-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-700"
						onClick={onBack}
						disabled={actionBusy}
					>
						<ArrowLeft className="h-4 w-4" />
						Inbox
					</Button>
					<div className="flex items-center gap-0.5">
						{onReply ? (
							<GmailActionTooltip label="Reply">
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
									aria-label="Reply"
									disabled={actionBusy}
									onClick={onReply}
								>
									<Reply className="h-4 w-4" />
								</Button>
							</GmailActionTooltip>
						) : null}
						{onReplyAll ? (
							<GmailActionTooltip label="Reply all">
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
									aria-label="Reply all"
									disabled={actionBusy}
									onClick={onReplyAll}
								>
									<ReplyAll className="h-4 w-4" />
								</Button>
							</GmailActionTooltip>
						) : null}
						{onForward ? (
							<GmailActionTooltip label="Forward">
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
									aria-label="Forward"
									disabled={actionBusy}
									onClick={onForward}
								>
									<Forward className="h-4 w-4" />
								</Button>
							</GmailActionTooltip>
						) : null}
						{onTogglePin ? (
							<GmailActionTooltip label={message.pinned ? "Unpin" : "Pin"}>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className={cn(
										"h-8 w-8 cursor-pointer hover:bg-slate-100",
										message.pinned
											? "text-[#0f5384] hover:text-[#0f5384]"
											: "text-slate-500 hover:text-slate-700",
									)}
									aria-label={message.pinned ? "Unpin" : "Pin"}
									aria-pressed={Boolean(message.pinned)}
									disabled={actionBusy}
									onClick={onTogglePin}
								>
									{busyAction === "pin" || busyAction === "unpin" ? (
										<Loader2 className="h-4 w-4 animate-spin" />
									) : (
										<Pin
											className={cn(
												"h-4 w-4 rotate-45",
												message.pinned && "fill-current",
											)}
										/>
									)}
								</Button>
							</GmailActionTooltip>
						) : null}
						{onToggleFlag ? (
							<GmailActionTooltip
								label={message.flagged ? "Remove flag" : "Flag"}
							>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className={cn(
										"h-8 w-8 cursor-pointer hover:bg-slate-100",
										message.flagged
											? "text-amber-600 hover:text-amber-700"
											: "text-slate-500 hover:text-slate-700",
									)}
									aria-label={message.flagged ? "Remove flag" : "Flag"}
									aria-pressed={Boolean(message.flagged)}
									disabled={actionBusy}
									onClick={onToggleFlag}
								>
									{busyAction === "flag" || busyAction === "unflag" ? (
										<Loader2 className="h-4 w-4 animate-spin" />
									) : (
										<Flag
											className={cn(
												"h-4 w-4",
												message.flagged && "fill-current",
											)}
										/>
									)}
								</Button>
							</GmailActionTooltip>
						) : null}
						<GmailActionTooltip label="Print">
							<Button
								type="button"
								variant="ghost"
								size="icon"
								className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
								aria-label="Print"
								disabled={actionBusy}
								onClick={() => printMailMessage(message)}
							>
								<Printer className="h-4 w-4" />
							</Button>
						</GmailActionTooltip>
						{onArchive ? (
							<GmailActionTooltip label="Archive">
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
									aria-label="Archive"
									disabled={actionBusy}
									onClick={onArchive}
								>
									{busyAction === "archive" ? (
										<Loader2 className="h-4 w-4 animate-spin" />
									) : (
										<Archive className="h-4 w-4" />
									)}
								</Button>
							</GmailActionTooltip>
						) : null}
						{onToggleRead ? (
							<GmailActionTooltip
								label={message.unread ? "Mark as read" : "Mark as unread"}
							>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
									aria-label={
										message.unread ? "Mark as read" : "Mark as unread"
									}
									disabled={actionBusy}
									onClick={onToggleRead}
								>
									{busyAction === "markRead" || busyAction === "markUnread" ? (
										<Loader2 className="h-4 w-4 animate-spin" />
									) : message.unread ? (
										<MailOpen className="h-4 w-4" />
									) : (
										<Mail className="h-4 w-4" />
									)}
								</Button>
							</GmailActionTooltip>
						) : null}
						{onTrash ? (
							<GmailActionTooltip label="Delete">
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-red/10 hover:text-red"
									aria-label="Delete"
									disabled={actionBusy}
									onClick={onTrash}
								>
									{busyAction === "trash" ? (
										<Loader2 className="h-4 w-4 animate-spin" />
									) : (
										<Trash2 className="h-4 w-4" />
									)}
								</Button>
							</GmailActionTooltip>
						) : null}
						{onCreateMeeting || onForwardAsAttachment ? (
							<DropdownMenu>
								<GmailActionTooltip
									label="More actions"
									side="bottom"
									align="end"
								>
									<DropdownMenuTrigger asChild>
										<Button
											type="button"
											variant="ghost"
											size="icon"
											className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
											aria-label="More actions"
											disabled={actionBusy || meetingBusy}
										>
											{meetingBusy ? (
												<Loader2 className="h-4 w-4 animate-spin" />
											) : (
												<MoreHorizontal className="h-4 w-4" />
											)}
										</Button>
									</DropdownMenuTrigger>
								</GmailActionTooltip>
								<DropdownMenuContent align="end" className="w-56">
									<DropdownMenuLabel>More actions</DropdownMenuLabel>
									<DropdownMenuSeparator />
									{onCreateMeeting ? (
										<DropdownMenuItem
											className="cursor-pointer"
											disabled={meetingBusy}
											onSelect={() => {
												void (async () => {
													setMeetingBusy(true);
													try {
														await onCreateMeeting();
													} finally {
														setMeetingBusy(false);
													}
												})();
											}}
										>
											<div className="flex items-center gap-1">
												<CalendarPlus className="h-4 w-4" />
												Meeting
											</div>
										</DropdownMenuItem>
									) : null}
									{onForwardAsAttachment ? (
										<DropdownMenuItem
											className="cursor-pointer"
											disabled={meetingBusy}
											onSelect={() => onForwardAsAttachment()}
										>
											<div className="flex items-center gap-1">
												<Paperclip className="h-4 w-4" />
												Forward as attachment
											</div>
										</DropdownMenuItem>
									) : null}
									<DropdownMenuItem
										className="cursor-pointer"
										disabled={meetingBusy}
										onSelect={() => saveMailMessageAsPdf(message)}
									>
										<div className="flex items-center gap-1">
											<FileDown className="h-4 w-4" />
											Save as PDF
										</div>
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						) : null}
					</div>
				</div>
			</div>

			<div className="min-w-0">
				<h3 className="break-words text-lg font-semibold leading-snug text-slate-700">
					{message.subject || "(No subject)"}
				</h3>
			</div>

			{/* Sender / recipient banner with divider between them */}
			<div className="flex min-w-0 flex-col rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-3">
				<div className="flex min-w-0 items-start gap-3">
					<div
						className={cn(
							"flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
							"bg-[#0f5384]/15 text-[#0f5384]",
						)}
					>
						{initials(sender.name)}
					</div>
					<div className="min-w-0 flex-1 overflow-hidden">
						<div className="flex items-start justify-between gap-2">
							<div className="min-w-0">
								<div className="flex min-w-0 items-center gap-1.5">
									<p className="truncate text-sm font-semibold text-slate-700">
										{sender.name}
									</p>
									{providerLabel ? (
										<span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-slate-400">
											{providerLabel}
										</span>
									) : null}
									{message.pinned ? (
										<Pin
											className="h-3.5 w-3.5 shrink-0 rotate-45 fill-current text-[#0f5384]"
											aria-label="Pinned"
										/>
									) : null}
									{message.flagged ? (
										<Flag
											className="h-3.5 w-3.5 shrink-0 fill-current text-amber-600"
											aria-label="Flagged"
										/>
									) : null}
								</div>
								{sender.email && sender.email !== sender.name ? (
									<p className="truncate text-xs text-slate-500">
										{sender.email}
									</p>
								) : null}
							</div>
							{message.date ? (
								<span className="shrink-0 text-[11px] tabular-nums text-slate-500">
									{formatDetailDate(message.date)}
								</span>
							) : null}
						</div>
					</div>
				</div>

				{message.to ? (
					<>
						<div
							className="my-2.5 border-t border-slate-200"
							role="separator"
							aria-hidden
						/>
						<p className="truncate text-xs text-slate-500">
							To: <span className="text-slate-600">{message.to}</span>
						</p>
					</>
				) : null}
			</div>

			{/* Rule between from/to card and message body */}
			<div className="h-px w-full bg-slate-200" role="separator" aria-hidden />

			{/* Message body — no card chrome; padding lives on the sheet */}
			<div className="min-w-0">
				{showHtml ? (
					<GmailHtmlFrame html={html} />
				) : cleaned?.isLinkedInPymk ? (
					<div className="prose-sm max-w-none break-words text-sm leading-relaxed text-slate-700 [&_a]:text-[#0f5384] [&_a]:underline [&_a]:underline-offset-2 [&_hr]:my-4 [&_hr]:border-slate-200 [&_p]:my-1 [&_strong]:text-slate-700">
						<DocsMarkdown markdown={cleaned.markdown} />
					</div>
				) : (
					<p className="break-words whitespace-pre-wrap text-sm leading-relaxed text-slate-700 [overflow-wrap:anywhere]">
						{cleaned?.markdown || message.bodyText || "(Empty message)"}
					</p>
				)}
				{cleaned && cleaned.notes.length > 0 ? (
					<div className="mt-4 border-t border-slate-100 pt-3">
						<p className="text-xs font-medium text-slate-600">Notes</p>
						<ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-500">
							{cleaned.notes.map((note) => (
								<li key={note}>{note}</li>
							))}
						</ul>
					</div>
				) : null}

				{/* Org logo only when configured — nothing if missing */}
				{orgLogoUrl ? (
					<div className="mt-4 flex justify-end">
						{/* Appwrite view URL includes query params; plain img matches org settings uploader. */}
						<img
							src={orgLogoUrl}
							alt={orgLogoAlt}
							className="h-10 max-w-[160px] object-contain object-right"
						/>
					</div>
				) : null}
			</div>
		</div>
	);
}
