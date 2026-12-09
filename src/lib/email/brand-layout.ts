/**
 * Shared branded shell for recipient-facing transactional emails.
 * Matches the OTP / contract-expiry grid design: white logo banner,
 * teal→navy grid body, dark sign-off bar.
 */

import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { escapeHtml } from "@/lib/email/signature";

export const BRAND_GRADIENT =
	"linear-gradient(90deg, #00c1cb, #078fab, #0e638f, #11487d, #162768)";

/** Public origin for images in outbound mail (clients cannot load localhost). */
const PUBLIC_EMAIL_ASSET_ORIGIN = "https://www.caalmsolutions.com";

const BRAND_GRID_RELATIVE_PATH = "public/assets/images/email-grid-bg.jpg";

/**
 * CSS grid + teal→navy wash. Always paints even when the JPG is missing.
 * Perspective JPG layers on top when present (data URI or remote URL).
 */
const BRAND_GRID_CSS_FALLBACK = [
	"repeating-linear-gradient(0deg, rgba(255,255,255,.08) 0px, rgba(255,255,255,.08) 1px, transparent 1px, transparent 40px)",
	"repeating-linear-gradient(90deg, rgba(255,255,255,.08) 0px, rgba(255,255,255,.08) 1px, transparent 1px, transparent 40px)",
	"linear-gradient(135deg, #0bc7d4 0%, #0f5384 55%, #0b2545 100%)",
].join(", ");

/** Cached so OTP / expiry sends do not re-read the JPG from disk. */
let cachedGridDataUri: string | null | undefined;

function appUrl(): string {
	return (
		process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
		PUBLIC_EMAIL_ASSET_ORIGIN
	);
}

function isLocalOrigin(url: string): boolean {
	try {
		const hostname = new URL(url).hostname;
		return hostname === "localhost" || hostname === "127.0.0.1";
	} catch {
		return true;
	}
}

/** Absolute URL for logo / grid assets that remote mail clients must fetch. */
function emailAssetUrl(path: string): string {
	const configured = appUrl();
	const origin =
		!configured || isLocalOrigin(configured)
			? PUBLIC_EMAIL_ASSET_ORIGIN
			: configured;
	const normalized = path.startsWith("/") ? path : `/${path}`;
	return `${origin}${normalized}`;
}

/**
 * Prefer inlining the perspective grid JPG. Production currently 404s the
 * public URL, and localhost is unreachable from mail clients.
 */
function brandGridDataUri(): string | null {
	if (cachedGridDataUri !== undefined) return cachedGridDataUri;
	try {
		const filePath = join(process.cwd(), BRAND_GRID_RELATIVE_PATH);
		if (!existsSync(filePath)) {
			cachedGridDataUri = null;
			return null;
		}
		const bytes = readFileSync(filePath);
		cachedGridDataUri = `data:image/jpeg;base64,${bytes.toString("base64")}`;
		return cachedGridDataUri;
	} catch {
		cachedGridDataUri = null;
		return null;
	}
}

function brandGridImageUrl(): string {
	return brandGridDataUri() ?? emailAssetUrl("/assets/images/email-grid-bg.jpg");
}

/**
 * Perspective JPG first; CSS grid wash underneath so a missing image never
 * collapses to a flat solid blue.
 */
function brandGridBackgroundCss(): string {
	return `url('${brandGridImageUrl()}'), ${BRAND_GRID_CSS_FALLBACK}`;
}

function absoluteAppUrl(pathOrUrl: string): string {
	if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
	const path = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
	return `${appUrl()}${path}`;
}

/** Format YYYY-MM-DD (or ISO) as "Dec 23, 2026" in UTC. */
export function formatEmailDateLabel(isoDate: string): string {
	const slice = isoDate.slice(0, 10);
	const [y, m, d] = slice.split("-").map(Number);
	if (!y || !m || !d) return escapeHtml(isoDate);
	return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
		timeZone: "UTC",
	});
}

function logoHeaderHtml(): string {
	const logoUrl = emailAssetUrl("/assets/images/logo.png");
	return `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width: 100%; background-color: #ffffff;">
          <tr>
            <td style="padding: 20px 32px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                <td style="padding-right: 10px;"><img src="${logoUrl}" alt="CAALM Solutions" width="28" height="28" style="display: block; height: 28px; width: 28px;" /></td>
                <td style="vertical-align: middle;">
                  <span style="font-family: Arial, sans-serif; font-size: 14px; font-weight: 800; background-image: linear-gradient(90deg, #0BC7D4, #0F5384 70%); background-clip: text; -webkit-background-clip: text; -webkit-text-fill-color: transparent; color: #0F5384;">CAALM Solutions</span>
                </td>
              </tr></table>
            </td>
          </tr>
        </table>`;
}

