import { z } from "zod";
import { escapeHtml, sanitizeSignatureHtml } from "@/lib/email/signature";

/** Shared host class so live preview and compose render the same HTML the same way. */
export const MAILBOX_SIGNATURE_HTML_CLASS =
	"mailbox-signature-html text-[13px] leading-[1.55] text-slate-700 [&_img]:h-auto [&_img]:max-w-full";

const optionalText = (max: number) =>
	z.string().trim().max(max).optional().default("");

export const mailboxSignatureLogoLayoutSchema = z.enum([
	"vertical",
	"horizontal",
]);

export type MailboxSignatureLogoLayout = z.infer<
	typeof mailboxSignatureLogoLayoutSchema
>;

/** Format US numbers as 555-555-0100 while typing. */
export function formatUsPhoneDashes(raw: string): string {
	const digits = raw.replace(/\D/g, "").slice(0, 10);
	if (digits.length <= 3) return digits;
	if (digits.length <= 6) {
		return `${digits.slice(0, 3)}-${digits.slice(3)}`;
	}
	return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export const mailboxSignatureFieldsSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, "Name is required")
		.max(120, "Name is too long"),
	position: optionalText(120),
	phone: z
		.string()
		.trim()
		.max(14)
		.refine(
			(value) => {
				if (!value) return true;
				const digits = value.replace(/\D/g, "");
				return digits.length === 10;
			},
			{ message: "Enter a 10-digit US phone number" },
		)
		.optional()
		.default(""),
	email: z
		.string()
		.trim()
		.max(200)
		.refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), {
			message: "Enter a valid email address",
		})
		.optional()
		.default(""),
	website: optionalText(200),
	address: optionalText(300),
	quote: optionalText(500),
	includeOrgLogo: z.boolean().default(false),
	logoLayout: mailboxSignatureLogoLayoutSchema.default("vertical"),
});

export type MailboxSignatureFields = z.infer<
	typeof mailboxSignatureFieldsSchema
>;

export const EMPTY_MAILBOX_SIGNATURE_FIELDS: MailboxSignatureFields = {
	name: "",
	position: "",
	phone: "",
	email: "",
	website: "",
	address: "",
	quote: "",
	includeOrgLogo: false,
	logoLayout: "vertical",
};

const BRAND = "#0f5384";
const BODY = "#1c2733";
const MUTED = "#5e7080";
const MICRO = "#8a97a3";
const LINE = "#e2e8ed";

function contactRow(symbol: string, value: string): string {
	return `<tr>
<td valign="middle" style="padding:0 6px 3px 0;width:16px;color:${MICRO};font-size:11px;line-height:1;">${symbol}</td>
<td valign="middle" style="padding:0 0 3px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.4;color:${MUTED};">${escapeHtml(value)}</td>
</tr>`;
}

function personBlock(parsed: MailboxSignatureFields, contactRows: string[]): string {
	return `
<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:${BODY};margin:0 0 2px;">${escapeHtml(parsed.name)}</div>
${
	parsed.position
		? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:11.5px;color:${MUTED};margin:0 0 10px;">${escapeHtml(parsed.position)}</div>`
		: `<div style="height:8px;line-height:8px;">&nbsp;</div>`
}
${
	contactRows.length
		? `<table role="presentation" cellpadding="0" cellspacing="0" border="0">${contactRows.join("")}</table>`
		: ""
}`.trim();
}

export type BuildMailboxSignatureHtmlOptions = {
	orgLogoUrl?: string | null;
	orgName?: string | null;
};

/** Table-based HTML: vertical = stacked header; horizontal = left brand + vertical divider. */
export function buildMailboxSignatureHtml(
	fields: MailboxSignatureFields,
	options: BuildMailboxSignatureHtmlOptions = {},
): string {
	const parsed = mailboxSignatureFieldsSchema.parse(fields);
	const orgLogoUrl = (options.orgLogoUrl || "").trim();
	const orgName = (options.orgName || "").trim();
	const showBrand = Boolean(parsed.includeOrgLogo && orgLogoUrl);
	const horizontal = showBrand && parsed.logoLayout === "horizontal";

	const contactRows: string[] = [];
	if (parsed.phone) contactRows.push(contactRow("☎", parsed.phone));
	if (parsed.email) contactRows.push(contactRow("✉", parsed.email));
	if (parsed.website) contactRows.push(contactRow("🌐", parsed.website));
	if (parsed.address) contactRows.push(contactRow("📍", parsed.address));

	const logoSize = horizontal ? 56 : 30;
	const logoImg = `<img src="${escapeHtml(orgLogoUrl)}" alt="${escapeHtml(orgName || "Organization logo")}" width="${logoSize}" height="${logoSize}" style="display:block;width:${logoSize}px;height:${logoSize}px;border-radius:7px;object-fit:cover;" />`;
	const orgLabel = orgName
		? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:11.5px;font-weight:700;color:${BRAND};line-height:1.3;margin-top:6px;">${escapeHtml(orgName)}</div>`
		: "";

	const quoteHtml = parsed.quote
		? horizontal
			? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:10.5px;font-style:italic;color:${MICRO};margin-top:10px;text-align:left;">“${escapeHtml(parsed.quote)}”</div>`
			: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:10.5px;font-style:italic;color:${MICRO};margin-top:10px;padding-top:10px;border-top:1px solid ${LINE};">“${escapeHtml(parsed.quote)}”</div>`
		: "";

	let html: string;
	if (horizontal) {
		html = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;max-width:420px;">
<tr>
<td valign="middle" style="padding:0 14px 0 0;text-align:center;">${logoImg}${orgLabel}</td>
<td valign="middle" style="border-left:2px solid ${BRAND};padding:0 0 0 14px;">${personBlock(parsed, contactRows)}</td>
</tr>
</table>${quoteHtml}`;
	} else {
		const header = showBrand
			? `<tr><td style="padding:0 0 12px 0;border-bottom:1px solid ${LINE};">
<div>${logoImg}</div>
${orgLabel}
</td></tr>`
			: "";
		html = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;max-width:360px;">
${header}<tr><td style="padding:${showBrand ? "12px" : "0"} 0 0 0;">${personBlock(parsed, contactRows)}${quoteHtml}</td></tr>
</table>`;
	}

	return sanitizeSignatureHtml(html);
}

export function parseMailboxSignatureFields(
	raw: unknown,
): MailboxSignatureFields | null {
	const result = mailboxSignatureFieldsSchema.safeParse(raw);
	return result.success ? result.data : null;
}
