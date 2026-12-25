/** Well-known mailbox locations (IMAP SPECIAL-USE / provider equivalents). */

export type MailFolderKind =
	| "inbox"
	| "drafts"
	| "sent"
	| "archive"
	| "junk"
	| "deleted"
	| "starred"
	| "custom";

export interface MailFolder {
	id: string;
	kind: MailFolderKind;
	/** User-visible label (Outlook-style names on Microsoft, Gmail names on Google). */
	name: string;
	parentId?: string;
	/** Total number of items/messages in the folder, when provided by the mail service. */
	itemCount?: number;
}

export interface MailFolderTreeSection {
	/** Account email shown in the expandable account row. */
	accountEmail: string;
	systemFolders: MailFolder[];
	customFolders: MailFolder[];
}

export const OUTLOOK_SYSTEM_FOLDER_ORDER: {
	kind: MailFolderKind;
	wellKnownId: string;
	displayName: string;
}[] = [
	{ kind: "inbox", wellKnownId: "inbox", displayName: "Inbox" },
	{ kind: "drafts", wellKnownId: "drafts", displayName: "Drafts" },
	{ kind: "sent", wellKnownId: "sentitems", displayName: "Sent Items" },
	{ kind: "archive", wellKnownId: "archive", displayName: "Archive" },
	{ kind: "junk", wellKnownId: "junkemail", displayName: "Junk Email" },
	{ kind: "deleted", wellKnownId: "deleteditems", displayName: "Trash" },
];

export const GMAIL_SYSTEM_FOLDER_ORDER: {
	kind: MailFolderKind;
	labelId: string;
	displayName: string;
}[] = [
	{ kind: "inbox", labelId: "INBOX", displayName: "Inbox" },
	{ kind: "drafts", labelId: "DRAFT", displayName: "Drafts" },
	{ kind: "sent", labelId: "SENT", displayName: "Sent" },
	{ kind: "starred", labelId: "STARRED", displayName: "Starred" },
	/** Synthetic: Gmail has no Archive label; list uses a search query instead. */
	{ kind: "archive", labelId: "ARCHIVE", displayName: "Archive" },
	{ kind: "junk", labelId: "SPAM", displayName: "Spam" },
	{ kind: "deleted", labelId: "TRASH", displayName: "Trash" },
];

/** Outlook category name used for CAALM pin sync. */
export const OUTLOOK_PINNED_CATEGORY = "Pinned";

export function defaultInboxFolder(provider: "gmail" | "outlook"): MailFolder {
	if (provider === "gmail") {
		return { id: "INBOX", kind: "inbox", name: "Inbox" };
	}
	return { id: "inbox", kind: "inbox", name: "Inbox" };
}

export function folderSearchPlaceholder(folder: MailFolder): string {
	if (folder.kind === "drafts") return "Search drafts…";
	if (folder.kind === "sent") return "Search sent mail…";
	if (folder.kind === "junk") return "Search junk…";
	if (folder.kind === "deleted") return "Search trash…";
	if (folder.kind === "archive") return "Search archive…";
	if (folder.kind === "starred") return "Search starred mail…";
	if (folder.kind === "custom") return `Search ${folder.name}…`;
	return "Search inbox…";
}

export function folderEmptyLabel(folder: MailFolder, hasSearch: boolean): string {
	if (hasSearch) return "No messages match your search";
	if (folder.kind === "drafts") return "No drafts yet";
	if (folder.kind === "sent") return "No sent mail yet";
	if (folder.kind === "junk") return "Junk folder is empty";
	if (folder.kind === "deleted") return "Trash is empty";
	if (folder.kind === "archive") return "Archive is empty";
	if (folder.kind === "starred") return "No starred mail";
	if (folder.kind === "custom") return `${folder.name} is empty`;
	return "Inbox is empty";
}

/** Inbox and archive bulk tools (selection bar; archive uses unarchive). */
export function folderSupportsInboxBulkActions(folder: MailFolder): boolean {
	return folder.kind === "inbox" || folder.kind === "archive";
}