/** White logo banner + grid body + dark footer. `bodyHtml` is the grid content. */
export function renderGridEmail(bodyHtml: string): string {
	const gridUrl = brandGridImageUrl();
	const gridBg = brandGridBackgroundCss();
	// Outlook uses the HTML background attr for https URLs. Skip for data URIs
	// so we do not double-embed ~190KB of base64 in every message.
	const backgroundAttr = gridUrl.startsWith("data:")
		? ""
		: ` background="${gridUrl}"`;
	return `
      <div style="max-width: 560px; margin: 0 auto;">
      <div style="border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(15, 83, 132, 0.18); border: 1px solid rgba(15, 83, 132, 0.25);">
        ${logoHeaderHtml()}
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width: 100%; background-color: #0f5384;">
          <tr>
            <td${backgroundAttr} bgcolor="#0f5384" style="padding: 36px 32px 28px 32px; font-family: Arial, sans-serif; color: #ffffff; background-color: #0f5384; background-image: ${gridBg}; background-repeat: no-repeat; background-position: center top; background-size: cover;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color: rgba(0,0,0,.18); padding: 16px 36px; text-align: center; font-family: Arial, sans-serif;">
              <span style="font-size: 11px; color: rgba(255,255,255,.55);">Best regards, CAALM Solutions Team</span>
            </td>
          </tr>
        </table>
      </div>
      </div>
    `;
}

/**
 * Generic transactional email on the grid shell.
 * Body HTML should use light text (white / rgba) — dark `#666` will not read.
 */
export function renderBrandedEmail(heading: string, bodyHtml: string): string {
	const headingBlock = heading
		? `<p style="margin: 0 0 16px 0; font-size: 18px; font-weight: 700; color: #ffffff;">${heading}</p>`
		: "";
	return renderGridEmail(`${headingBlock}${bodyHtml}`);
}

/** White CTA pill on the dark grid (matches expiry mock). */
export function brandButton(href: string, label: string): string {
	const safeHref = escapeHtml(absoluteAppUrl(href));
	return `<div style="text-align: center; margin: 28px 0 16px 0;"><a href="${safeHref}" style="background-color: #ffffff; color: #0f5384; padding: 13px 28px; text-decoration: none; border-radius: 999px; font-size: 15px; font-weight: 700; display: inline-block;">${label}</a></div>`;
}

/** Branded gradient accent box (e.g. legacy OTP highlight). */
export function brandAccentBox(innerHtml: string): string {
	return `<div style="background-image: ${BRAND_GRADIENT}; color: #ffffff; font-size: 24px; font-weight: bold; text-align: center; padding: 15px; border-radius: 10px; letter-spacing: 3px; margin: 20px 0;">${innerHtml}</div>`;
}

/**
 * Verification (OTP) email per "Verification Email — Design Spec":
 * white logo banner, gradient/grid code body, dark sign-off bar.
 */
export function renderVerificationEmail(opts: {
	firstName: string;
	otp: string;
}): string {
	const firstName = escapeHtml(opts.firstName);
	const otp = escapeHtml(opts.otp);
	return renderGridEmail(`
              <p style="margin: 0 0 24px 0; font-size: 15px; color: rgba(255,255,255,.9); text-align: center;">Hello ${firstName}, your verification code is:</p>
              <div style="text-align: center;">
                <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: rgba(255,255,255,.55); margin-bottom: 8px;">VERIFICATION CODE</div>
                <div style="width: 64px; height: 3px; margin: 0 auto 14px auto; background-image: linear-gradient(90deg, #0BC7D4, #0F5384); border-radius: 2px;"></div>
                <div style="font-family: 'IBM Plex Mono', Consolas, Menlo, monospace; font-size: 34px; font-weight: 700; letter-spacing: .22em; color: #ffffff;">${otp}</div>
                <div style="margin-top: 14px; margin-bottom: 24px; font-size: 11.5px; color: rgba(255,255,255,.65);">&#9203; Expires in 5 minutes</div>
              </div>
              <p style="margin: 0; font-size: 11.5px; color: rgba(255,255,255,.7); text-align: center;">Didn't request this? You can safely ignore this email.</p>
    `);
}

export type ExpiryEmailEntityKind = "contract" | "license" | "audit";

