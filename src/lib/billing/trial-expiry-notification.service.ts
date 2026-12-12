import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { listOrganizations, type Organization } from "@/lib/rbac/organizations";
import {
	parseTrialExpiryWarningMetadata,
	trialExpiryWarningSentKey,
} from "./trial-expiry-notice";
import {
	ensureTrialExpiryWarningNotificationTypes,
	TRIAL_EXPIRY_WARNING_TYPE_KEY,
} from "./trial-expiry-notification-types";

const TRIAL_WARNING_THRESHOLD_DAYS = 7;

export type TrialExpiryWarningStats = {
	scanned: number;
	eligible: number;
	sent: number;
	skipped: number;
};

export type TrialExpiryWarningRecipient = {
	userId: string;
};

export type TrialExpiryWarningDeps = {
	ensureTypes: () => Promise<void>;
	listOrgs: () => Promise<Organization[]>;
	loadSentKeys: () => Promise<Set<string>>;
	listRecipients: (orgId: string) => Promise<TrialExpiryWarningRecipient[]>;
	sendWarning: (
		org: Organization,
		recipients: TrialExpiryWarningRecipient[],
	) => Promise<void>;
};

function daysUntilDate(dateIso: string | null | undefined): number | null {
	if (!dateIso) return null;
	const raw = dateIso.split("T")[0];
	const [y, m, d] = raw.split("-").map(Number);
	if (!y || !m || !d) return null;
	const target = new Date(y, m - 1, d);
	target.setHours(0, 0, 0, 0);
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	return Math.floor((target.getTime() - today.getTime()) / 86_400_000);
}

export function isTrialExpiringInSevenDays(org: Organization): boolean {
	if (org.billingStatus !== "trialing") return false;
	const days = daysUntilDate(org.currentPeriodEnd);
	return days != null && days === TRIAL_WARNING_THRESHOLD_DAYS;
}

export async function loadTrialExpiryWarningSentKeys(): Promise<Set<string>> {
	const { tablesDB } = await createAdminClient();
	const tableId = appwriteConfig.notificationsCollectionId || "notifications";
	const sent = new Set<string>();

	const existing = await tablesDB.listRows({
		databaseId: appwriteConfig.databaseId,
		tableId,
		queries: [
			Query.equal("type", TRIAL_EXPIRY_WARNING_TYPE_KEY),
			Query.orderDesc("$createdAt"),
			Query.limit(500),
		],
	});

	for (const row of existing.rows) {
		const parsed = parseTrialExpiryWarningMetadata(
			(row as { metadata?: string }).metadata,
		);
		if (parsed) {
			sent.add(trialExpiryWarningSentKey(parsed));
		}
	}

	return sent;
}

/** Exact end date with weekday so admins can plan around weekends (trial-notice best practice). */
export function formatTrialEndDate(dateIso: string): string {
	return new Date(dateIso).toLocaleDateString("en-US", {
		weekday: "long",
		year: "numeric",
		month: "long",
		day: "numeric",
	});
}

/**
 * Org Admins + Super Admins for this tenant only.
 * Regular members and managers are not trial-billing recipients.
 */
export async function listTrialExpiryWarningRecipients(
	orgId: string,
): Promise<TrialExpiryWarningRecipient[]> {
	const { getAllAdmins, getAllSuperAdmins } = await import(
		"@/lib/utils/get-users-by-role"
	);

	const [supers, admins] = await Promise.all([
		getAllSuperAdmins(orgId).catch(() => []),
		getAllAdmins(orgId).catch(() => []),
	]);

	const byUserId = new Map<string, TrialExpiryWarningRecipient>();
	for (const user of [...supers, ...admins]) {
		const userId = String(user?.$id || "").trim();
		if (!userId || byUserId.has(userId)) continue;
		byUserId.set(userId, { userId });
	}

	return [...byUserId.values()];
}

export function buildTrialExpiryWarningContent(org: Organization): {
	title: string;
	message: string;
	dueAt: string;
	metadata: Record<string, unknown>;
} {
	const trialEndsAt = org.currentPeriodEnd as string;
	const daysRemaining = TRIAL_WARNING_THRESHOLD_DAYS;
	const endLabel = formatTrialEndDate(trialEndsAt);
	return {
		title: `Your trial ends in ${daysRemaining} days`,
		message: `${org.name}'s trial ends on ${endLabel} (${daysRemaining} days left). Choose a plan on Billing to keep access without interruption. If you do nothing, paid features stop when the trial ends.`,
		dueAt: trialEndsAt,
		metadata: {
			organizationId: org.$id,
			organizationName: org.name,
			thresholdDays: daysRemaining,
			daysRemaining,
			trialEndsAt,
			actionUrl: "/dashboard/billing",
			actionText: "Choose a plan",
		},
	};
}

async function sendTrialExpiryWarningToRecipients(
	org: Organization,
	recipients: TrialExpiryWarningRecipient[],
): Promise<void> {
	const { notificationService } = await import(
		"@/lib/services/notificationService"
	);
	const { title, message, dueAt, metadata } =
		buildTrialExpiryWarningContent(org);

	for (const recipient of recipients) {
		await notificationService.createNotification({
			type: TRIAL_EXPIRY_WARNING_TYPE_KEY,
			userId: recipient.userId,
			title,
			message,
			priority: "high",
			actionUrl: "/dashboard/billing",
			actionText: "Choose a plan",
			dueAt,
			metadata,
		});
	}
}

const defaultDeps: TrialExpiryWarningDeps = {
	ensureTypes: ensureTrialExpiryWarningNotificationTypes,
	listOrgs: listOrganizations,
	loadSentKeys: loadTrialExpiryWarningSentKeys,
	listRecipients: listTrialExpiryWarningRecipients,
	sendWarning: sendTrialExpiryWarningToRecipients,
};

export async function processTrialExpiryWarnings(
	deps: Partial<TrialExpiryWarningDeps> = {},
): Promise<TrialExpiryWarningStats> {
	const resolved: TrialExpiryWarningDeps = { ...defaultDeps, ...deps };
	await resolved.ensureTypes();

	const [orgs, sentKeys] = await Promise.all([
		resolved.listOrgs(),
		resolved.loadSentKeys(),
	]);

	const stats: TrialExpiryWarningStats = {
		scanned: orgs.length,
		eligible: 0,
		sent: 0,
		skipped: 0,
	};

	for (const org of orgs) {
		if (!isTrialExpiringInSevenDays(org)) continue;
		stats.eligible += 1;

		const sentKey = trialExpiryWarningSentKey({
			organizationId: org.$id,
			thresholdDays: TRIAL_WARNING_THRESHOLD_DAYS,
		});
		if (sentKeys.has(sentKey)) {
			stats.skipped += 1;
			continue;
		}

		const recipients = await resolved.listRecipients(org.$id);
		if (recipients.length === 0) {
			stats.skipped += 1;
			continue;
		}

		try {
			await resolved.sendWarning(org, recipients);
			sentKeys.add(sentKey);
			stats.sent += 1;
		} catch (error) {
			console.error(
				`[trial-expiry-warning] failed to notify for org ${org.$id}`,
				error,
			);
			stats.skipped += 1;
		}
	}

	return stats;
}
