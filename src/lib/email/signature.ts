/**
 * Helpers for mapping provider email signatures into CAALM compose/send.
 * Gmail exposes HTML via sendAs; Outlook has no Graph signature API, so we
 * infer from recent Sent Items (including inline cid: images → data URLs).
 */

export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function emphasizeHtml(value: string): string {
	return escapeHtml(value)
		.replace(/(\d+%)/g, "<strong>$1</strong>")
		.replace(/(\d+\s*pts?)/gi, "<strong>$1</strong>")
		.replace(/(\d+\s+open priorit(?:y|ies))/gi, "<strong>$1</strong>");
}

/**
 * Turn plain compose text into business-email HTML: paragraphs, bullet lists,
 * and spaced sections. Bare newlines collapse in Outlook/Gmail.
 */
export function plainTextToHtml(text: string): string {
	const lines = text.replace(/\r\n/g, "\n").split("\n");
	if (!text.trim()) return "";

	const parts: string[] = [];
	let listItems: string[] = [];

	const flushList = () => {
		if (listItems.length === 0) return;
		parts.push(
			`<ul style="margin:0 0 16px;padding-left:1.5em;">${listItems
				.map(
					(item) =>
						`<li style="margin:0 0 8px;line-height:1.55;">${emphasizeHtml(item)}</li>`,
				)
				.join("")}</ul>`,
		);
		listItems = [];
	};

	for (const line of lines) {
		const bullet = line.match(/^[•\-]\s+(.*)$/) || line.match(/^\d+\.\s+(.*)$/);
		if (bullet) {
			listItems.push(bullet[1]);
			continue;
		}
		flushList();
		if (line.trim() === "") {
			parts.push('<div style="height:8px;line-height:8px;">&nbsp;</div>');
			continue;
		}
		parts.push(
			`<p style="margin:0 0 14px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#4a4a4a;">${emphasizeHtml(line)}</p>`,
		);
	}
	flushList();

	return `<div style="font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#4a4a4a;padding:20px 24px;">${parts.join("")}</div>`;
}

/** Recover editable plain text from provider HTML (keeps list line breaks). */
export function htmlToPlainText(html: string): string {
	return html
		.replace(/\r\n/g, "\n")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(div|p|h[1-6]|tr|li)>/gi, "\n")
		.replace(/<\/?(ul|ol)[^>]*>/gi, "\n")
		.replace(/<li[^>]*>/gi, "• ")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

/** Strip obvious script/handler vectors before previewing signature HTML. */
export function sanitizeSignatureHtml(html: string): string {
	return html
		.replace(/<script\b[\s\S]*?<\/script>/gi, "")
		.replace(/<iframe\b[\s\S]*?<\/iframe>/gi, "")
		.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
		.replace(/javascript:/gi, "");
}

/**
 * Drop inlined data-URL images before send. Preview can keep them; Graph
 * often rejects multi-MB signature payloads on /me/sendMail.
 */
export function stripDataUrlImages(html: string): string {
	return html.replace(
		/<img\b[^>]*\bsrc\s*=\s*["']data:[^"']+["'][^>]*>/gi,
		"",
	);
}

/**
 * Combine the user's typed body with provider signature HTML for send/draft.
 * Always returns HTML when there is body text so lists keep their line breaks.
 */
export function combineBodyWithSignature(
	plainBody: string,
	signatureHtml: string | null | undefined,
): { body: string; contentType: "text" | "html" } {
	const bodyHtml = plainTextToHtml(plainBody);
	const sig = (signatureHtml || "").trim();
	if (!sig) {
		return {
			body: bodyHtml || plainBody,
			contentType: bodyHtml ? "html" : "text",
		};
	}
	const safeSig = stripDataUrlImages(sanitizeSignatureHtml(sig));
	const combined = bodyHtml ? `${bodyHtml}<br><br>${safeSig}` : safeSig;
	return { body: combined, contentType: "html" };
}

type OutlookAttachment = {
	contentId?: string;
	contentBytes?: string;
	contentType?: string;
	name?: string;
};

/**
 * Drop Outlook / Gmail quoted history so a Sent-item signature is easier to find.
 * Reply headers ("From:", appendonsend, hr) sit after the signature in Sent mail.
 */
