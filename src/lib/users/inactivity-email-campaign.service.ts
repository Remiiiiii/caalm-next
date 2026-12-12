import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { escapeHtml } from "@/lib/email/signature";
import { brandButton, renderBrandedEmail } from "@/lib/email/brand-layout";
import { mailgunService } from "@/lib/services/mailgun";
import {
	INACTIVITY_EMAIL_TYPE_KEYS,
	type InactivityEmailTouch,
	ensureInactivityEmailNotificationTypes,
} from "./inactivity-email-notification-types";
import { createResubscribeToken, resubscribeUrl } from "./inactivity-email-token";
import {
	getInactivityNudgeFeatureHighlight,
	getInactivityNudgeThresholdDays,
	isUserInactive,
	listInactivityNudgeUsers,
	type InactivityNudgeUser,
} from "./inactivity-nudge.service";

const DEFAULT_TOUCH2_GAP_DAYS = 7;
const DEFAULT_TOUCH3_GAP_DAYS = 7;

/** Reads INACTIVITY_EMAIL_TOUCH2_GAP_DAYS, defaulting to 7 when unset or invalid. */
export function getInactivityEmailTouch2GapDays(): number {
	const raw = Number.parseInt(
		process.env.INACTIVITY_EMAIL_TOUCH2_GAP_DAYS || "",
		10,
	);
	return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TOUCH2_GAP_DAYS;
}

/** Reads INACTIVITY_EMAIL_TOUCH3_GAP_DAYS, defaulting to 7 when unset or invalid. */
export function getInactivityEmailTouch3GapDays(): number {
	const raw = Number.parseInt(
		process.env.INACTIVITY_EMAIL_TOUCH3_GAP_DAYS || "",
		10,
	);
	return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TOUCH3_GAP_DAYS;
}

export type InactivityEmailSentTouches = Record<InactivityEmailTouch, boolean>;

export type InactivityEmailThresholds = {
	thresholdDays: number;
	touch2GapDays: number;
	touch3GapDays: number;
};

/**
 * Picks the single next-due touch for a user, cascading 1 -> 2 -> 3: a later
 * touch only fires once the one before it has actually been sent, so a daily
 * cron naturally sends at most one new email per user per run. Reuses
 * isUserInactive (not a re-derived day calculation) at each touch's own
 * cumulative day cutoff.
 */
export function determineNextEmailTouch(
	user: InactivityNudgeUser,
	sentTouches: InactivityEmailSentTouches,
	thresholds: InactivityEmailThresholds,
): InactivityEmailTouch | null {
	if (user.inactivityEmailOptedOut) return null;

	const touch2Cutoff = thresholds.thresholdDays + thresholds.touch2GapDays;
	const touch3Cutoff = touch2Cutoff + thresholds.touch3GapDays;

	if (!sentTouches[3] && sentTouches[2] && isUserInactive(user, touch3Cutoff)) {
		return 3;
	}
	if (!sentTouches[2] && sentTouches[1] && isUserInactive(user, touch2Cutoff)) {
		return 2;
	}
	if (!sentTouches[1] && isUserInactive(user, thresholds.thresholdDays)) {
		return 1;
	}
	return null;
}

function dashboardUrl(): string {
	const origin =
		process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "";
	return origin ? `${origin.replace(/\/$/, "")}/dashboard` : "/dashboard";
}

function firstNameOf(user: InactivityNudgeUser): string {
	return user.fullName?.trim().split(/\s+/)[0] || "there";
}

/** Direct per-user, per-touch existence check; never ages out like a capped bulk preload would. */
export async function hasAlreadySentInactivityEmail(
	userId: string,
	touch: InactivityEmailTouch,
): Promise<boolean> {
	const { tablesDB } = await createAdminClient();
	const tableId = appwriteConfig.notificationsCollectionId || "notifications";

	const existing = await tablesDB.listRows({
		databaseId: appwriteConfig.databaseId,
		tableId,
		queries: [
			Query.equal("type", INACTIVITY_EMAIL_TYPE_KEYS[touch]),
			Query.equal("userId", userId),
			Query.limit(1),
		],
	});

	return existing.rows.length > 0;
}

