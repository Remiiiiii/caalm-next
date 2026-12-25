/**
 * Provider-shaped reply / forward quote blocks for CAALM compose.
 * Outlook uses From/Sent/To/Subject. Gmail uses the "On … wrote:" line + > quotes.
 */

export type ComposeQuoteMessage = {
	from?: string;
	to?: string;
	cc?: string;
	subject?: string;
	date?: string;
	bodyText?: string;
};

export type ComposeQuoteStyle = "outlook" | "gmail";
export type ComposeQuoteKind = "reply" | "forward";

/** "Name <email>" → display parts for the original-message card header. */
export function parseComposeSender(from: string | undefined): {
	name: string;
	email: string;
} {
	const raw = (from || "").trim();
	if (!raw) return { name: "Unknown", email: "" };
	const match = raw.match(/^(.*?)\s*<([^>]+)>$/);
	if (match) {
		const name = match[1].trim().replace(/^"|"$/g, "") || match[2];
		return { name, email: match[2].trim() };
	}
	if (raw.includes("@")) return { name: raw, email: raw };
	return { name: raw, email: "" };
}

/** Outlook-style Sent line: "Tuesday, December 15, 2026 12:33 PM" */
export function formatOutlookSentLabel(rawDate: string | undefined): string {
	if (!rawDate?.trim()) return "";
	const date = new Date(rawDate);
	if (Number.isNaN(date.getTime())) return rawDate.trim();
	return date.toLocaleString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
	});
}

/** Gmail-style "On Tue, Dec 15, 2026 at 12:33 PM" fragment (no "wrote:" yet). */
export function formatGmailOnLabel(rawDate: string | undefined): string {
	if (!rawDate?.trim()) return "On a previous date";
	const date = new Date(rawDate);
	if (Number.isNaN(date.getTime())) return `On ${rawDate.trim()}`;
	const dayPart = date.toLocaleString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	const timePart = date.toLocaleString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
	});
	return `On ${dayPart} at ${timePart}`;
}

function outlookHeaderBlock(message: ComposeQuoteMessage): string {
	const lines = [
		`From: ${message.from?.trim() || "Unknown"}`,
		message.date?.trim()
			? `Sent: ${formatOutlookSentLabel(message.date)}`
			: null,
		message.to?.trim() ? `To: ${message.to.trim()}` : null,
		message.cc?.trim() ? `Cc: ${message.cc.trim()}` : null,
		`Subject: ${message.subject?.trim() || "(No subject)"}`,
	].filter((line): line is string => Boolean(line));
	return lines.join("\n");
}

/** Outlook reply / reply-all quote: blank lead-in, header block, original body. */
export function outlookQuotedReply(message: ComposeQuoteMessage): string {
	const header = outlookHeaderBlock(message);
	const body = (message.bodyText || "").replace(/\r\n/g, "\n").trimEnd();
	return body ? `\n\n${header}\n\n${body}` : `\n\n${header}\n`;
}

/** Outlook forward body with the same From/Sent/To/Subject header. */
export function outlookForwardBody(message: ComposeQuoteMessage): string {
	const header = outlookHeaderBlock(message);
	const body = (message.bodyText || "").replace(/\r\n/g, "\n").trimEnd();
	return body ? `\n\n${header}\n\n${body}` : `\n\n${header}\n`;
}

/** Gmail reply / reply-all: "On … Name <email> wrote:" then > quoted lines. */
export function gmailQuotedReply(message: ComposeQuoteMessage): string {
	const onLine = `${formatGmailOnLabel(message.date)} ${message.from?.trim() || "Unknown"} wrote:`;
	const quoted = (message.bodyText || "")
		.replace(/\r\n/g, "\n")
		.split("\n")
		.map((line) => `> ${line}`)
		.join("\n");
	return quoted ? `\n\n${onLine}\n\n${quoted}` : `\n\n${onLine}\n`;
}

/** Gmail forward: classic "Forwarded message" banner. */
export function gmailForwardBody(message: ComposeQuoteMessage): string {
	const header = [
		"---------- Forwarded message ---------",
		`From: ${message.from?.trim() || "Unknown"}`,
		message.date?.trim() ? `Date: ${message.date.trim()}` : null,
		`Subject: ${message.subject?.trim() || "(No subject)"}`,
		message.to?.trim() ? `To: ${message.to.trim()}` : null,
	]
		.filter((line): line is string => Boolean(line))
		.join("\n");
	const body = (message.bodyText || "").replace(/\r\n/g, "\n").trimEnd();
	return body ? `\n\n${header}\n\n${body}` : `\n\n${header}\n`;
}

/** Plain-text block appended on send/draft (UI card stays separate). */
export function formatQuotedSendText(
	message: ComposeQuoteMessage,
	style: ComposeQuoteStyle,
	kind: ComposeQuoteKind,
): string {
	if (style === "outlook") {
		return kind === "forward"
			? outlookForwardBody(message)
			: outlookQuotedReply(message);
	}
	return kind === "forward"
		? gmailForwardBody(message)
		: gmailQuotedReply(message);
}