export function stripQuotedHistoryHtml(html: string): string {
	return html
		.replace(/<div[^>]*\bid\s*=\s*["']appendonsend["'][^>]*>[\s\S]*$/i, "")
		.replace(/<hr\b[^>]*>[\s\S]*$/i, "")
		.replace(
			/<div[^>]*>\s*(?:<[^>]+>\s*)*<b>\s*From:\s*<\/b>[\s\S]*$/i,
			"",
		)
		.replace(
			/<div[^>]*>\s*(?:<[^>]+>\s*)*From:\s*[\s\S]*Sent:\s*[\s\S]*$/i,
			"",
		)
		.replace(/<blockquote\b[\s\S]*$/i, "")
		.replace(/<div[^>]*\bclass\s*=\s*["'][^"']*gmail_quote[^"']*["'][^>]*>[\s\S]*$/i, "");
}

function rewriteCidImages(
	signatureHtml: string,
	attachments: OutlookAttachment[],
): string {
	const byCid = new Map<string, OutlookAttachment>();
	for (const att of attachments) {
		const cid = (att.contentId || "").replace(/^<|>$/g, "").trim();
		if (cid) byCid.set(cid.toLowerCase(), att);
	}

	return signatureHtml.replace(
		/<img\b([^>]*?)\bsrc\s*=\s*["']cid:([^"']+)["']([^>]*)>/gi,
		(full, pre, cid, post) => {
			const att = byCid.get(String(cid).toLowerCase());
			if (!att?.contentBytes) return full;
			const mime = att.contentType || "image/png";
			return `<img${pre}src="data:${mime};base64,${att.contentBytes}"${post}>`;
		},
	);
}

/** How strongly an HTML body looks like it contains an Outlook signature. */
export function outlookSignaturePresenceScore(html: string): number {
	const source = html || "";
	if (/name\s*=\s*["']_MailAutoSig["']/i.test(source)) return 100;
	if (/\bid\s*=\s*["'][^"']*Signature[^"']*["']/i.test(source)) return 90;
	if (/\bclass\s*=\s*["'][^"']*Signature[^"']*["']/i.test(source)) return 80;
	if (
		/<div[^>]*>\s*--\s*<\/div>|<p[^>]*>\s*--\s*<\/p>|(?:^|\n)--\s*(?:\n|$)/im.test(
			source,
		)
	) {
		return 40;
	}
	return 0;
}

/**
 * Pull Outlook's signature block from a sent HTML body and rewrite
 * cid: images to data URLs using message attachments.
 */
export function extractOutlookSignatureFromHtml(
	html: string,
	attachments: OutlookAttachment[] = [],
): string | null {
	const source = (html || "").trim();
	if (!source) return null;

	const withoutQuote = stripQuotedHistoryHtml(source).trim() || source;

	// Classic Outlook for Windows inserts this named anchor before the sig.
	const classicAnchor = withoutQuote.search(
		/<a\b[^>]*\bname\s*=\s*["']_MailAutoSig["'][^>]*>/i,
	);
	let signatureHtml: string | null =
		classicAnchor >= 0 ? withoutQuote.slice(classicAnchor).trim() : null;

	if (!signatureHtml) {
		const idMatch =
			withoutQuote.match(
				/<div[^>]*\bid\s*=\s*["'](?:x_)?Signature[^"']*["'][^>]*>[\s\S]*?<\/div>/i,
			) ||
			withoutQuote.match(
				/<table[^>]*\bid\s*=\s*["'](?:x_)?Signature[^"']*["'][^>]*>[\s\S]*?<\/table>/i,
			) ||
			withoutQuote.match(
				/<div[^>]*\bclass\s*=\s*["'][^"']*Signature[^"']*["'][^>]*>[\s\S]*?<\/div>/i,
			) ||
			source.match(
				/<div[^>]*\bid\s*=\s*["'](?:x_)?Signature[^"']*["'][^>]*>[\s\S]*?<\/div>/i,
			);

		signatureHtml = idMatch?.[0] || null;
	}

	if (!signatureHtml) {
		// Classic "--" delimiter (plain or wrapped in a block)
		const delim = withoutQuote.split(
			/<div[^>]*>\s*--\s*<\/div>|<p[^>]*>\s*--\s*<\/p>|<span[^>]*>\s*--\s*<\/span>|(?:^|\n)--\s*(?:\n|$)/im,
		);
		if (delim.length > 1) {
			signatureHtml = delim.slice(1).join("").trim();
		}
	}

	// New Outlook often omits id=Signature: take a short trailing block with
	// contact-like markup (links, images, or multiple lines) after the body.
	if (!signatureHtml?.trim()) {
		const blocks = withoutQuote
			.split(/(?=<div\b|<table\b|<p\b)/i)
			.map((part) => part.trim())
			.filter(Boolean);
		if (blocks.length >= 2) {
			const trailing = blocks.slice(-2).join("");
			const looksLikeSig =
				/<(?:a|img)\b/i.test(trailing) ||
				/(tel:|mailto:|linkedin|@)/i.test(trailing) ||
				trailing.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length >= 4;
			const notHuge = trailing.length < 12_000;
			if (looksLikeSig && notHuge) signatureHtml = trailing;
		}
	}

	if (!signatureHtml?.trim()) return null;

	return sanitizeSignatureHtml(
		rewriteCidImages(signatureHtml, attachments),
	);
}