function buildTouchEmail(
	user: InactivityNudgeUser,
	touch: InactivityEmailTouch,
): { subject: string; text: string; html: string } {
	const firstName = escapeHtml(firstNameOf(user));
	const dashboard = dashboardUrl();

	if (touch === 1) {
		const subject = `Still want to stay in the loop, ${firstNameOf(user)}?`;
		const body = `Hey ${firstNameOf(user)}, It's been a little while since we last saw you around CAALM. No pressure at all—just wanted to check in and share one helpful update, tip, or highlight in case it's useful right now.`;
		return {
			subject,
			text: `${body}\n\nJump back in:\n${dashboard}`,
			html: renderBrandedEmail(
				"",
				`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">Hey ${firstName}, It's been a little while since we last saw you around CAALM. No pressure at all&mdash;just wanted to check in and share one helpful update, tip, or highlight in case it's useful right now.</p>
      ${brandButton(dashboard, "Jump Back In")}`,
			),
		};
	}

	if (touch === 2) {
		const highlight = getInactivityNudgeFeatureHighlight();
		const subject = "Here's what changed while you were away";
		const valueLine = highlight
			? `Since you last stopped by, we've rolled out ${highlight.feature} designed to make ${highlight.benefit} easier.`
			: "Since you last stopped by, we've rolled out improvements designed to make managing your contracts and documents easier.";
		const ctaLabel = highlight?.ctaLabel || "See What's New";
		const ctaUrl = highlight?.ctaUrl || dashboard;
		return {
			subject,
			text: `Hi ${firstNameOf(user)}, ${valueLine} If you've been on the fence or just got busy, this is a good place to pick back up.\n\n${ctaLabel}:\n${ctaUrl}`,
			html: renderBrandedEmail(
				"",
				`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">Hi ${firstName}, ${escapeHtml(valueLine)} If you've been on the fence or just got busy, this is a good place to pick back up.</p>
      ${brandButton(ctaUrl, ctaLabel)}`,
			),
		};
	}

	// touch 3
	const token = createResubscribeToken(user.$id);
	const keepLink = resubscribeUrl(token);
	const subject = `Should we keep sending these, ${firstNameOf(user)}?`;
	const body = `Hey ${firstNameOf(user)}, We haven't seen you open or click much lately, and we don't want to clutter your inbox. If you still want updates from CAALM, click below to stay on the list—otherwise, we'll pause these emails after this note.`;
	return {
		subject,
		text: `${body}\n\nKeep Me Subscribed:\n${keepLink}`,
		html: renderBrandedEmail(
			"",
			`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">Hey ${firstName}, We haven't seen you open or click much lately, and we don't want to clutter your inbox. If you still want updates from CAALM, click below to stay on the list&mdash;otherwise, we'll pause these emails after this note.</p>
      ${brandButton(keepLink, "Keep Me Subscribed")}`,
		),
	};
}

async function sendInactivityEmailTouchToUser(
	user: InactivityNudgeUser,
	touch: InactivityEmailTouch,
	thresholdDays: number,
): Promise<void> {
	if (!user.email) {
		throw new Error(`no_email:${user.$id}`);
	}

	const { subject, text, html } = buildTouchEmail(user, touch);
	await mailgunService.sendEmail({ to: user.email, subject, text, html });

	const { notificationService } = await import(
		"@/lib/services/notificationService"
	);
	await notificationService.createNotification({
		type: INACTIVITY_EMAIL_TYPE_KEYS[touch],
		userId: user.$id,
		title: subject,
		message: "Inactivity email drip touch sent.",
		priority: "low",
		metadata: {
			userId: user.$id,
			channel: "email",
			touch,
			thresholdDays,
			lastActiveAt: user.lastActiveAt,
		},
	});
}

export type InactivityEmailCampaignDeps = {
	ensureTypes: () => Promise<void>;
	listUsers: () => Promise<InactivityNudgeUser[]>;
	/** Checks existence directly per candidate+touch so dedup never ages out behind a capped preload. */
	hasAlreadySent: (
		userId: string,
		touch: InactivityEmailTouch,
	) => Promise<boolean>;
	sendTouch: (
		user: InactivityNudgeUser,
		touch: InactivityEmailTouch,
		thresholdDays: number,
	) => Promise<void>;
};

export type InactivityEmailCampaignStats = {
	scanned: number;
	sent: Record<InactivityEmailTouch, number>;
	skipped: number;
};

const defaultDeps: InactivityEmailCampaignDeps = {
	ensureTypes: ensureInactivityEmailNotificationTypes,
	listUsers: listInactivityNudgeUsers,
	hasAlreadySent: hasAlreadySentInactivityEmail,
	sendTouch: sendInactivityEmailTouchToUser,
};

export async function processInactivityEmailCampaign(
	deps: Partial<InactivityEmailCampaignDeps> = {},
): Promise<InactivityEmailCampaignStats> {
	const resolved: InactivityEmailCampaignDeps = { ...defaultDeps, ...deps };
	const thresholds: InactivityEmailThresholds = {
		thresholdDays: getInactivityNudgeThresholdDays(),
		touch2GapDays: getInactivityEmailTouch2GapDays(),
		touch3GapDays: getInactivityEmailTouch3GapDays(),
	};
	await resolved.ensureTypes();

	const users = await resolved.listUsers();

	const stats: InactivityEmailCampaignStats = {
		scanned: users.length,
		sent: { 1: 0, 2: 0, 3: 0 },
		skipped: 0,
	};

	for (const user of users) {
		if (!user.$id) continue;

		const sentTouches: InactivityEmailSentTouches = {
			1: await resolved.hasAlreadySent(user.$id, 1),
			2: await resolved.hasAlreadySent(user.$id, 2),
			3: await resolved.hasAlreadySent(user.$id, 3),
		};

		const touch = determineNextEmailTouch(user, sentTouches, thresholds);
		if (!touch) continue;

		try {
			await resolved.sendTouch(user, touch, thresholds.thresholdDays);
			stats.sent[touch] += 1;
		} catch (error) {
			console.error(
				`[inactivity-email-campaign] failed to send touch ${touch} to user ${user.$id}`,
				error,
			);
			stats.skipped += 1;
		}
	}

	return stats;
}
