import type { MailFileAttachment } from "@/lib/gmail/forward-eml";

/** Build RFC 2822 message and encode for Gmail API `raw` field. */
export function buildRawEmail(options: {
	to: string;
	cc?: string;
	subject: string;
	body: string;
	fromEmail?: string;
	inReplyTo?: string;
	references?: string;
	contentType?: "text" | "html";
	attachments?: MailFileAttachment[];
}): string {
	const attachments = options.attachments?.filter(
		(a) => a.filename && a.contentBase64,
	);
	if (attachments && attachments.length > 0) {
		return base64UrlEncode(buildMultipartMessage(options, attachments));
	}

	const mimeType =
		options.contentType === "html"
			? 'text/html; charset="UTF-8"'
			: 'text/plain; charset="UTF-8"';
	const lines = [
		`To: ${options.to}`,
		...(options.cc?.trim() ? [`Cc: ${options.cc.trim()}`] : []),
		...(options.fromEmail ? [`From: ${options.fromEmail}`] : []),
		`Subject: ${options.subject}`,
		...(options.inReplyTo ? [`In-Reply-To: ${options.inReplyTo}`] : []),
		...(options.references ? [`References: ${options.references}`] : []),
		"MIME-Version: 1.0",
		`Content-Type: ${mimeType}`,
		"",
		options.body,
	];
	const message = lines.join("\r\n");
	return base64UrlEncode(message);
}

function buildMultipartMessage(
	options: {
		to: string;
		cc?: string;
		subject: string;
		body: string;
		fromEmail?: string;
		inReplyTo?: string;
		references?: string;
		contentType?: "text" | "html";
	},
	attachments: MailFileAttachment[],
): string {
	const boundary = `caalm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
	const bodyMime =
		options.contentType === "html"
			? 'text/html; charset="UTF-8"'
			: 'text/plain; charset="UTF-8"';

	const parts: string[] = [
		`To: ${options.to}`,
		...(options.cc?.trim() ? [`Cc: ${options.cc.trim()}`] : []),
		...(options.fromEmail ? [`From: ${options.fromEmail}`] : []),
		`Subject: ${options.subject}`,
		...(options.inReplyTo ? [`In-Reply-To: ${options.inReplyTo}`] : []),
		...(options.references ? [`References: ${options.references}`] : []),
		"MIME-Version: 1.0",
		`Content-Type: multipart/mixed; boundary="${boundary}"`,
		"",
		`--${boundary}`,
		`Content-Type: ${bodyMime}`,
		"Content-Transfer-Encoding: 8bit",
		"",
		options.body,
	];

	for (const file of attachments) {
		const safeName = file.filename.replace(/"/g, "");
		parts.push(
			`--${boundary}`,
			`Content-Type: ${file.mimeType || "application/octet-stream"}; name="${safeName}"`,
			"Content-Transfer-Encoding: base64",
			`Content-Disposition: attachment; filename="${safeName}"`,
			"",
			wrapBase64(file.contentBase64),
		);
	}

	parts.push(`--${boundary}--`, "");
	return parts.join("\r\n");
}

function wrapBase64(value: string): string {
	const compact = value.replace(/\s+/g, "");
	const chunks: string[] = [];
	for (let i = 0; i < compact.length; i += 76) {
		chunks.push(compact.slice(i, i + 76));
	}
	return chunks.join("\r\n");
}

function base64UrlEncode(input: string): string {
	const base64 = Buffer.from(input, "utf-8").toString("base64");
	return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
