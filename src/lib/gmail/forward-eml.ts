/** Build a simple .eml (message file) so we can forward mail as an attachment. */

export type ForwardableMail = {
	subject?: string;
	from?: string;
	to?: string;
	cc?: string;
	date?: string;
	bodyText?: string;
	bodyHtml?: string;
	messageIdHeader?: string;
};

export type MailFileAttachment = {
	filename: string;
	mimeType: string;
	/** Standard base64 (not URL-safe). */
	contentBase64: string;
};

function safeFileBase(subject: string): string {
	const cleaned = subject
		.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 80);
	return cleaned || "message";
}

function utf8ToBase64(text: string): string {
	if (typeof Buffer !== "undefined") {
		return Buffer.from(text, "utf-8").toString("base64");
	}
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary);
}

/** Encode Unicode header values the way mail clients expect. */
function encodeHeader(value: string): string {
	if (/^[\x20-\x7E]*$/.test(value)) return value;
	return `=?UTF-8?B?${utf8ToBase64(value)}?=`;
}

/**
 * Build RFC 822 text for the original message.
 * Used as a `message/rfc822` (.eml) attachment on forward.
 */
export function buildForwardEml(message: ForwardableMail): MailFileAttachment {
	const subject = (message.subject || "(No subject)").trim();
	const text = (message.bodyText || "").trim();
	const html = (message.bodyHtml || "").trim();
	const body = html
		? [
				"Content-Type: text/html; charset=UTF-8",
				"Content-Transfer-Encoding: 8bit",
				"",
				html,
			].join("\r\n")
		: [
				"Content-Type: text/plain; charset=UTF-8",
				"Content-Transfer-Encoding: 8bit",
				"",
				text,
			].join("\r\n");

	const lines = [
		"MIME-Version: 1.0",
		message.from ? `From: ${message.from}` : null,
		message.to ? `To: ${message.to}` : null,
		message.cc ? `Cc: ${message.cc}` : null,
		message.date ? `Date: ${message.date}` : null,
		message.messageIdHeader
			? `Message-ID: ${message.messageIdHeader}`
			: null,
		`Subject: ${encodeHeader(subject)}`,
		"",
		body,
	].filter((line): line is string => line !== null);

	const raw = lines.join("\r\n");
	return {
		filename: `${safeFileBase(subject)}.eml`,
		mimeType: "message/rfc822",
		contentBase64: utf8ToBase64(raw),
	};
}
