"use client";

import {
	Archive,
	Inbox,
	Loader2,
	Mail,
	MailOpen,
	PanelRightClose,
	RefreshCw,
	Settings,
	Trash2,
	X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GmailActionTooltip } from "@/components/gmail/GmailActionTooltip";
import GmailComposeForm, {
	type GmailComposeDraft,
} from "@/components/gmail/GmailComposeForm";
import GmailMessageList, {
	type GmailListItem,
} from "@/components/gmail/GmailMessageList";
import GmailMessageView, {
	type GmailMessageDetailView,
} from "@/components/gmail/GmailMessageView";
import {
	MailboxSignatureManager,
	type MailboxSignatureManagerHandle,
} from "@/components/mail/MailboxSignatureManager";
import { MailFolderDrawer } from "@/components/mail/MailFolderDrawer";
import { MailSettingsDialog } from "@/components/mail/MailSettingsDialog";
import type { MailPrefs } from "@/lib/mail/mail-prefs";
import { mailSettingsUrls } from "@/lib/mail/mail-settings-urls";
import { Button } from "@/components/ui/button";
import { PageIndex } from "@/components/ui/page-index";
import { SearchField } from "@/components/ui/search-field";
import {
	Sheet,
	SheetContent,
	SheetHeaderIcon,
	SheetTitle,
} from "@/components/ui/sheet";
import { ToastAction } from "@/components/ui/toast";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import type { MailboxSignatureFields } from "@/lib/email/mailbox-signature-builder";
import { buildForwardEml } from "@/lib/gmail/forward-eml";
import { nextMeetingSlot } from "@/lib/gmail/meeting-from-mail";
import { printMailMessage } from "@/lib/gmail/print-message";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	defaultInboxFolder,
	folderEmptyLabel,
	folderSearchPlaceholder,
	folderSupportsInboxBulkActions,
	type MailFolder,
} from "@/lib/mail/folders";
import {
	folderAcceptsMailDrop,
	moveRemovesFromCurrentFolder,
} from "@/lib/mail/move-to-folder";
import { cn } from "@/lib/utils";

type MessageAction =
	| "archive"
	| "unarchive"
	| "trash"
	| "untrash"
	| "markRead"
	| "markUnread"
	| "flag"
	| "unflag"
	| "pin"
	| "unpin";

interface GmailSheetProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

const PAGE_SIZE = 20;
/** How many messages to pull from Gmail for client-side paging. */
const FETCH_LIMIT = 100;

function replyAddress(from: string): string {
	const match = from.match(/<([^>]+)>/);
	return (match?.[1] || from).trim();
}

/** Pull bare addresses from "Name <a@b.com>, c@d.com" for compose fields. */
function recipientEmails(raw: string | undefined): string {
	if (!raw?.trim()) return "";
	return raw
		.split(",")
		.map((part) => {
			const match = part.match(/<([^>]+)>/);
			return (match?.[1] || part).trim();
		})
		.filter(Boolean)
		.join(", ");
}

function replySubject(subject: string): string {
	const trimmed = subject.trim();
	if (/^re:\s*/i.test(trimmed)) return trimmed;
	return `Re: ${trimmed || "(No subject)"}`;
}

function forwardSubject(subject: string): string {
	const trimmed = subject.trim();
	if (/^fwd:\s*/i.test(trimmed) || /^fw:\s*/i.test(trimmed)) return trimmed;
	return `Fwd: ${trimmed || "(No subject)"}`;
}

function uniqueEmails(...parts: (string | undefined)[]): string {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const part of parts) {
		for (const address of recipientEmails(part)
			.split(",")
			.map((value) => value.trim())
			.filter(Boolean)) {
			const key = address.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(address);
		}
	}
	return out.join(", ");
}

function withoutEmails(
	list: string,
	...exclude: (string | undefined)[]
): string {
	const blocked = new Set(
		exclude
			.flatMap((part) =>
				recipientEmails(part)
					.split(",")
					.map((value) => value.trim().toLowerCase()),
			)
			.filter(Boolean),
	);
	return list
		.split(",")
		.map((value) => value.trim())
		.filter((address) => address && !blocked.has(address.toLowerCase()))
		.join(", ");
}

