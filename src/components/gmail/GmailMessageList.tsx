"use client";

import {
	Archive,
	Flag,
	Inbox,
	Loader2,
	Mail,
	MailOpen,
	MailPen,
	Paperclip,
	Pin,
	Printer,
	Trash2,
} from "lucide-react";
import { GmailActionTooltip } from "@/components/gmail/GmailActionTooltip";
import { Checkbox } from "@/components/ui/checkbox";
import {
	MAIL_MESSAGE_DRAG_TYPE,
	setMailItemCountDragPreview,
} from "@/lib/mail/move-to-folder";
import { cn } from "@/lib/utils";

export interface GmailListItem {
	id: string;
	subject: string;
	from: string;
	snippet: string;
	date: string;
	unread?: boolean;
	flagged?: boolean;
	pinned?: boolean;
	hasAttachments?: boolean;
}

interface GmailMessageListProps {
	items: GmailListItem[];
	loading?: boolean;
	selectedId?: string | null;
	onSelect: (id: string) => void;
	emptyLabel?: string;
	variant?: "inbox" | "drafts" | "archive";
	busyId?: string | null;
	busyAction?: string | null;
	onArchive?: (id: string) => void;
	onTrash?: (id: string) => void;
	onToggleRead?: (id: string, unread: boolean) => void;
	onToggleFlag?: (id: string, flagged: boolean) => void;
	onTogglePin?: (id: string, pinned: boolean) => void;
	onPrint?: (id: string) => void;
	/** Allow dragging rows onto folder drawer items. */
	enableFolderDrag?: boolean;
	/** Multi-select (inbox only) */
	checkedIds?: Set<string>;
	onToggleChecked?: (id: string) => void;
	onToggleAllChecked?: (checked: boolean) => void;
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

function formatListDate(raw: string): string {
	if (!raw) return "";
	const asNum = Number(raw);
	const date =
		Number.isFinite(asNum) && asNum > 1e11 ? new Date(asNum) : new Date(raw);
	if (Number.isNaN(date.getTime())) return raw;

	const now = new Date();
	const sameDay =
		date.getFullYear() === now.getFullYear() &&
		date.getMonth() === now.getMonth() &&
		date.getDate() === now.getDate();

	if (sameDay) {
		return date.toLocaleTimeString(undefined, {
			hour: "numeric",
			minute: "2-digit",
		});
	}

	const sameYear = date.getFullYear() === now.getFullYear();
	return date.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		...(sameYear ? {} : { year: "numeric" }),
	});
}

const AVATAR_TONES = [
	"bg-navy-blue/15 text-navy-blue",
	"bg-green/15 text-green",
	"bg-orange/15 text-orange",
	"bg-blue/15 text-blue",
	"bg-coral/15 text-coral-500",
];

function avatarTone(seed: string): string {
	let hash = 0;
	for (let i = 0; i < seed.length; i++) {
		hash = (hash + seed.charCodeAt(i) * (i + 1)) % AVATAR_TONES.length;
	}
	return AVATAR_TONES[hash];
}

