import type { MailFolder, MailFolderKind } from "@/lib/mail/folders";

/** HTML5 drag payload type for mail list → folder drawer drops. */
export const MAIL_MESSAGE_DRAG_TYPE = "application/x-caalm-mail-message";

export type MailMessageDragPayload = {
	/** Prefer this; always non-empty when parse succeeds. */
	messageIds: string[];
};

/** CAALM-styled drag ghost: "1 Item" / "N Items" (brand blue pill). */
export function setMailItemCountDragPreview(
	dataTransfer: DataTransfer,
	count: number,
): () => void {
	const safeCount = Math.max(1, count);
	const el = document.createElement("div");
	el.textContent = safeCount === 1 ? "1 Item" : `${safeCount} Items`;
	el.setAttribute("aria-hidden", "true");
	Object.assign(el.style, {
		position: "fixed",
		top: "-9999px",
		left: "-9999px",
		padding: "6px 10px",
		borderRadius: "6px",
		background: "#0f5384",
		color: "#ffffff",
		font: "600 12px Poppins, system-ui, sans-serif",
		letterSpacing: "0.01em",
		boxShadow: "0 2px 8px rgb(15 83 132 / 0.28)",
		pointerEvents: "none",
		whiteSpace: "nowrap",
		zIndex: "99999",
	});
	document.body.appendChild(el);
	dataTransfer.setDragImage(el, 16, 12);
	return () => {
		el.remove();
	};
}

export function folderAcceptsMailDrop(folder: MailFolder): boolean {
	return folder.kind !== "drafts" && folder.kind !== "sent";
}

/** Whether a successful move should remove the message from the current list. */
export function moveRemovesFromCurrentFolder(
	source: Pick<MailFolder, "kind">,
	destination: Pick<MailFolder, "kind">,
): boolean {
	if (source.kind === destination.kind && source.kind !== "custom") {
		return false;
	}
	// Starred is a label add; the message usually stays in the current folder.
	if (destination.kind === "starred") return false;
	return true;
}

export type GmailMovePlan =
	| { type: "trash" }
	| { type: "untrash" }
	| { type: "modify"; addLabelIds: string[]; removeLabelIds: string[] };

/**
 * Maps a folder drop to Gmail label / trash operations.
 * shortcut: does not remove every prior user label, upgrade when multi-label move UX is needed.
 */
export function planGmailMove(
	destination: Pick<MailFolder, "id" | "kind">,
	source?: Pick<MailFolder, "id" | "kind">,
): GmailMovePlan {
	const removeLabelIds: string[] = [];
	const addLabelIds: string[] = [];

	if (source?.kind === "custom" && source.id && source.id !== destination.id) {
		removeLabelIds.push(source.id);
	}

	switch (destination.kind as MailFolderKind) {
		case "deleted":
			return { type: "trash" };
		case "junk":
			addLabelIds.push("SPAM");
			removeLabelIds.push("INBOX");
			return { type: "modify", addLabelIds, removeLabelIds };
		case "inbox":
			if (source?.kind === "deleted") return { type: "untrash" };
			addLabelIds.push("INBOX");
			removeLabelIds.push("SPAM");
			return { type: "modify", addLabelIds, removeLabelIds };
		case "starred":
			addLabelIds.push("STARRED");
			return { type: "modify", addLabelIds, removeLabelIds };
		case "archive":
			removeLabelIds.push("INBOX");
			return { type: "modify", addLabelIds, removeLabelIds };
		case "custom":
			addLabelIds.push(destination.id);
			removeLabelIds.push("INBOX");
			return { type: "modify", addLabelIds, removeLabelIds };
		case "drafts":
		case "sent":
			throw new Error("Cannot move messages into this folder");
		default: {
			const _exhaustive: never = destination.kind;
			throw new Error(`Unknown folder kind: ${_exhaustive}`);
		}
	}
}

export function parseMailMessageDragPayload(
	raw: string | undefined,
): MailMessageDragPayload | null {
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw) as {
			messageIds?: unknown;
			messageId?: unknown;
		};
		if (Array.isArray(parsed.messageIds)) {
			const messageIds = parsed.messageIds
				.filter((id): id is string => typeof id === "string" && id.trim() !== "")
				.map((id) => id.trim());
			if (messageIds.length > 0) return { messageIds };
		}
		if (typeof parsed.messageId === "string" && parsed.messageId.trim()) {
			return { messageIds: [parsed.messageId.trim()] };
		}
	} catch {
		return null;
	}
	return null;
}