export default function GmailSheet({ open, onOpenChange }: GmailSheetProps) {
	const { toast } = useToast();
	const [composeOpen, setComposeOpen] = useState(false);
	const [folderDrawerOpen, setFolderDrawerOpen] = useState(true);
	const [selectedFolder, setSelectedFolder] = useState<MailFolder>(() =>
		defaultInboxFolder("gmail"),
	);
	const [statusLoading, setStatusLoading] = useState(true);
	const [connected, setConnected] = useState(false);
	const [email, setEmail] = useState<string | undefined>();
	const [listLoading, setListLoading] = useState(false);
	const [items, setItems] = useState<GmailListItem[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [detailLoading, setDetailLoading] = useState(false);
	const [detail, setDetail] = useState<GmailMessageDetailView | null>(null);
	const [statusError, setStatusError] = useState<string | null>(null);
	const [searchQuery, setSearchQuery] = useState("");
	const [busyId, setBusyId] = useState<string | null>(null);
	const [busyAction, setBusyAction] = useState<string | null>(null);
	const [composeDraft, setComposeDraft] = useState<GmailComposeDraft | null>(
		null,
	);
	const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
	const [bulkBusy, setBulkBusy] = useState(false);
	const [page, setPage] = useState(1);
	const [mailboxSignatureHtml, setMailboxSignatureHtml] = useState<
		string | null
	>(null);
	const [mailboxSignatureFields, setMailboxSignatureFields] =
		useState<MailboxSignatureFields | null>(null);
	const [orgLogoUrl, setOrgLogoUrl] = useState<string | null>(null);
	const [orgLogoAlt, setOrgLogoAlt] = useState("Organization logo");
	const [orgName, setOrgName] = useState<string | null>(null);
	const { orgId } = useOrganization();
	const listScrollRef = useRef<HTMLDivElement>(null);
	const signatureManagerRef = useRef<MailboxSignatureManagerHandle | null>(
		null,
	);
	const [mailSettingsOpen, setMailSettingsOpen] = useState(false);
	const [mailPrefs, setMailPrefs] = useState<MailPrefs | null>(null);

	useEffect(() => {
		if (!connected) {
			setMailPrefs(null);
			return;
		}
		let cancelled = false;
		void fetch(mailSettingsUrls("gmail").preferences)
			.then(async (res) => {
				const data = await res.json().catch(() => ({}));
				if (!res.ok || cancelled) return;
				if (data.preferences) setMailPrefs(data.preferences);
			})
			.catch(() => {
				/* prefs optional for compose */
			});
		return () => {
			cancelled = true;
		};
	}, [connected]);

	useEffect(() => {
		if (!orgId) {
			setOrgLogoUrl(null);
			setOrgName(null);
			return;
		}
		let cancelled = false;
		void fetch("/api/organization/default")
			.then(async (res) => {
				const data = await res.json().catch(() => ({}));
				if (!res.ok || cancelled) return;
				const url =
					typeof data.logoUrl === "string" && data.logoUrl.trim()
						? data.logoUrl.trim()
						: null;
				setOrgLogoUrl(url);
				const name =
					typeof data.orgName === "string" && data.orgName.trim()
						? data.orgName.trim()
						: null;
				setOrgName(name);
				if (name) setOrgLogoAlt(`${name} logo`);
			})
			.catch(() => {
				if (!cancelled) {
					setOrgLogoUrl(null);
					setOrgName(null);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [orgId]);

	const loadStatus = useCallback(async () => {
		setStatusLoading(true);
		setStatusError(null);
		try {
			const res = await fetch("/api/gmail/status");
			const data = await res.json();
			if (res.status === 403 && data.code === "gmail_not_connected") {
				setConnected(false);
				return;
			}
			if (!res.ok) throw new Error(data.error || "Status unavailable");
			setConnected(Boolean(data.connected));
			setEmail(data.email);
		} catch (err) {
			setStatusError(
				err instanceof Error ? err.message : "Could not load Gmail status",
			);
		} finally {
			setStatusLoading(false);
		}
	}, []);

	const loadList = useCallback(async () => {
		if (!connected) return;
		setListLoading(true);
		setSelectedId(null);
		setDetail(null);
		setCheckedIds(new Set());
		try {
			if (selectedFolder.kind === "drafts") {
				const res = await fetch(`/api/gmail/drafts?maxResults=${FETCH_LIMIT}`);
				const data = await res.json();
				if (!res.ok) throw new Error(data.error || "Failed to load mail");
				setItems((data.drafts as GmailListItem[]) || []);
				if (data.email) setEmail(data.email);
				return;
			}
			const archiveQuery =
				selectedFolder.kind === "archive" ? "&folder=archive" : "";
			const labelQuery =
				selectedFolder.kind === "archive"
					? ""
					: `&labelIds=${encodeURIComponent(selectedFolder.id)}`;
			const res = await fetch(
				`/api/gmail/messages?maxResults=${FETCH_LIMIT}&folderKind=${encodeURIComponent(selectedFolder.kind)}${archiveQuery}${labelQuery}`,
			);
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || "Failed to load mail");
			const next = (data.messages as GmailListItem[]) || [];
			next.sort(
				(a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)),
			);
			setItems(next);
			if (data.email) setEmail(data.email);
		} catch {
			setItems([]);
		} finally {
			setListLoading(false);
		}
	}, [connected, selectedFolder]);

	useEffect(() => {
		if (!open) return;
		void loadStatus();
	}, [open, loadStatus]);

	useEffect(() => {
		if (!open || !connected || composeOpen) return;
		void loadList();
	}, [open, connected, composeOpen, loadList]);

	// Pull latest from the provider when the user returns to this tab/window.
	useEffect(() => {
		if (!open || !connected || composeOpen) return;
		const refresh = () => {
			if (document.visibilityState === "visible") void loadList();
		};
		document.addEventListener("visibilitychange", refresh);
		window.addEventListener("focus", refresh);
		return () => {
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("focus", refresh);
		};
	}, [open, connected, composeOpen, loadList]);

	useEffect(() => {
		setSearchQuery("");
		setCheckedIds(new Set());
		setPage(1);
	}, [selectedFolder.id, composeOpen]);

	const filteredItems = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return items;
		return items.filter((item) => {
			const haystack = [item.subject, item.from, item.snippet]
				.join(" ")
				.toLowerCase();
			return haystack.includes(q);
		});
	}, [items, searchQuery]);

	const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);

	useEffect(() => {
		setPage(1);
	}, [searchQuery]);

	useEffect(() => {
		if (page > totalPages) setPage(totalPages);
	}, [page, totalPages]);

	const pageItems = useMemo(() => {
		const start = (safePage - 1) * PAGE_SIZE;
		return filteredItems.slice(start, start + PAGE_SIZE);
	}, [filteredItems, safePage]);

	const handlePageChange = useCallback((next: number) => {
		setPage(next);
		setCheckedIds(new Set());
		listScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
	}, []);

	const runMessageAction = useCallback(
		async (
			id: string,
			action: MessageAction,
			options?: { silent?: boolean },
		): Promise<boolean> => {
			setBusyId(id);
			setBusyAction(action);
			try {
				const res = await fetch(
					`/api/gmail/messages/${encodeURIComponent(id)}`,
					{
						method: "PATCH",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ action }),
					},
				);
				const data = await res.json();
				if (!res.ok) {
					throw new Error(data.error || "Action failed");
				}
				return true;
			} catch (err) {
				if (!options?.silent) {
					toast({
						title: "Could not update message",
						description:
							err instanceof Error
								? err.message
								: "Try again, or reconnect Gmail in Settings.",
						variant: "destructive",
					});
				}
				return false;
			} finally {
				setBusyId(null);
				setBusyAction(null);
			}
		},
		[toast],
	);

	const removeFromList = useCallback((id: string) => {
		setItems((prev) => prev.filter((item) => item.id !== id));
		setSelectedId((current) => (current === id ? null : current));
		setDetail((current) => (current?.id === id ? null : current));
		setCheckedIds((prev) => {
			if (!prev.has(id)) return prev;
			const next = new Set(prev);
			next.delete(id);
			return next;
		});
	}, []);

	const removeManyFromList = useCallback((ids: string[]) => {
		const remove = new Set(ids);
		setItems((prev) => prev.filter((item) => !remove.has(item.id)));
		setSelectedId((current) =>
			current && remove.has(current) ? null : current,
		);
		setDetail((current) =>
			current && remove.has(current.id) ? null : current,
		);
		setCheckedIds(new Set());
	}, []);

	const showUndoToast = useCallback(
		(title: string, undoAction: MessageAction, id: string) => {
			toast({
				title,
				action: (
					<ToastAction
						altText="Undo"
						onClick={() => {
							void (async () => {
								const ok = await runMessageAction(id, undoAction, {
									silent: true,
								});
								if (ok) void loadList();
							})();
						}}
					>
						Undo
					</ToastAction>
				),
			});
		},
		[loadList, runMessageAction, toast],
	);

	const handleMoveToFolder = useCallback(
		async (messageIds: string[], folder: MailFolder) => {
			const ids = [...new Set(messageIds.filter(Boolean))];
			if (ids.length === 0) return;
			if (
				folder.id === selectedFolder.id &&
				folder.kind === selectedFolder.kind
			) {
				return;
			}
			if (!folderAcceptsMailDrop(folder)) {
				toast({
					title: "Cannot move here",
					description: "Messages cannot be moved into Drafts or Sent.",
					variant: "destructive",
				});
				return;
			}
			setBusyId(ids[0]);
			setBusyAction("move");
			try {
				const results = await Promise.all(
					ids.map(async (id) => {
						const res = await fetch(
							`/api/gmail/messages/${encodeURIComponent(id)}`,
							{
								method: "PATCH",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({
									action: "move",
									folderId: folder.id,
									folderKind: folder.kind,
									folderName: folder.name,
									sourceFolderId: selectedFolder.id,
									sourceFolderKind: selectedFolder.kind,
								}),
							},
						);
						if (!res.ok) {
							const data = await res.json().catch(() => ({}));
							throw new Error(
								typeof data.error === "string" ? data.error : "Move failed",
							);
						}
						return id;
					}),
				);
				if (moveRemovesFromCurrentFolder(selectedFolder, folder)) {
					removeManyFromList(results);
				} else {
					void loadList();
				}
				toast({
					title:
						results.length === 1
							? `Moved to ${folder.name}`
							: `Moved ${results.length} to ${folder.name}`,
				});
			} catch (err) {
				toast({
					title: "Could not move message",
					description: toUserFacingErrorMessage(
						err,
						"Try again, or reconnect Gmail in Settings.",
					),
					variant: "destructive",
				});
			} finally {
				setBusyId(null);
				setBusyAction(null);
			}
		},
		[loadList, removeManyFromList, selectedFolder, toast],
	);

	const handleArchive = useCallback(
		async (id: string) => {
			const ok = await runMessageAction(id, "archive");
			if (!ok) return;
			removeFromList(id);
			showUndoToast("Archived", "unarchive", id);
		},
		[removeFromList, runMessageAction, showUndoToast],
	);

	const handleUnarchive = useCallback(
		async (id: string) => {
			const ok = await runMessageAction(id, "unarchive");
			if (!ok) return;
			removeFromList(id);
			showUndoToast("Moved to inbox", "archive", id);
		},
		[removeFromList, runMessageAction, showUndoToast],
	);

	const handleTrash = useCallback(
		async (id: string) => {
			const ok = await runMessageAction(id, "trash");
			if (!ok) return;
			removeFromList(id);
			showUndoToast("Moved to trash", "untrash", id);
		},
		[removeFromList, runMessageAction, showUndoToast],
	);

	const handleToggleRead = useCallback(
		async (id: string, currentlyUnread: boolean) => {
			const action: MessageAction = currentlyUnread ? "markRead" : "markUnread";
			const ok = await runMessageAction(id, action);
			if (!ok) return;
			setItems((prev) =>
				prev.map((item) =>
					item.id === id ? { ...item, unread: !currentlyUnread } : item,
				),
			);
			setDetail((current) =>
				current?.id === id ? { ...current, unread: !currentlyUnread } : current,
			);
		},
		[runMessageAction],
	);

	const handleToggleFlag = useCallback(
		async (id: string, currentlyFlagged: boolean) => {
			const action: MessageAction = currentlyFlagged ? "unflag" : "flag";
			const ok = await runMessageAction(id, action);
			if (!ok) return;
			if (currentlyFlagged && selectedFolder.kind === "starred") {
				removeFromList(id);
				return;
			}
			setItems((prev) =>
				prev.map((item) =>
					item.id === id ? { ...item, flagged: !currentlyFlagged } : item,
				),
			);
			setDetail((current) =>
				current?.id === id
					? { ...current, flagged: !currentlyFlagged }
					: current,
			);
		},
		[removeFromList, runMessageAction, selectedFolder.kind],
	);

	const handleTogglePin = useCallback(
		async (id: string, currentlyPinned: boolean) => {
			const action: MessageAction = currentlyPinned ? "unpin" : "pin";
			const ok = await runMessageAction(id, action);
			if (!ok) return;
			setItems((prev) => {
				const next = prev.map((item) =>
					item.id === id ? { ...item, pinned: !currentlyPinned } : item,
				);
				next.sort(
					(a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)),
				);
				return next;
			});
			setDetail((current) =>
				current?.id === id
					? { ...current, pinned: !currentlyPinned }
					: current,
			);
		},
		[runMessageAction],
	);

	const handlePrint = useCallback(
		async (id: string) => {
			if (detail?.id === id) {
				printMailMessage(detail);
				return;
			}
			try {
				const res = await fetch(
					`/api/gmail/messages/${encodeURIComponent(id)}`,
				);
				const data = await res.json();
				if (!res.ok) throw new Error(data.error || "Failed to load message");
				printMailMessage(data.message as GmailMessageDetailView);
			} catch {
				toast({
					title: "Could not print message",
					description: "Try opening the message first, then print again.",
					variant: "destructive",
				});
			}
		},
		[detail, toast],
	);

	const handleCreateMeeting = useCallback(() => {
		if (!detail) return;
		const slot = nextMeetingSlot();
		const fromAddr = replyAddress(detail.from);
		setComposeDraft({
			kind: "meeting",
			to: fromAddr,
			cc: withoutEmails(
				uniqueEmails(detail.to, detail.cc),
				email,
				fromAddr,
			),
			subject: detail.subject === "(No subject)" ? "" : detail.subject || "",
			body: detail.bodyText || "",
			meetingStartDate: slot.startDate,
			meetingStartTime: slot.startTime,
			meetingEndTime: slot.endTime,
			location: "",
		});
		setSelectedId(null);
		setDetail(null);
		setComposeOpen(true);
	}, [detail, email]);

	const toggleChecked = useCallback((id: string) => {
		setCheckedIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	}, []);

	const toggleAllChecked = useCallback(
		(checked: boolean) => {
			if (!checked) {
				setCheckedIds(new Set());
				return;
			}
			setCheckedIds(new Set(pageItems.map((item) => item.id)));
		},
		[pageItems],
	);

	const handleBulkAction = useCallback(
		async (
			action: "archive" | "unarchive" | "trash" | "markRead" | "markUnread",
		) => {
			const ids = [...checkedIds];
			if (ids.length === 0) return;
			setBulkBusy(true);
			try {
				const results = await Promise.all(
					ids.map((id) => runMessageAction(id, action, { silent: true })),
				);
				const okCount = results.filter(Boolean).length;
				if (okCount === 0) {
					toast({
						title: "Could not update messages",
						description: "Try again, or reconnect Gmail in Settings.",
						variant: "destructive",
					});
					return;
				}
				if (
					action === "archive" ||
					action === "unarchive" ||
					action === "trash"
				) {
					removeManyFromList(ids.filter((_, i) => results[i]));
					toast({
						title:
							action === "archive"
								? `Archived ${okCount} message${okCount === 1 ? "" : "s"}`
								: action === "unarchive"
									? `Moved ${okCount} to inbox`
									: `Moved ${okCount} to trash`,
					});
				} else {
					const unread = action === "markUnread";
					setItems((prev) =>
						prev.map((item) =>
							checkedIds.has(item.id) ? { ...item, unread } : item,
						),
					);
					setCheckedIds(new Set());
					toast({
						title: unread
							? `Marked ${okCount} as unread`
							: `Marked ${okCount} as read`,
					});
				}
			} finally {
				setBulkBusy(false);
			}
		},
		[checkedIds, removeManyFromList, runMessageAction, toast],
	);

	const openMessage = async (id: string) => {
		setDetailLoading(true);
		try {
			const res = await fetch(`/api/gmail/messages/${encodeURIComponent(id)}`);
			const data = await res.json();
			if (!res.ok) throw new Error(data.error);
			const message = data.message as GmailMessageDetailView;

			if (selectedFolder.kind === "drafts") {
				setComposeDraft({
					to: recipientEmails(message.to),
					cc: recipientEmails(message.cc),
					subject:
						message.subject === "(No subject)" ? "" : message.subject || "",
					body: message.bodyText || "",
					existingDraftId: message.id,
				});
				setSelectedId(null);
				setDetail(null);
				setComposeOpen(true);
				return;
			}

			setSelectedId(id);
			setDetail(message);
			if (message.unread) {
				void runMessageAction(id, "markRead", { silent: true }).then((ok) => {
					if (!ok) return;
					setItems((prev) =>
						prev.map((item) =>
							item.id === id ? { ...item, unread: false } : item,
						),
					);
					setDetail((current) =>
						current?.id === id ? { ...current, unread: false } : current,
					);
				});
			}
		} catch {
			setDetail(null);
		} finally {
			setDetailLoading(false);
		}
	};

	const startReply = useCallback(() => {
		if (!detail) return;
		const refs = [detail.references, detail.messageIdHeader]
			.filter(Boolean)
			.join(" ")
			.trim();
		setComposeDraft({
			to: replyAddress(detail.from),
			subject: replySubject(detail.subject),
			body: "",
			quotedMessage: {
				from: detail.from,
				to: detail.to,
				cc: detail.cc,
				subject: detail.subject,
				date: detail.date,
				bodyText: detail.bodyText,
			},
			quoteStyle: "gmail",
			quoteKind: "reply",
			threadId: detail.threadId,
			inReplyTo: detail.messageIdHeader,
			references: refs || detail.messageIdHeader,
		});
		setSelectedId(null);
		setDetail(null);
		setComposeOpen(true);
	}, [detail]);

	const startReplyAll = useCallback(() => {
		if (!detail) return;
		const fromAddr = replyAddress(detail.from);
		const refs = [detail.references, detail.messageIdHeader]
			.filter(Boolean)
			.join(" ")
			.trim();
		setComposeDraft({
			to: fromAddr,
			cc: withoutEmails(
				uniqueEmails(detail.to, detail.cc),
				email,
				fromAddr,
			),
			subject: replySubject(detail.subject),
			body: "",
			quotedMessage: {
				from: detail.from,
				to: detail.to,
				cc: detail.cc,
				subject: detail.subject,
				date: detail.date,
				bodyText: detail.bodyText,
			},
			quoteStyle: "gmail",
			quoteKind: "reply",
			threadId: detail.threadId,
			inReplyTo: detail.messageIdHeader,
			references: refs || detail.messageIdHeader,
		});
		setSelectedId(null);
		setDetail(null);
		setComposeOpen(true);
	}, [detail, email]);

	const startForward = useCallback(() => {
		if (!detail) return;
		setComposeDraft({
			to: "",
			subject: forwardSubject(detail.subject),
			body: "",
			quotedMessage: {
				from: detail.from,
				to: detail.to,
				cc: detail.cc,
				subject: detail.subject,
				date: detail.date,
				bodyText: detail.bodyText,
			},
			quoteStyle: "gmail",
			quoteKind: "forward",
		});
		setSelectedId(null);
		setDetail(null);
		setComposeOpen(true);
	}, [detail]);

	const startForwardAsAttachment = useCallback(() => {
		if (!detail) return;
		const attachment = buildForwardEml(detail);
		setComposeDraft({
			to: "",
			subject: forwardSubject(detail.subject),
			body: "Please see the attached message.\n",
			attachments: [attachment],
		});
		setSelectedId(null);
		setDetail(null);
		setComposeOpen(true);
	}, [detail]);

	const showingDetail =
		Boolean(detail || selectedId) &&
		!composeOpen &&
		selectedFolder.kind !== "drafts";
	const inboxBulk = folderSupportsInboxBulkActions(selectedFolder);
	const isArchiveFolder = selectedFolder.kind === "archive";

	return (
		<Sheet open={open} onOpenChange={onOpenChange} modal={false}>
			<SheetContent
				side="right"
				showOverlay={false}
				onInteractOutside={(e) => e.preventDefault()}
				className={cn(
					"flex w-full flex-col gap-0 overflow-visible border-0 bg-transparent p-0 shadow-none backdrop-blur-none",
					"sm:max-w-[40rem]",
					"inset-y-auto! top-4! right-4! bottom-4! h-[calc(100vh-2rem)]! max-h-none!",
					"transition-none! duration-200! ease-out!",
					"data-[state=open]:duration-200! data-[state=closed]:duration-200!",
					"data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right",
					"pointer-events-auto",
				)}
				showCloseButton={false}
			>
				<div
					className="glass-card-frosted relative flex h-full w-full flex-col overflow-hidden rounded-2xl"
					style={{ background: "rgba(255, 255, 255, 0.92)" }}
				>
					<div className="glass-card-cap rounded-t-2xl!" />
					<SheetTitle className="sr-only">Mail</SheetTitle>

					<div className="mt-4 flex shrink-0 items-center justify-between gap-2 px-4 pb-3 pt-1">
						<div className="flex min-w-0 items-center gap-3">
							<SheetHeaderIcon>
								<Mail className="h-5 w-5 text-[#0f5384]" />
							</SheetHeaderIcon>
							<div className="min-w-0">
								<h2 className="text-lg font-semibold sidebar-gradient-text">
									Mail
								</h2>
								{email ? (
									<p className="truncate text-xs text-slate-500">{email}</p>
								) : (
									<p className="text-xs text-slate-500">Gmail in CAALM</p>
								)}
							</div>
						</div>
						<div className="flex shrink-0 items-center gap-1">
							{connected && !composeOpen && !showingDetail ? (
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
									aria-label="Refresh"
									disabled={listLoading}
									onClick={() => void loadList()}
								>
									<RefreshCw
										className={cn("h-4 w-4", listLoading && "animate-spin")}
									/>
								</Button>
							) : null}
							{connected ? (
								<GmailActionTooltip label="Settings">
									<Button
										type="button"
										variant="ghost"
										size="icon"
										className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
										aria-label="Mail settings"
										onClick={() => setMailSettingsOpen(true)}
									>
										<Settings className="h-4 w-4" />
									</Button>
								</GmailActionTooltip>
							) : null}
							<Button
								type="button"
								variant="ghost"
								size="icon"
								className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-slate-100 hover:text-slate-700"
								aria-label="Close mail panel"
								onClick={() => onOpenChange(false)}
							>
								<PanelRightClose className="h-4 w-4" />
							</Button>
						</div>
					</div>

					<div className="flex min-h-0 flex-1 flex-col">
						<div className="relative flex min-h-0 flex-1">
							{connected && !showingDetail ? (
								<MailFolderDrawer
									open={folderDrawerOpen}
									onOpenChange={setFolderDrawerOpen}
									provider="gmail"
									foldersUrl="/api/gmail/folders"
									accountEmail={email}
									selectedFolder={selectedFolder}
									composeActive={composeOpen}
									onCompose={() => {
										setComposeOpen(true);
										setSelectedId(null);
										setDetail(null);
									}}
									onSelectFolder={(folder) => {
										setSelectedFolder(folder);
										setComposeOpen(false);
										setComposeDraft(null);
										setSelectedId(null);
										setDetail(null);
										setSearchQuery("");
									}}
									onDropMessage={(messageIds, folder) => {
										void handleMoveToFolder(messageIds, folder);
									}}
								/>
							) : null}

							<div
								ref={listScrollRef}
								className={cn(
									"min-h-0 flex-1 overflow-y-auto px-4",
									composeOpen ? "pb-4" : "pb-3",
								)}
							>
								{statusLoading ? (
									<div className="flex flex-col items-center justify-center gap-2 py-16 text-slate-600">
										<Loader2 className="h-5 w-5 animate-spin" />
										<p className="text-sm">Checking Gmail…</p>
									</div>
								) : statusError ? (
									<div className="rounded-xl border border-red/20 bg-red/5 px-4 py-6 text-center">
										<p className="text-sm text-red">{statusError}</p>
									</div>
								) : !connected ? (
									<div className="flex flex-col items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-5 py-10 text-center">
										<div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0f5384]/10">
											<Mail className="h-5 w-5 text-[#0f5384]" />
										</div>
										<div className="space-y-1">
											<p className="text-sm font-medium text-slate-700">
												Connect Gmail
											</p>
											<p className="text-xs text-slate-500 max-w-[240px]">
												Link your account in Settings to read and send mail
												without leaving CAALM.
											</p>
										</div>
										<Button
											asChild
											className="primary-btn px-3 sm:px-4 cursor-pointer"
										>
											<Link href="/settings/billing?tab=integrations">
												<Mail className="h-4 w-4" />
												Open Integrations
											</Link>
										</Button>
									</div>
								) : composeOpen ? (
									<GmailComposeForm
										fromEmail={email}
										initialDraft={composeDraft}
										activeSignatureHtml={mailboxSignatureHtml}
										activeSignatureFields={mailboxSignatureFields}
										signatureOrgName={orgName}
										onOpenSignatureManage={() => setMailSettingsOpen(true)}
										attachmentWarnMissing={
											mailPrefs?.attachmentWarnMissing ?? true
										}
										onSent={() => {
											const draftId = composeDraft?.existingDraftId;
											setComposeDraft(null);
											setComposeOpen(false);
											setSelectedFolder(defaultInboxFolder("gmail"));
											void loadList();
											if (draftId) {
												void runMessageAction(draftId, "trash", {
													silent: true,
												});
											}
										}}
										onDraftSaved={() => {
											setComposeDraft(null);
											setComposeOpen(false);
											setSelectedFolder({
												id: "DRAFT",
												kind: "drafts",
												name: "Drafts",
											});
										}}
									/>
								) : showingDetail ? (
									<GmailMessageView
										loading={detailLoading}
										message={detail}
										providerLabel="Gmail"
										busyAction={
											detail && busyId === detail.id ? busyAction : null
										}
										onBack={() => {
											setSelectedId(null);
											setDetail(null);
										}}
										onArchive={
											detail
												? isArchiveFolder
													? () => void handleUnarchive(detail.id)
													: () => void handleArchive(detail.id)
												: undefined
										}
										onTrash={
											detail ? () => void handleTrash(detail.id) : undefined
										}
										onToggleRead={
											detail
												? () =>
														void handleToggleRead(
															detail.id,
															Boolean(detail.unread),
														)
												: undefined
										}
										onToggleFlag={
											detail
												? () =>
														void handleToggleFlag(
															detail.id,
															Boolean(detail.flagged),
														)
												: undefined
										}
										onTogglePin={
											detail
												? () =>
														void handleTogglePin(
															detail.id,
															Boolean(detail.pinned),
														)
												: undefined
										}
										onReply={detail ? startReply : undefined}
										onReplyAll={detail ? startReplyAll : undefined}
										onForward={detail ? startForward : undefined}
										onCreateMeeting={
											detail ? handleCreateMeeting : undefined
										}
										onForwardAsAttachment={
											detail ? startForwardAsAttachment : undefined
										}
									/>
								) : (
									<div className="flex min-w-0 flex-col gap-3">
										<SearchField
											value={searchQuery}
											onChange={(e) => setSearchQuery(e.target.value)}
											placeholder={folderSearchPlaceholder(selectedFolder)}
											aria-label={`Search ${selectedFolder.name}`}
											containerClassName="w-full bg-white/80"
										/>
										{inboxBulk && checkedIds.size > 0 ? (
											<div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
												<p className="text-xs font-medium text-slate-700">
													{checkedIds.size} selected
												</p>
												<div className="flex items-center gap-0.5">
													<GmailActionTooltip
														label={
															isArchiveFolder
																? "Move selected to inbox"
																: "Archive selected"
														}
													>
														<Button
															type="button"
															variant="ghost"
															size="icon"
															className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-white hover:text-slate-700"
															aria-label={
																isArchiveFolder
																	? "Move selected to inbox"
																	: "Archive selected"
															}
															disabled={bulkBusy}
															onClick={() =>
																void handleBulkAction(
																	isArchiveFolder ? "unarchive" : "archive",
																)
															}
														>
															{bulkBusy ? (
																<Loader2 className="h-4 w-4 animate-spin" />
															) : isArchiveFolder ? (
																<Inbox className="h-4 w-4" />
															) : (
																<Archive className="h-4 w-4" />
															)}
														</Button>
													</GmailActionTooltip>
													<GmailActionTooltip label="Mark selected as read">
														<Button
															type="button"
															variant="ghost"
															size="icon"
															className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-white hover:text-slate-700"
															aria-label="Mark selected as read"
															disabled={bulkBusy}
															onClick={() => void handleBulkAction("markRead")}
														>
															<MailOpen className="h-4 w-4" />
														</Button>
													</GmailActionTooltip>
													<GmailActionTooltip label="Mark selected as unread">
														<Button
															type="button"
															variant="ghost"
															size="icon"
															className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-white hover:text-slate-700"
															aria-label="Mark selected as unread"
															disabled={bulkBusy}
															onClick={() =>
																void handleBulkAction("markUnread")
															}
														>
															<Mail className="h-4 w-4" />
														</Button>
													</GmailActionTooltip>
													<GmailActionTooltip label="Delete selected">
														<Button
															type="button"
															variant="ghost"
															size="icon"
															className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-red/10 hover:text-red"
															aria-label="Delete selected"
															disabled={bulkBusy}
															onClick={() => void handleBulkAction("trash")}
														>
															<Trash2 className="h-4 w-4" />
														</Button>
													</GmailActionTooltip>
													<GmailActionTooltip label="Clear selection">
														<Button
															type="button"
															variant="ghost"
															size="icon"
															className="h-8 w-8 cursor-pointer text-slate-500 hover:bg-white hover:text-slate-700"
															aria-label="Clear selection"
															disabled={bulkBusy}
															onClick={() => setCheckedIds(new Set())}
														>
															<X className="h-4 w-4" />
														</Button>
													</GmailActionTooltip>
												</div>
											</div>
										) : null}
										<GmailMessageList
											items={pageItems}
											loading={listLoading}
											selectedId={selectedId}
											onSelect={(id) => void openMessage(id)}
											variant={
												selectedFolder.kind === "drafts"
													? "drafts"
													: isArchiveFolder
														? "archive"
														: "inbox"
											}
											busyId={busyId}
											busyAction={busyAction}
											enableFolderDrag
											onArchive={
												selectedFolder.kind === "inbox"
													? (id) => void handleArchive(id)
													: isArchiveFolder
														? (id) => void handleUnarchive(id)
														: undefined
											}
											onTrash={(id) => void handleTrash(id)}
											onToggleRead={
												inboxBulk
													? (id, unread) =>
															void handleToggleRead(id, unread)
													: undefined
											}
											onToggleFlag={
												selectedFolder.kind !== "drafts"
													? (id, flagged) =>
															void handleToggleFlag(id, flagged)
													: undefined
											}
											onTogglePin={
												selectedFolder.kind !== "drafts"
													? (id, pinned) => void handleTogglePin(id, pinned)
													: undefined
											}
											onPrint={
												inboxBulk ? (id) => void handlePrint(id) : undefined
											}
											checkedIds={inboxBulk ? checkedIds : undefined}
											onToggleChecked={
												inboxBulk ? toggleChecked : undefined
											}
											onToggleAllChecked={
												inboxBulk ? toggleAllChecked : undefined
											}
											emptyLabel={folderEmptyLabel(
												selectedFolder,
												Boolean(searchQuery.trim()),
											)}
										/>
									</div>
								)}
							</div>
						</div>

						{connected &&
						!showingDetail &&
						!composeOpen &&
						!listLoading &&
						filteredItems.length > 0 ? (
							<div className="shrink-0 border-t border-slate-200/80 bg-white/90 px-4 py-2 backdrop-blur-md">
								<PageIndex
									page={safePage}
									totalItems={filteredItems.length}
									pageSize={PAGE_SIZE}
									onPageChange={handlePageChange}
									showRange
									itemLabel={
										selectedFolder.kind === "drafts" ? "drafts" : "messages"
									}
									className="mx-0 my-0 sm:mx-0"
									aria-label="Mail pagination"
								/>
							</div>
						) : null}
					</div>
					{connected ? (
						<>
							<MailboxSignatureManager
								ref={signatureManagerRef}
								presentation="headless"
								signatureUrl="/api/gmail/signature"
								orgLogoUrl={orgLogoUrl}
								orgLogoAlt={orgLogoAlt}
								orgName={orgName}
								mailboxEmail={email}
								showSetupBanner={false}
								onOpenSettingsRequest={() => setMailSettingsOpen(true)}
								onActiveSignatureChange={({ html, fields }) => {
									setMailboxSignatureHtml(html);
									setMailboxSignatureFields(fields);
								}}
							/>
							<MailSettingsDialog
								open={mailSettingsOpen}
								onOpenChange={setMailSettingsOpen}
								provider="gmail"
								orgLogoUrl={orgLogoUrl}
								orgLogoAlt={orgLogoAlt}
								orgName={orgName}
								mailboxEmail={email}
								onPreferencesSaved={setMailPrefs}
								onActiveSignatureChange={({ html, fields }) => {
									setMailboxSignatureHtml(html);
									setMailboxSignatureFields(fields);
								}}
							/>
						</>
					) : null}
				</div>
			</SheetContent>
		</Sheet>
	);
}