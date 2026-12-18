import {
	extractOutlookSignatureFromHtml,
	htmlToPlainText,
	outlookSignaturePresenceScore,
} from "@/lib/email/signature";
import { OUTLOOK_PINNED_CATEGORY } from "@/lib/mail/folders";

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

export interface OutlookMailSummary {
	id: string;
	threadId: string;
	subject: string;
	from: string;
	snippet: string;
	date: string;
	unread: boolean;
	flagged?: boolean;
	pinned?: boolean;
	hasAttachments?: boolean;
}

export interface OutlookMailDetail extends OutlookMailSummary {
	bodyText: string;
	bodyHtml: string;
	to: string;
	cc: string;
}

async function graphFetch<T>(
	accessToken: string,
	path: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(`${GRAPH_BASE}${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
			...(init?.headers || {}),
		},
	});

	if (!response.ok) {
		const error = await response.text();
		throw new Error(`Microsoft Graph mail error: ${error}`);
	}

	// sendMail / message send return 202 with an empty body; 204 has none either.
	if (response.status === 204 || response.status === 202) {
		return {} as T;
	}

	const text = await response.text();
	if (!text.trim()) {
		return {} as T;
	}

	return JSON.parse(text) as T;
}

function formatFrom(address?: {
	emailAddress?: { name?: string; address?: string };
}): string {
	const name = address?.emailAddress?.name?.trim();
	const email = address?.emailAddress?.address?.trim();
	if (name && email) return `${name} <${email}>`;
	return email || name || "";
}

function formatRecipients(
	recipients?: { emailAddress?: { name?: string; address?: string } }[],
): string {
	if (!recipients?.length) return "";
	return recipients
		.map((r) => formatFrom(r))
		.filter(Boolean)
		.join(", ");
}

interface GraphMessage {
	id: string;
	conversationId?: string;
	subject?: string;
	bodyPreview?: string;
	receivedDateTime?: string;
	isRead?: boolean;
	hasAttachments?: boolean;
	flag?: { flagStatus?: string };
	categories?: string[];
	from?: { emailAddress?: { name?: string; address?: string } };
	toRecipients?: { emailAddress?: { name?: string; address?: string } }[];
	ccRecipients?: { emailAddress?: { name?: string; address?: string } }[];
	body?: { contentType?: string; content?: string };
}

function toSummary(msg: GraphMessage): OutlookMailSummary {
	return {
		id: msg.id,
		threadId: msg.conversationId || msg.id,
		subject: msg.subject || "(No subject)",
		from: formatFrom(msg.from),
		snippet: msg.bodyPreview || "",
		date: msg.receivedDateTime || "",
		unread: msg.isRead === false,
		flagged: (msg.flag?.flagStatus || "").toLowerCase() === "flagged",
		pinned: (msg.categories || []).includes(OUTLOOK_PINNED_CATEGORY),
		hasAttachments: Boolean(msg.hasAttachments),
	};
}

const MAX_OUTLOOK_ATTACHMENT_CHECKS = 25;

async function resolveOutlookRealAttachments(
	accessToken: string,
	messages: OutlookMailSummary[],
): Promise<OutlookMailSummary[]> {
	// Microsoft Graph sets hasAttachments=true for inline images (such as signature logos).
	// Inspect attachment metadata only for flagged-true rows so inline-only emails do not show a paperclip.
	const candidates = messages
		.filter((m) => m.hasAttachments)
		.slice(0, MAX_OUTLOOK_ATTACHMENT_CHECKS);
	if (candidates.length === 0) return messages;

	const results = await Promise.allSettled(
		candidates.map((m) =>
			graphFetch<{ value?: { id?: string; isInline?: boolean }[] }>(
				accessToken,
				`/me/messages/${encodeURIComponent(m.id)}/attachments?$select=id,isInline&$top=25`,
			),
		),
	);
	const realById = new Map<string, boolean>();
	for (let i = 0; i < candidates.length; i += 1) {
		const res = results[i];
		if (res.status === "fulfilled") {
			realById.set(
				candidates[i].id,
				(res.value.value || []).some((att) => att.isInline !== true),
			);
		}
	}

	return messages.map((m) =>
		realById.has(m.id) ? { ...m, hasAttachments: realById.get(m.id) } : m,
	);
}

export async function listFolderMessages(
	accessToken: string,
	folderId: string,
	options?: { maxResults?: number },
): Promise<OutlookMailSummary[]> {
	const top = Math.min(Math.max(options?.maxResults ?? 50, 1), 100);
	const select =
		"id,conversationId,subject,bodyPreview,receivedDateTime,isRead,hasAttachments,flag,categories,from";
	const encodedFolder = encodeURIComponent(folderId);
	const data = await graphFetch<{ value?: GraphMessage[] }>(
		accessToken,
		`/me/mailFolders/${encodedFolder}/messages?$top=${top}&$orderby=receivedDateTime desc&$select=${select}`,
	);
	const summaries = (data.value || []).map(toSummary);
	return resolveOutlookRealAttachments(accessToken, summaries);
}

export async function listInboxMessages(
	accessToken: string,
	options?: { maxResults?: number },
): Promise<OutlookMailSummary[]> {
	return listFolderMessages(accessToken, "inbox", options);
}

export async function listArchivedMessages(
	accessToken: string,
	options?: { maxResults?: number },
): Promise<OutlookMailSummary[]> {
	return listFolderMessages(accessToken, "archive", options);
}

export interface OutlookMailFolder {
	id: string;
	displayName: string;
	parentFolderId?: string;
	childFolderCount?: number;
	totalItemCount?: number;
}

async function fetchMailFolderPages(
	accessToken: string,
	initialPath: string,
): Promise<OutlookMailFolder[]> {
	const pageFolders: OutlookMailFolder[] = [];
	let nextPath: string | null = initialPath;

	while (nextPath) {
		const data = await graphFetch<{
			value?: OutlookMailFolder[];
			"@odata.nextLink"?: string;
		}>(accessToken, nextPath);
		pageFolders.push(...(data.value || []));
		const nextLink = data["@odata.nextLink"];
		nextPath = nextLink ? nextLink.replace(GRAPH_BASE, "") : null;
	}

	return pageFolders;
}

const MAX_MAIL_FOLDER_DEPTH = 10;

export async function listMailFolders(
	accessToken: string,
): Promise<OutlookMailFolder[]> {
	const select = "id,displayName,parentFolderId,childFolderCount,totalItemCount";
	// Graph /me/mailFolders returns only top-level folders; walk childFolders for nested subfolders.
	const folders: OutlookMailFolder[] = [];
	const seenIds = new Set<string>();
	let currentLevel = await fetchMailFolderPages(
		accessToken,
		`/me/mailFolders?$top=100&$select=${select}`,
	);
	let depth = 0;

	while (currentLevel.length > 0 && depth < MAX_MAIL_FOLDER_DEPTH) {
		const parentsWithChildren: OutlookMailFolder[] = [];
		for (const folder of currentLevel) {
			if (!folder.id || seenIds.has(folder.id)) continue;
			seenIds.add(folder.id);
			folders.push(folder);
			if ((folder.childFolderCount ?? 0) > 0) {
				parentsWithChildren.push(folder);
			}
		}
		if (parentsWithChildren.length === 0) break;
		const childBatches = await Promise.all(
			parentsWithChildren.map((parent) =>
				fetchMailFolderPages(
					accessToken,
					`/me/mailFolders/${encodeURIComponent(parent.id)}/childFolders?$top=100&$select=${select}`,
				),
			),
		);
		currentLevel = childBatches.flat();
		depth += 1;
	}

	return folders;
}

export async function createMailFolder(
	accessToken: string,
	displayName: string,
): Promise<{ id: string; displayName: string }> {
	const trimmed = displayName.trim();
	if (!trimmed) {
		throw new Error("Folder name is required");
	}
	const created = await graphFetch<{ id: string; displayName?: string }>(
		accessToken,
		"/me/mailFolders",
		{
			method: "POST",
			body: JSON.stringify({ displayName: trimmed }),
		},
	);
	return { id: created.id, displayName: created.displayName || trimmed };
}

async function setOutlookPinned(
	accessToken: string,
	messageId: string,
	pinned: boolean,
): Promise<void> {
	const current = await graphFetch<GraphMessage>(
		accessToken,
		`/me/messages/${encodeURIComponent(messageId)}?$select=categories`,
	);
	const next = new Set(current.categories || []);
	if (pinned) next.add(OUTLOOK_PINNED_CATEGORY);
	else next.delete(OUTLOOK_PINNED_CATEGORY);
	await graphFetch(accessToken, `/me/messages/${encodeURIComponent(messageId)}`, {
		method: "PATCH",
		body: JSON.stringify({ categories: [...next] }),
	});
}

export async function getMessage(
	accessToken: string,
	messageId: string,
): Promise<OutlookMailDetail> {
	const select =
		"id,conversationId,subject,bodyPreview,receivedDateTime,isRead,flag,categories,from,toRecipients,ccRecipients,body";
	const msg = await graphFetch<GraphMessage>(
		accessToken,
		`/me/messages/${encodeURIComponent(messageId)}?$select=${select}`,
	);

	const contentType = (msg.body?.contentType || "").toLowerCase();
	const content = msg.body?.content || "";
	const isHtml = contentType === "html";

	return {
		...toSummary(msg),
		to: formatRecipients(msg.toRecipients),
		cc: formatRecipients(msg.ccRecipients),
		bodyHtml: isHtml ? content : "",
		// Keep list line breaks when HTML drafts reopen in compose.
		bodyText: isHtml ? htmlToPlainText(content) : content,
	};
}

export type OutlookMailAction =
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

async function moveMessage(
	accessToken: string,
	messageId: string,
	destinationId: string,
): Promise<void> {
	await graphFetch(
		accessToken,
		`/me/messages/${encodeURIComponent(messageId)}/move`,
		{
			method: "POST",
			body: JSON.stringify({ destinationId }),
		},
	);
}

export async function moveMessageToFolder(
	accessToken: string,
	messageId: string,
	destination: { id: string; kind: string },
): Promise<void> {
	if (destination.kind === "drafts" || destination.kind === "sent") {
		throw new Error("Cannot move messages into this folder");
	}
	await moveMessage(accessToken, messageId, destination.id);
}

export async function applyMessageAction(
	accessToken: string,
	messageId: string,
	action: OutlookMailAction,
): Promise<void> {
	switch (action) {
		case "archive":
			await moveMessage(accessToken, messageId, "archive");
			return;
		case "unarchive":
			await moveMessage(accessToken, messageId, "inbox");
			return;
		case "trash":
			await moveMessage(accessToken, messageId, "deleteditems");
			return;
		case "untrash":
			await moveMessage(accessToken, messageId, "inbox");
			return;
		case "markRead":
			await graphFetch(
				accessToken,
				`/me/messages/${encodeURIComponent(messageId)}`,
				{
					method: "PATCH",
					body: JSON.stringify({ isRead: true }),
				},
			);
			return;
		case "markUnread":
			await graphFetch(
				accessToken,
				`/me/messages/${encodeURIComponent(messageId)}`,
				{
					method: "PATCH",
					body: JSON.stringify({ isRead: false }),
				},
			);
			return;
		case "flag":
			await graphFetch(
				accessToken,
				`/me/messages/${encodeURIComponent(messageId)}`,
				{
					method: "PATCH",
					body: JSON.stringify({ flag: { flagStatus: "flagged" } }),
				},
			);
			return;
		case "unflag":
			await graphFetch(
				accessToken,
				`/me/messages/${encodeURIComponent(messageId)}`,
				{
					method: "PATCH",
					body: JSON.stringify({ flag: { flagStatus: "notFlagged" } }),
				},
			);
			return;
		case "pin":
			await setOutlookPinned(accessToken, messageId, true);
			return;
		case "unpin":
			await setOutlookPinned(accessToken, messageId, false);
			return;
		default: {
			const _exhaustive: never = action;
			throw new Error(`Unknown Outlook mail action: ${_exhaustive}`);
		}
	}
}

/** Pull a bare address from `Name <a@b.com>` or plain `a@b.com`. */
function extractEmailAddress(part: string): string | null {
	const trimmed = part.trim();
	if (!trimmed) return null;
	const angled = trimmed.match(/<([^>]+)>/);
	const candidate = (angled?.[1] || trimmed).trim();
	// Graph rejects display names and empty Cc arrays; only accept real addresses.
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) return null;
	return candidate;
}

function toRecipientsPayload(to: string) {
	return to
		.split(/[,;]/)
		.map(extractEmailAddress)
		.filter((address): address is string => Boolean(address))
		.map((address) => ({ emailAddress: { address } }));
}

export async function listDrafts(
	accessToken: string,
	options?: { maxResults?: number },
): Promise<OutlookMailSummary[]> {
	const top = Math.min(Math.max(options?.maxResults ?? 50, 1), 100);
	const select =
		"id,conversationId,subject,bodyPreview,receivedDateTime,isRead,hasAttachments,flag,from";
	const data = await graphFetch<{ value?: GraphMessage[] }>(
		accessToken,
		`/me/mailFolders/drafts/messages?$top=${top}&$orderby=receivedDateTime desc&$select=${select}`,
	);
	return (data.value || []).map(toSummary);
}

function bodyPayload(body: string, contentType: "text" | "html" = "text") {
	return {
		contentType: contentType === "html" ? "HTML" : "Text",
		content: body,
	};
}

export async function createDraft(
	accessToken: string,
	options: {
		to: string;
		cc?: string;
		subject: string;
		body: string;
		contentType?: "text" | "html";
	},
): Promise<{ draftId: string }> {
	const toRecipients = toRecipientsPayload(options.to);
	const ccParsed = options.cc?.trim()
		? toRecipientsPayload(options.cc)
		: [];
	const result = await graphFetch<{ id: string }>(
		accessToken,
		"/me/mailFolders/drafts/messages",
		{
			method: "POST",
			body: JSON.stringify({
				subject: options.subject,
				body: bodyPayload(options.body, options.contentType),
				...(toRecipients.length > 0 ? { toRecipients } : {}),
				...(ccParsed.length > 0 ? { ccRecipients: ccParsed } : {}),
			}),
		},
	);
	return { draftId: result.id };
}

function fileAttachmentsPayload(
	attachments:
		| {
				filename: string;
				mimeType: string;
				contentBase64: string;
		  }[]
		| undefined,
) {
	if (!attachments?.length) return undefined;
	return attachments
		.filter((a) => a.filename && a.contentBase64)
		.map((a) => ({
			"@odata.type": "#microsoft.graph.fileAttachment",
			name: a.filename,
			contentType: a.mimeType || "application/octet-stream",
			contentBytes: a.contentBase64.replace(/\s+/g, ""),
		}));
}

export async function sendMessage(
	accessToken: string,
	options: {
		to: string;
		cc?: string;
		subject: string;
		body: string;
		contentType?: "text" | "html";
		/** When set, create a reply draft from this message then send. */
		replyToMessageId?: string;
		attachments?: {
			filename: string;
			mimeType: string;
			contentBase64: string;
		}[];
	},
): Promise<{ id: string }> {
	const contentType = options.contentType ?? "text";
	const toRecipients = toRecipientsPayload(options.to);
	if (toRecipients.length === 0) {
		throw new Error("Add at least one valid To email address before sending.");
	}
	const ccParsed = options.cc?.trim()
		? toRecipientsPayload(options.cc)
		: [];
	const ccRecipients = ccParsed.length > 0 ? ccParsed : undefined;
	const attachments = fileAttachmentsPayload(options.attachments);

	if (options.replyToMessageId) {
		const draft = await graphFetch<{ id: string }>(
			accessToken,
			`/me/messages/${encodeURIComponent(options.replyToMessageId)}/createReply`,
			{ method: "POST" },
		);
		await graphFetch(
			accessToken,
			`/me/messages/${encodeURIComponent(draft.id)}`,
			{
				method: "PATCH",
				body: JSON.stringify({
					subject: options.subject,
					body: bodyPayload(options.body, contentType),
					toRecipients,
					...(ccRecipients ? { ccRecipients } : {}),
				}),
			},
		);
		if (attachments) {
			for (const attachment of attachments) {
				await graphFetch(
					accessToken,
					`/me/messages/${encodeURIComponent(draft.id)}/attachments`,
					{
						method: "POST",
						body: JSON.stringify(attachment),
					},
				);
			}
		}
		await graphFetch(
			accessToken,
			`/me/messages/${encodeURIComponent(draft.id)}/send`,
			{ method: "POST" },
		);
		return { id: draft.id };
	}

	await graphFetch(accessToken, "/me/sendMail", {
		method: "POST",
		body: JSON.stringify({
			message: {
				subject: options.subject,
				body: bodyPayload(options.body, contentType),
				toRecipients,
				...(ccRecipients ? { ccRecipients } : {}),
				...(attachments ? { attachments } : {}),
			},
			saveToSentItems: true,
		}),
	});
	return { id: "sent" };
}

/**
 * Graph has no signature endpoint. Infer the user's Outlook signature from
 * recent Sent Items (HTML + inline attachments), matching what Outlook appends.
 * Prefer messages that contain Classic/OWA signature markers, then self-sent.
 */
export async function fetchOutlookSignatureHtml(
	accessToken: string,
	mailboxEmail?: string | null,
): Promise<string | null> {
	const list = await fetch(
		`${GRAPH_BASE}/me/mailFolders/sentitems/messages?$top=40&$orderby=sentDateTime desc&$select=id,body,subject,from,hasAttachments`,
		{
			headers: {
				Authorization: `Bearer ${accessToken}`,
				Prefer: 'outlook.body-content-type="html", outlook.allow-unsafe-html',
			},
		},
	);
	if (!list.ok) {
		const error = await list.text();
		throw new Error(`Microsoft Graph mail error: ${error}`);
	}
	const data = (await list.json()) as {
		value?: {
			id?: string;
			body?: { content?: string };
			from?: { emailAddress?: { address?: string } };
			hasAttachments?: boolean;
		}[];
	};

	const mailbox = mailboxEmail?.trim().toLowerCase() || "";
	const messages = [...(data.value || [])];
	messages.sort((a, b) => {
		const aHtml = a.body?.content || "";
		const bHtml = b.body?.content || "";
		const scoreDiff =
			outlookSignaturePresenceScore(bHtml) -
			outlookSignaturePresenceScore(aHtml);
		if (scoreDiff !== 0) return scoreDiff;
		if (!mailbox) return 0;
		const aSelf =
			a.from?.emailAddress?.address?.toLowerCase() === mailbox ? 0 : 1;
		const bSelf =
			b.from?.emailAddress?.address?.toLowerCase() === mailbox ? 0 : 1;
		return aSelf - bSelf;
	});

	for (const msg of messages) {
		const id = msg.id;
		const html = msg.body?.content || "";
		if (!id || !html) continue;
		// Skip bodies with no signature markers when we still have marked ones left.
		if (
			outlookSignaturePresenceScore(html) === 0 &&
			messages.some((m) => outlookSignaturePresenceScore(m.body?.content || "") > 0)
		) {
			continue;
		}

		let attachments: {
			contentId?: string;
			contentBytes?: string;
			contentType?: string;
		}[] = [];
		try {
			const attRes = await graphFetch<{
				value?: {
					contentId?: string;
					contentBytes?: string;
					contentType?: string;
				}[];
			}>(
				accessToken,
				`/me/messages/${encodeURIComponent(id)}/attachments?$select=contentId,contentBytes,contentType,name&$top=50`,
			);
			attachments = attRes.value || [];
		} catch {
			attachments = [];
		}

		const signature = extractOutlookSignatureFromHtml(html, attachments);
		if (signature?.trim()) return signature;
	}

	return null;
}
