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

export type TrialExpiryWarningDeps = {
	ensureTypes: () => Promise<void>;
	listOrgs: () => Promise<Organization[]>;
	loadSentKeys: () => Promise<Set<string>>;
	sendWarning: (org: Organization) => Promise<void>;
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

function formatTrialEndDate(dateIso: string): string {
	return new Date(dateIso).toLocaleDateString("en-US", {
		year: "numeric",
		month: "long",
		day: "numeric",
	});
}

const defaultDeps: TrialExpiryWarningDeps = {
	ensureTypes: ensureTrialExpiryWarningNotificationTypes,
	listOrgs: listOrganizations,
	loadSentKeys: loadTrialExpiryWarningSentKeys,
	sendWarning: async (org) => {
		const { notificationService } = await import(
			"@/lib/services/notificationService"
		);
		const trialEndsAt = org.currentPeriodEnd as string;
		await notificationService.createNotification({
			type: TRIAL_EXPIRY_WARNING_TYPE_KEY,
			userId: org.createdBy,
			title: "Your trial ends in 7 days",
			message: `${org.name}'s trial ends on ${formatTrialEndDate(
				trialEndsAt,
			)}. Choose a plan to keep access without interruption.`,
			priority: "high",
			actionUrl: "/dashboard/billing",
			actionText: "View billing",
			metadata: buildTrialExpiryWarningMetadataObject(org.$id),
		});
	},
};

function buildTrialExpiryWarningMetadataObject(
	organizationId: string,
): Record<string, unknown> {
	return {
		organizationId,
		thresholdDays: TRIAL_WARNING_THRESHOLD_DAYS,
	};
}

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

		if (!org.createdBy) {
			stats.skipped += 1;
			continue;
		}

		const sentKey = trialExpiryWarningSentKey({
			organizationId: org.$id,
			thresholdDays: TRIAL_WARNING_THRESHOLD_DAYS,
		});
		if (sentKeys.has(sentKey)) {
			stats.skipped += 1;
			continue;
		}

		try {
			await resolved.sendWarning(org);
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
