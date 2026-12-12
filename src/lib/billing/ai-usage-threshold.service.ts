import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	type AiUsageThresholdPercent,
	aiUsageThresholdSentKey,
	parseAiUsageThresholdMetadata,
} from "./ai-usage-threshold-notice";
import {
	AI_USAGE_THRESHOLD_TYPE_KEY,
	ensureAiUsageThresholdNotificationTypes,
} from "./ai-usage-threshold-notification-types";
import { monthKey } from "./aiExtractionQuota";

const THRESHOLD_PERCENTS: AiUsageThresholdPercent[] = [50, 75, 100];

// CreateNotificationRequest only accepts low/medium/high (no "urgent").
const PRIORITY_BY_THRESHOLD: Record<
	AiUsageThresholdPercent,
	"medium" | "high"
> = {
	50: "medium",
	75: "high",
	100: "high",
};

/**
 * Thresholds this consumption call newly crossed (not already crossed before it).
 * Monotonic counter within a billing period, so each threshold fires at most once
 * per period purely from this check — the DB-backed dedup in the notifier below
 * is the belt-and-suspenders guard against concurrent/replayed calls.
 */
export function thresholdsNewlyCrossed(
	previousUsed: number,
	nextUsed: number,
	limit: number,
): AiUsageThresholdPercent[] {
	if (!Number.isFinite(limit) || limit <= 0) return [];
	return THRESHOLD_PERCENTS.filter((pct) => {
		const requiredCount = Math.ceil((limit * pct) / 100);
		return previousUsed < requiredCount && nextUsed >= requiredCount;
	});
}

export type AiUsageThresholdRecipient = { userId: string };

export async function listAiUsageThresholdRecipients(
	orgId: string,
): Promise<AiUsageThresholdRecipient[]> {
	const { getAllAdmins, getAllSuperAdmins } = await import(
		"@/lib/utils/get-users-by-role"
	);

	const [supers, admins] = await Promise.all([
		getAllSuperAdmins(orgId).catch(() => []),
		getAllAdmins(orgId).catch(() => []),
	]);

	const byUserId = new Map<string, AiUsageThresholdRecipient>();
	for (const user of [...supers, ...admins]) {
		const userId = String((user as { $id?: string })?.$id || "").trim();
		if (!userId || byUserId.has(userId)) continue;
		byUserId.set(userId, { userId });
	}

	return [...byUserId.values()];
}

async function loadAiUsageThresholdSentKeys(): Promise<Set<string>> {
	const { tablesDB } = await createAdminClient();
	const tableId = appwriteConfig.notificationsCollectionId || "notifications";
	const sent = new Set<string>();

	const existing = await tablesDB.listRows({
		databaseId: appwriteConfig.databaseId,
		tableId,
		queries: [
			Query.equal("type", AI_USAGE_THRESHOLD_TYPE_KEY),
			Query.orderDesc("$createdAt"),
			Query.limit(500),
		],
	});

	for (const row of existing.rows) {
		const parsed = parseAiUsageThresholdMetadata(
			(row as { metadata?: string }).metadata,
		);
		if (parsed) {
			sent.add(aiUsageThresholdSentKey(parsed));
		}
	}

	return sent;
}

function percentLabel(pct: AiUsageThresholdPercent): string {
	return pct === 100 ? "100%" : `${pct}%`;
}

function formatDateLabel(dateIso: string): string {
	return new Date(dateIso).toLocaleDateString("en-US", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

export type NotifyAiUsageThresholdsCrossedInput = {
	orgId: string;
	used: number;
	limit: number;
	thresholds: AiUsageThresholdPercent[];
};

export async function notifyAiUsageThresholdsCrossed(
	input: NotifyAiUsageThresholdsCrossedInput,
): Promise<void> {
	if (input.thresholds.length === 0) return;

	await ensureAiUsageThresholdNotificationTypes();

	const [org, recipients, sentKeys] = await Promise.all([
		(await import("@/lib/rbac/organizations")).getOrganization(input.orgId),
		listAiUsageThresholdRecipients(input.orgId),
		loadAiUsageThresholdSentKeys(),
	]);
	if (!org || recipients.length === 0) return;

	const billingPeriod = monthKey();
	const { notificationService } = await import(
		"@/lib/services/notificationService"
	);
	const { getSubscriptionLabelParts, normalizePricingTier } = await import(
		"@/lib/billing/entitlements"
	);
	const { TIER_MONTHLY_PRICE_USD } = await import("@/lib/stripe/prices");

	const labelParts = getSubscriptionLabelParts({
		tier: org.subscriptionTier,
		billingStatus: org.billingStatus,
		orgStatus: org.status,
		currentPeriodEnd: org.currentPeriodEnd,
	});
	const price =
		TIER_MONTHLY_PRICE_USD[normalizePricingTier(org.subscriptionTier)];
	const planLabel = labelParts.isTrial
		? `${labelParts.planName} Trial`
		: price != null
			? `${labelParts.planName} $${price}/mo`
			: labelParts.planName;
	const renewsAt = org.currentPeriodEnd
		? formatDateLabel(org.currentPeriodEnd)
		: null;
	// Only trialing orgs get a calendar — "Renews" (paid) isn't a deadline.
	const dueAt = labelParts.isTrial ? (org.currentPeriodEnd ?? null) : null;

	for (const thresholdPercent of input.thresholds) {
		const sentKey = aiUsageThresholdSentKey({
			organizationId: input.orgId,
			billingPeriod,
			thresholdPercent,
		});
		if (sentKeys.has(sentKey)) continue;

		const label = percentLabel(thresholdPercent);
		const title =
			thresholdPercent === 100
				? "AI usage limit reached"
				: `AI usage at ${label}`;
		const message =
			thresholdPercent === 100
				? `${org.name} has used its full AI extraction allowance (${input.used}/${input.limit}) for this trial period.`
				: `${org.name} has used ${label} of its AI extraction allowance (${input.used}/${input.limit}) for this billing period.`;

		for (const recipient of recipients) {
			await notificationService.createNotification({
				type: AI_USAGE_THRESHOLD_TYPE_KEY,
				userId: recipient.userId,
				title,
				message,
				priority: PRIORITY_BY_THRESHOLD[thresholdPercent],
				actionUrl: "/dashboard/billing",
				actionText: "View usage",
				...(dueAt ? { dueAt } : {}),
				metadata: {
					organizationId: input.orgId,
					organizationName: org.name,
					billingPeriod,
					thresholdPercent,
					used: input.used,
					limit: input.limit,
					planLabel,
					isTrial: labelParts.isTrial,
					renewsAt,
				},
			});
		}
		sentKeys.add(sentKey);
	}
}