/**
 * Contract / license / audit expiry reminder — same chrome as OTP,
 * countdown hero + frosted detail rows + white "Open …" CTA.
 */
export function renderExpiryReminderEmail(opts: {
	firstName: string;
	entityKind: ExpiryEmailEntityKind;
	entityName: string;
	department?: string | null;
	daysUntil: number;
	expiresAtLabel: string;
	actionUrl: string;
	autoRenew?: boolean;
}): string {
	const firstName = escapeHtml(opts.firstName || "there");
	const entityName = escapeHtml(opts.entityName);
	const department = opts.department ? escapeHtml(opts.department) : null;
	const expiresAtLabel = escapeHtml(opts.expiresAtLabel);
	const daysUntil = Number.isFinite(opts.daysUntil) ? opts.daysUntil : 0;
	const kindLabel =
		opts.entityKind === "license"
			? "license"
			: opts.entityKind === "audit"
				? "audit"
				: "contract";
	const kindTitle =
		opts.entityKind === "license"
			? "LICENSE"
			: opts.entityKind === "audit"
				? "AUDIT"
				: "CONTRACT";
	const actionVerb = opts.autoRenew
		? "is scheduled to auto-renew"
		: opts.entityKind === "audit"
			? "is due"
			: "is set to expire";
	const countdownLabel = opts.autoRenew
		? "DAYS UNTIL RENEWAL"
		: opts.entityKind === "audit"
			? "DAYS UNTIL DUE"
			: "DAYS UNTIL EXPIRY";
	const dateRowLabel =
		opts.entityKind === "audit"
			? "DUE"
			: opts.autoRenew
				? "RENEWS"
				: "EXPIRES";
	const ctaLabel =
		opts.entityKind === "license"
			? "Open license"
			: opts.entityKind === "audit"
				? "Open audit"
				: "Open contract";
	const deptClause = department ? ` in ${department}` : "";
	const helpText =
		opts.entityKind === "audit"
			? "Didn't expect this reminder? You can adjust reminder schedules from the audit's page in CAALM."
			: opts.entityKind === "license"
				? "Didn't expect this reminder? You can adjust reminder schedules from the license's page in CAALM."
				: "Didn't expect this reminder? You can adjust reminder schedules from the contract's page in CAALM.";

	const detailRows: Array<[string, string]> = [
		[kindTitle, entityName],
		...(department ? ([["DEPARTMENT", department]] as Array<[string, string]>) : []),
		[dateRowLabel, expiresAtLabel],
	];

	const rowsHtml = detailRows
		.map(
			([label, value], index) => `
                <tr>
                  <td style="padding: 12px 0; ${index < detailRows.length - 1 ? "border-bottom: 1px solid rgba(255,255,255,.12);" : ""} font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,.55); vertical-align: top; width: 38%;">${label}</td>
                  <td style="padding: 12px 0; ${index < detailRows.length - 1 ? "border-bottom: 1px solid rgba(255,255,255,.12);" : ""} font-size: 14px; font-weight: 700; color: #ffffff; text-align: right; vertical-align: top;">${value}</td>
                </tr>`,
		)
		.join("");

	return renderGridEmail(`
              <p style="margin: 0 0 10px 0; font-size: 20px; font-weight: 700; color: #ffffff;">Hello ${firstName},</p>
              <p style="margin: 0 0 28px 0; font-size: 15px; line-height: 1.55; color: rgba(255,255,255,.9);">The ${kindLabel} '<strong style="color:#ffffff;">${entityName}</strong>'${deptClause} ${actionVerb} in ${daysUntil} days.</p>
              <div style="text-align: center; margin: 8px 0 28px 0;">
                <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: rgba(255,255,255,.55); margin-bottom: 10px;">${countdownLabel}</div>
                <div style="font-size: 42px; font-weight: 800; color: #ffffff; line-height: 1; letter-spacing: -0.02em;">
                  <span style="display: inline-block; border-bottom: 3px solid #0BC7D4; padding-bottom: 4px;">${daysUntil}</span>
                  <span style="font-size: 22px; font-weight: 700; margin-left: 8px; vertical-align: 6px;">DAYS</span>
                </div>
              </div>
              <div style="background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 8px 18px; margin: 0 0 8px 0;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width: 100%;">${rowsHtml}
                </table>
              </div>
              ${brandButton(opts.actionUrl, `&#8599;&nbsp; ${ctaLabel}`)}
              <p style="margin: 0; font-size: 11.5px; line-height: 1.5; color: rgba(255,255,255,.7); text-align: center;">${helpText}</p>
    `);
}