export default function GmailMessageList({
	items,
	loading,
	selectedId,
	onSelect,
	emptyLabel = "No messages",
	variant = "inbox",
	busyId,
	busyAction,
	onArchive,
	onTrash,
	onToggleRead,
	onToggleFlag,
	onTogglePin,
	onPrint,
	enableFolderDrag = false,
	checkedIds,
	onToggleChecked,
	onToggleAllChecked,
}: GmailMessageListProps) {
	if (loading) {
		return (
			<div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-600">
				<Loader2 className="h-5 w-5 animate-spin" />
				<p className="text-sm">Loading messages…</p>
			</div>
		);
	}

	if (items.length === 0) {
		const EmptyIcon = variant === "drafts" ? MailPen : Inbox;
		return (
			<div className="flex flex-col items-center justify-center gap-3 py-16 px-4 text-center">
				<div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100">
					<EmptyIcon className="h-5 w-5 text-slate-500" />
				</div>
				<p className="text-sm font-medium text-slate-700">{emptyLabel}</p>
				<p className="text-xs text-slate-500 max-w-[220px]">
					{variant === "drafts"
						? "Saved drafts will show up here."
						: "New mail will appear in this list."}
				</p>
			</div>
		);
	}

	const showActions =
		(variant === "inbox" || variant === "archive") &&
		(onArchive ||
			onTrash ||
			onToggleRead ||
			onToggleFlag ||
			onTogglePin ||
			onPrint);
	const multiSelect =
		(variant === "inbox" || variant === "archive") &&
		Boolean(onToggleChecked && checkedIds);
	const allChecked =
		multiSelect &&
		items.length > 0 &&
		items.every((i) => checkedIds!.has(i.id));
	const someChecked =
		multiSelect && items.some((i) => checkedIds!.has(i.id)) && !allChecked;

	return (
		<div className="flex min-w-0 flex-col">
			{multiSelect ? (
				<div className="mb-1 flex items-center gap-2 px-3 py-1.5">
					<Checkbox
						checked={allChecked ? true : someChecked ? "indeterminate" : false}
						onCheckedChange={(value) => onToggleAllChecked?.(value === true)}
						aria-label={allChecked ? "Deselect all" : "Select all"}
						className="cursor-pointer border-[0.25px] border-slate-300"
					/>
					<span className="text-xs text-slate-500">
						{checkedIds!.size > 0 ? `${checkedIds!.size} selected` : "Select"}
					</span>
				</div>
			) : null}

			<ul className="-mx-1 divide-y divide-slate-200">
				{items.map((item) => {
					const sender = parseSender(item.from);
					const selected = selectedId === item.id;
					const rowBusy = busyId === item.id;
					const isChecked = checkedIds?.has(item.id) ?? false;
					const canDrag = enableFolderDrag && variant !== "drafts" && !rowBusy;
					return (
						<li key={item.id}>
							<div
								draggable={canDrag}
								onDragStart={
									canDrag
										? (e) => {
												const selectedForDrag =
													checkedIds &&
													checkedIds.size > 0 &&
													checkedIds.has(item.id)
														? [...checkedIds]
														: [item.id];
												const payload = JSON.stringify({
													messageIds: selectedForDrag,
												});
												e.dataTransfer.setData(
													MAIL_MESSAGE_DRAG_TYPE,
													payload,
												);
												e.dataTransfer.setData("text/plain", payload);
												e.dataTransfer.effectAllowed = "move";
												const clearPreview = setMailItemCountDragPreview(
													e.dataTransfer,
													selectedForDrag.length,
												);
												const target = e.currentTarget;
												const onEnd = () => {
													clearPreview();
													target.removeEventListener("dragend", onEnd);
												};
												target.addEventListener("dragend", onEnd);
											}
										: undefined
								}
								className={cn(
									"group relative z-0 my-1 w-full min-w-0 rounded-lg transition-all duration-200",
									"hover:z-10 hover:bg-blue-50/80",
									(selected || isChecked) && "bg-blue/10",
									canDrag && "cursor-grab active:cursor-grabbing",
								)}
							>
								<div className="flex w-full min-w-0 items-start gap-1 px-2 py-3">
									{multiSelect ? (
										<div
											className="mt-2 flex shrink-0 items-center pl-1"
											onClick={(e) => e.stopPropagation()}
											onKeyDown={(e) => e.stopPropagation()}
										>
											<Checkbox
												checked={isChecked}
												onCheckedChange={() => onToggleChecked?.(item.id)}
												aria-label={`Select ${item.subject || "message"}`}
												className="cursor-pointer border-[0.25px] border-slate-300"
											/>
										</div>
									) : null}

									<button
										type="button"
										onClick={() => onSelect(item.id)}
										disabled={rowBusy}
										className={cn(
											"relative flex min-w-0 flex-1 gap-3 px-1 text-left cursor-pointer",
											"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy-blue/30",
											rowBusy && "opacity-60",
										)}
									>
										{!multiSelect ? (
											<span
												className={cn(
													"absolute left-0 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full",
													item.unread ? "bg-navy-blue" : "bg-transparent",
												)}
												aria-hidden
											/>
										) : null}

										<div
											className={cn(
												"relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
												variant === "drafts"
													? "bg-slate-100 text-slate-600"
													: avatarTone(sender.email || sender.name),
											)}
										>
											{multiSelect && item.unread ? (
												<span
													className="absolute -left-1 -top-0.5 h-1.5 w-1.5 rounded-full bg-navy-blue"
													aria-hidden
												/>
											) : null}
											{variant === "drafts" ? (
												<MailPen className="h-4 w-4" />
											) : (
												initials(sender.name)
											)}
										</div>

										{/* Hover/selected accent — sits between avatar and sender */}
										<span
											className={cn(
												"mt-0.5 py-3 h-9 w-1 shrink-0 rounded-full bg-transparent transition-colors duration-200",
												"group-hover:bg-navy-blue group-focus-within:bg-navy-blue",
												(selected || isChecked) && "bg-navy-blue",
											)}
											aria-hidden
										/>

										<div className="min-w-0 flex-1 overflow-hidden">
											<div className="flex items-baseline justify-between gap-2">
												<div className="flex min-w-0 items-center gap-1.5">
													<p
														className={cn(
															"min-w-0 truncate text-sm text-slate-700",
															item.unread ? "font-semibold" : "font-medium",
														)}
													>
														{variant === "drafts"
															? item.subject || "(No subject)"
															: sender.name}
													</p>
													{item.pinned ? (
														<Pin
															className="h-3 w-3 shrink-0 rotate-45 fill-current text-navy-blue"
															aria-label="Pinned"
														/>
													) : null}
													{item.flagged ? (
														<Flag
															className="h-3 w-3 shrink-0 fill-current text-amber-600"
															aria-label="Flagged"
														/>
													) : null}
													{item.hasAttachments ? (
														<Paperclip
															className="h-3 w-3 shrink-0 text-slate-500"
															aria-label="Has attachment"
														/>
													) : null}
												</div>

												<span
													className={cn(
														"shrink-0 text-[11px] tabular-nums text-slate-500 transition-opacity duration-150",
														showActions &&
															"group-hover:opacity-0 group-focus-within:opacity-0",
													)}
												>
													{formatListDate(item.date)}
												</span>
											</div>

											{variant === "inbox" ? (
												<p
													className={cn(
														"mt-0.5 truncate text-sm text-slate-700",
														item.unread ? "font-medium" : "font-normal",
													)}
												>
													{item.subject || "(No subject)"}
												</p>
											) : null}
											<p className="mt-0.5 truncate text-xs text-slate-500">
												{item.snippet || "No preview"}
											</p>
										</div>
									</button>
								</div>

								{showActions ? (
									<div
										className={cn(
											"pointer-events-none absolute top-2 right-2 z-20 flex items-center gap-0.5 rounded-lg border border-slate-300 bg-blue-50/95 p-0.5 opacity-0 shadow-sm",
											"transition-opacity duration-150",
											"group-hover:pointer-events-auto group-hover:opacity-100",
											"group-focus-within:pointer-events-auto group-focus-within:opacity-100",
											(selected || isChecked) && "bg-blue/10",
										)}
									>
										{onTogglePin ? (
											<GmailActionTooltip
												label={item.pinned ? "Unpin" : "Pin"}
											>
												<button
													type="button"
													className={cn(
														"flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg hover:bg-white",
														item.pinned
															? "text-navy-blue hover:text-navy-blue"
															: "text-slate-500 hover:text-slate-700",
													)}
													aria-label={item.pinned ? "Unpin" : "Pin"}
													aria-pressed={Boolean(item.pinned)}
													disabled={rowBusy}
													onClick={(e) => {
														e.stopPropagation();
														onTogglePin(item.id, Boolean(item.pinned));
													}}
												>
													{rowBusy &&
													(busyAction === "pin" || busyAction === "unpin") ? (
														<Loader2 className="h-3.5 w-3.5 animate-spin" />
													) : (
														<Pin
															className={cn(
																"h-3.5 w-3.5 rotate-45",
																item.pinned && "fill-current",
															)}
														/>
													)}
												</button>
											</GmailActionTooltip>
										) : null}
										{onToggleFlag ? (
											<GmailActionTooltip
												label={item.flagged ? "Remove flag" : "Flag"}
											>
												<button
													type="button"
													className={cn(
														"flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg hover:bg-white",
														item.flagged
															? "text-amber-600 hover:text-amber-700"
															: "text-slate-500 hover:text-slate-700",
													)}
													aria-label={item.flagged ? "Remove flag" : "Flag"}
													aria-pressed={Boolean(item.flagged)}
													disabled={rowBusy}
													onClick={(e) => {
														e.stopPropagation();
														onToggleFlag(item.id, Boolean(item.flagged));
													}}
												>
													{rowBusy &&
													(busyAction === "flag" || busyAction === "unflag") ? (
														<Loader2 className="h-3.5 w-3.5 animate-spin" />
													) : (
														<Flag
															className={cn(
																"h-3.5 w-3.5",
																item.flagged && "fill-current",
															)}
														/>
													)}
												</button>
											</GmailActionTooltip>
										) : null}
										{onPrint ? (
											<GmailActionTooltip label="Print">
												<button
													type="button"
													className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-slate-700"
													aria-label="Print"
													disabled={rowBusy}
													onClick={(e) => {
														e.stopPropagation();
														onPrint(item.id);
													}}
												>
													<Printer className="h-3.5 w-3.5" />
												</button>
											</GmailActionTooltip>
										) : null}
										{onArchive ? (
											<GmailActionTooltip
												label={
													variant === "archive" ? "Move to inbox" : "Archive"
												}
											>
												<button
													type="button"
													className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-slate-700"
													aria-label={
														variant === "archive" ? "Move to inbox" : "Archive"
													}
													disabled={rowBusy}
													onClick={(e) => {
														e.stopPropagation();
														onArchive(item.id);
													}}
												>
													{rowBusy &&
													(busyAction === "archive" ||
														busyAction === "unarchive") ? (
														<Loader2 className="h-3.5 w-3.5 animate-spin" />
													) : variant === "archive" ? (
														<Inbox className="h-3.5 w-3.5" />
													) : (
														<Archive className="h-3.5 w-3.5" />
													)}
												</button>
											</GmailActionTooltip>
										) : null}
										{onToggleRead ? (
											<GmailActionTooltip
												label={item.unread ? "Mark as read" : "Mark as unread"}
											>
												<button
													type="button"
													className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-slate-700"
													aria-label={
														item.unread ? "Mark as read" : "Mark as unread"
													}
													disabled={rowBusy}
													onClick={(e) => {
														e.stopPropagation();
														onToggleRead(item.id, Boolean(item.unread));
													}}
												>
													{item.unread ? (
														<MailOpen className="h-3.5 w-3.5" />
													) : (
														<Mail className="h-3.5 w-3.5" />
													)}
												</button>
											</GmailActionTooltip>
										) : null}
										{onTrash ? (
											<GmailActionTooltip label="Delete">
												<button
													type="button"
													className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-red/10 hover:text-red"
													aria-label="Delete"
													disabled={rowBusy}
													onClick={(e) => {
														e.stopPropagation();
														onTrash(item.id);
													}}
												>
													<Trash2 className="h-3.5 w-3.5" />
												</button>
											</GmailActionTooltip>
										) : null}
									</div>
								) : null}
							</div>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
