import { buildRawEmail } from "@/lib/gmail/mime";
import type { MailFolderKind } from "@/lib/mail/folders";
import { planGmailMove } from "@/lib/mail/move-to-folder";

const GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export interface GmailMessageSummary {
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

export interface GmailMessageDetail extends GmailMessageSummary {
	bodyText: string;
	bodyHtml: string;
	to: string;
	cc: string;
	messageIdHeader?: string;
	references?: string;
}

export type GmailMessageAction =
	| "archive"
	| "unarchive"
	| "trash"
	| "untrash"
	| "markRead"
	| "markUnread"
	| "star"
	| "unstar"
	| "flag"
	| "unflag"
	| "pin"
	| "unpin";

async function gmailFetch<T>(
	accessToken: string,
	path: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(`${GMAIL_BASE}${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
			...(init?.headers || {}),
		},
	});

	if (!response.ok) {
		const error = await response.text();
		throw new Error(`Gmail API error: ${error}`);
	}

	if (response.status === 204) {
		return {} as T;
	}

	return response.json();
}

function getHeader(
	headers: { name: string; value: string }[] | undefined,
	name: string,
): string {
	return (
		headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ||
		""
	);
}

function decodeBody(data?: string): string {
	if (!data) return "";
	const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
	return Buffer.from(normalized, "base64").toString("utf-8");
}

function extractBodies(payload: GmailPayloadPart | undefined): {
	text: string;
	html: string;
} {
	if (!payload) return { text: "", html: "" };

	if (payload.body?.data) {
		const decoded = decodeBody(payload.body.data);
		if (payload.mimeType === "text/html") {
			return { text: "", html: decoded };
		}
		return { text: decoded, html: "" };
	}

	let text = "";
	let html = "";
	for (const part of payload.parts || []) {
		const nested = extractBodies(part);
		text = text || nested.text;
		html = html || nested.html;
	}
	return { text, html };
}

interface GmailPayloadPart {
	mimeType?: string;
	filename?: string;
	body?: { data?: string; size?: number; attachmentId?: string };
	headers?: { name: string; value: string }[];
	parts?: GmailPayloadPart[];
}

/** True when a part is a real file attachment (not the main body or an inline image). */
function partLooksLikeAttachment(part: GmailPayloadPart): boolean {
	const mime = (part.mimeType || "").toLowerCase();
	if (mime.startsWith("multipart/")) {
		return (part.parts || []).some(partLooksLikeAttachment);
	}
	const disposition = (part.headers || [])
		.find((h) => h.name?.toLowerCase() === "content-disposition")
		?.value?.toLowerCase();
	if (disposition?.includes("inline") && !disposition.includes("attachment")) {
		return false;
	}
	if (disposition?.includes("attachment")) return true;
	if (mime === "text/calendar") return true;
	const filename = (part.filename || "").trim();
	return Boolean(filename);
}

function payloadHasAttachments(payload?: GmailPayloadPart): boolean {
	if (!payload) return false;
	return partLooksLikeAttachment(payload);
}

/** Parts-only fields mask so we detect attachments without downloading bodies. */
const GMAIL_LIST_FIELDS =
	"id,threadId,labelIds,snippet,internalDate,payload(mimeType,filename,headers,body/attachmentId,parts(mimeType,filename,headers,body/attachmentId,parts(mimeType,filename,headers,body/attachmentId,parts(mimeType,filename,headers,body/attachmentId))))";

interface GmailListResponse {
	messages?: { id: string; threadId: string }[];
}

interface GmailMessageResponse {
	id: string;
	threadId: string;
	labelIds?: string[];
	snippet?: string;
	internalDate?: string;
	payload?: GmailPayloadPart;
}

export async function listMessages(
	accessToken: string,
	options: { labelIds?: string; q?: string; maxResults?: number } = {},
): Promise<GmailMessageSummary[]> {
	const params = new URLSearchParams({
		maxResults: String(options.maxResults ?? 100),
	});
	if (options.q) {
		params.set("q", options.q);
	} else if (options.labelIds) {
		params.set("labelIds", options.labelIds);
	}

	const list = await gmailFetch<GmailListResponse>(
		accessToken,
		`/messages?${params.toString()}`,
	);

	const ids = list.messages || [];
	const summaries: GmailMessageSummary[] = [];

	for (const item of ids) {
		const msg = await gmailFetch<GmailMessageResponse>(
			accessToken,
			`/messages/${item.id}?format=full&fields=${encodeURIComponent(GMAIL_LIST_FIELDS)}`,
		);
		const headers = msg.payload?.headers;
		summaries.push({
			id: msg.id,
			threadId: msg.threadId,
			subject: getHeader(headers, "Subject") || "(No subject)",
			from: getHeader(headers, "From"),
			snippet: msg.snippet || "",
			date: getHeader(headers, "Date") || msg.internalDate || "",
			unread: (msg.labelIds || []).includes("UNREAD"),
			flagged: (msg.labelIds || []).includes("STARRED"),
			pinned: (msg.labelIds || []).includes("IMPORTANT"),
			hasAttachments: payloadHasAttachments(msg.payload),
		});
	}

	return summaries;
}

export async function getMessage(
	accessToken: string,
	messageId: string,
): Promise<GmailMessageDetail> {
	const msg = await gmailFetch<GmailMessageResponse>(
		accessToken,
		`/messages/${messageId}?format=full`,
	);
	const headers = msg.payload?.headers;
	const bodies = extractBodies(msg.payload);
	const messageIdHeader =
		getHeader(headers, "Message-ID") || getHeader(headers, "Message-Id");
	const references = getHeader(headers, "References");

	return {
		id: msg.id,
		threadId: msg.threadId,
		subject: getHeader(headers, "Subject") || "(No subject)",
		from: getHeader(headers, "From"),
		to: getHeader(headers, "To"),
		cc: getHeader(headers, "Cc"),
		snippet: msg.snippet || "",
		date: getHeader(headers, "Date") || msg.internalDate || "",
		unread: (msg.labelIds || []).includes("UNREAD"),
		flagged: (msg.labelIds || []).includes("STARRED"),
		pinned: (msg.labelIds || []).includes("IMPORTANT"),
		bodyText: bodies.text,
		bodyHtml: bodies.html,
		messageIdHeader: messageIdHeader || undefined,
		references: references || undefined,
	};
}

/** Apply label add/remove — powers archive, read/unread, star. */
export async function modifyMessageLabels(
	accessToken: string,
	messageId: string,
	options: { addLabelIds?: string[]; removeLabelIds?: string[] },
): Promise<void> {
	await gmailFetch(
		accessToken,
		`/messages/${encodeURIComponent(messageId)}/modify`,
		{
			method: "POST",
			body: JSON.stringify({
				addLabelIds: options.addLabelIds || [],
				removeLabelIds: options.removeLabelIds || [],
			}),
		},
	);
}

export async function trashMessage(
	accessToken: string,
	messageId: string,
): Promise<void> {
	await gmailFetch(
		accessToken,
		`/messages/${encodeURIComponent(messageId)}/trash`,
		{
			method: "POST",
		},
	);
}

export async function untrashMessage(
	accessToken: string,
	messageId: string,
): Promise<void> {
	await gmailFetch(
		accessToken,
		`/messages/${encodeURIComponent(messageId)}/untrash`,
		{
			method: "POST",
		},
	);
}

export async function moveMessageToFolder(
	accessToken: string,
	messageId: string,
	destination: { id: string; kind: MailFolderKind },
	source?: { id: string; kind: MailFolderKind },
): Promise<void> {
	const plan = planGmailMove(destination, source);
	if (plan.type === "trash") {
		await trashMessage(accessToken, messageId);
		return;
	}
	if (plan.type === "untrash") {
		await untrashMessage(accessToken, messageId);
		return;
	}
	await modifyMessageLabels(accessToken, messageId, {
		addLabelIds: plan.addLabelIds,
		removeLabelIds: plan.removeLabelIds,
	});
}

export async function applyMessageAction(
	accessToken: string,
	messageId: string,
	action: GmailMessageAction,
): Promise<void> {
	switch (action) {
		case "archive":
			await modifyMessageLabels(accessToken, messageId, {
				removeLabelIds: ["INBOX"],
			});
			return;
		case "unarchive":
			await modifyMessageLabels(accessToken, messageId, {
				addLabelIds: ["INBOX"],
			});
			return;
		case "trash":
			await trashMessage(accessToken, messageId);
			return;
		case "untrash":
			await untrashMessage(accessToken, messageId);
			return;
		case "markRead":
			await modifyMessageLabels(accessToken, messageId, {
				removeLabelIds: ["UNREAD"],
			});
			return;
		case "markUnread":
			await modifyMessageLabels(accessToken, messageId, {
				addLabelIds: ["UNREAD"],
			});
			return;
		case "star":
		case "flag":
			await modifyMessageLabels(accessToken, messageId, {
				addLabelIds: ["STARRED"],
			});
			return;
		case "unstar":
		case "unflag":
			await modifyMessageLabels(accessToken, messageId, {
				removeLabelIds: ["STARRED"],
			});
			return;
		case "pin":
			await modifyMessageLabels(accessToken, messageId, {
				addLabelIds: ["IMPORTANT"],
			});
			return;
		case "unpin":
			await modifyMessageLabels(accessToken, messageId, {
				removeLabelIds: ["IMPORTANT"],
			});
			return;
		default: {
			const _exhaustive: never = action;
			throw new Error(`Unknown action: ${_exhaustive}`);
		}
	}
}

export interface GmailLabel {
	id: string;
	name: string;
	type?: string;
	messagesTotal?: number;
	threadsTotal?: number;
}

const GMAIL_DISPLAYED_SYSTEM_LABEL_IDS = new Set([
	"INBOX",
	"DRAFT",
	"SENT",
	"STARRED",
	"SPAM",
	"TRASH",
]);
const MAX_GMAIL_LABEL_COUNT_LOOKUPS = 30;

export async function listLabels(accessToken: string): Promise<GmailLabel[]> {
	const data = await gmailFetch<{ labels?: GmailLabel[] }>(
		accessToken,
		"/labels",
	);
	const labels = data.labels || [];
	// Gmail's /labels list omits message counts; fetch details for displayed labels only.
	const toEnrich = labels
		.filter(
			(label) =>
				label.id &&
				typeof label.messagesTotal !== "number" &&
				(label.type === "user" || GMAIL_DISPLAYED_SYSTEM_LABEL_IDS.has(label.id)),
		)
		.slice(0, MAX_GMAIL_LABEL_COUNT_LOOKUPS);

	if (toEnrich.length === 0) return labels;

	const details = await Promise.allSettled(
		toEnrich.map((label) =>
			gmailFetch<GmailLabel>(
				accessToken,
				`/labels/${encodeURIComponent(label.id)}`,
			),
		),
	);
	const countsById = new Map<string, Pick<GmailLabel, "messagesTotal" | "threadsTotal">>();
	for (let i = 0; i < toEnrich.length; i += 1) {
		const result = details[i];
		if (result.status === "fulfilled") {
			countsById.set(toEnrich[i].id, {
				messagesTotal: result.value.messagesTotal,
				threadsTotal: result.value.threadsTotal,
			});
		}
	}

	return labels.map((label) => {
		const counts = countsById.get(label.id);
		return counts ? { ...label, ...counts } : label;
	});
}

export async function createLabel(
	accessToken: string,
	name: string,
): Promise<GmailLabel> {
	const trimmed = name.trim();
	if (!trimmed) {
		throw new Error("Folder name is required");
	}
	return gmailFetch<GmailLabel>(accessToken, "/labels", {
		method: "POST",
		body: JSON.stringify({
			name: trimmed,
			labelListVisibility: "labelShow",
			messageListVisibility: "show",
		}),
	});
}

export async function listDrafts(
	accessToken: string,
	maxResults = 100,
): Promise<GmailMessageSummary[]> {
	const list = await gmailFetch<{
		drafts?: { id: string; message: { id: string; threadId: string } }[];
	}>(accessToken, `/drafts?maxResults=${maxResults}`);

	const summaries: GmailMessageSummary[] = [];
	for (const draft of list.drafts || []) {
		const msg = await gmailFetch<GmailMessageResponse>(
			accessToken,
			`/messages/${draft.message.id}?format=full&fields=${encodeURIComponent(GMAIL_LIST_FIELDS)}`,
		);
		const headers = msg.payload?.headers;
		summaries.push({
			// Message id so draft rows open via /messages/:id (not the draft resource id).
			id: draft.message.id,
			threadId: msg.threadId,
			subject: getHeader(headers, "Subject") || "(Draft)",
			from: getHeader(headers, "From"),
			snippet: msg.snippet || "",
			date: getHeader(headers, "Date") || "",
			unread: false,
			flagged: (msg.labelIds || []).includes("STARRED"),
			pinned: (msg.labelIds || []).includes("IMPORTANT"),
			hasAttachments: payloadHasAttachments(msg.payload),
		});
	}
	return summaries;
}

export async function createDraft(
	accessToken: string,
	options: {
		to: string;
		cc?: string;
		subject: string;
		body: string;
		fromEmail?: string;
		contentType?: "text" | "html";
		attachments?: {
			filename: string;
			mimeType: string;
			contentBase64: string;
		}[];
	},
): Promise<{ draftId: string }> {
	const raw = buildRawEmail(options);
	const result = await gmailFetch<{ id: string }>(accessToken, "/drafts", {
		method: "POST",
		body: JSON.stringify({ message: { raw } }),
	});
	return { draftId: result.id };
}

export async function sendMessage(
	accessToken: string,
	options: {
		to: string;
		cc?: string;
		subject: string;
		body: string;
		fromEmail?: string;
		threadId?: string;
		inReplyTo?: string;
		references?: string;
		contentType?: "text" | "html";
		attachments?: {
			filename: string;
			mimeType: string;
			contentBase64: string;
		}[];
	},
): Promise<{ id: string }> {
	const raw = buildRawEmail(options);
	return gmailFetch<{ id: string }>(accessToken, "/messages/send", {
		method: "POST",
		body: JSON.stringify({
			raw,
			...(options.threadId ? { threadId: options.threadId } : {}),
		}),
	});
}
