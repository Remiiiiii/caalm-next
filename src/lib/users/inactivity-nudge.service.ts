import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	ensureInactivityNudgeNotificationTypes,
	INACTIVITY_NUDGE_TYPE_KEY,
} from "./inactivity-nudge-notification-types";

const DEFAULT_INACTIVITY_NUDGE_THRESHOLD_DAYS = 14;
const USERS_PAGE_SIZE = 100;

export type InactivityNudgeFeatureHighlight = {
	feature: string;
	benefit: string;
	ctaLabel: string;
	ctaUrl: string;
};

/** Set all four INACTIVITY_NUDGE_FEATURE_* env vars to swap in a "what's new" message. */
export function getInactivityNudgeFeatureHighlight(): InactivityNudgeFeatureHighlight | null {
	const feature = process.env.INACTIVITY_NUDGE_FEATURE;
	const benefit = process.env.INACTIVITY_NUDGE_FEATURE_BENEFIT;
	const ctaLabel = process.env.INACTIVITY_NUDGE_FEATURE_CTA_LABEL;
	const ctaUrl = process.env.INACTIVITY_NUDGE_FEATURE_CTA_URL;
	if (!feature || !benefit || !ctaLabel || !ctaUrl) return null;
	return { feature, benefit, ctaLabel, ctaUrl };
}

export type InactivityNudgeStats = {
	scanned: number;
	eligible: number;
	sent: number;
	skipped: number;
};

export type InactivityNudgeUser = {
	$id: string;
	lastActiveAt?: string;
	email?: string;
	fullName?: string;
	/**
	 * shortcut: assumes a users.inactivityEmailOptedOut boolean column that
	 * does not exist yet (pending appwrite-schema-sync + human approval).
	 * Until then this always reads undefined/falsy from Appwrite.
	 */
	inactivityEmailOptedOut?: boolean;
};

export type InactivityNudgeDeps = {
	ensureTypes: () => Promise<void>;
	listUsers: () => Promise<InactivityNudgeUser[]>;
	/** Checks existence directly per candidate so dedup never ages out behind a capped preload. */
	hasAlreadySent: (userId: string) => Promise<boolean>;
	sendNudge: (user: InactivityNudgeUser, thresholdDays: number) => Promise<void>;
};

/** Reads INACTIVITY_NUDGE_THRESHOLD_DAYS, defaulting to 14 when unset or invalid. */
export function getInactivityNudgeThresholdDays(): number {
	const raw = Number.parseInt(
		process.env.INACTIVITY_NUDGE_THRESHOLD_DAYS || "",
		10,
	);
	return Number.isFinite(raw) && raw > 0
		? raw
		: DEFAULT_INACTIVITY_NUDGE_THRESHOLD_DAYS;
}

function daysSinceDate(dateIso: string | null | undefined): number | null {
	if (!dateIso) return null;
	const target = new Date(dateIso);
	if (Number.isNaN(target.getTime())) return null;
	target.setHours(0, 0, 0, 0);
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	return Math.floor((today.getTime() - target.getTime()) / 86_400_000);
}

/** True once a user's last-active day is on or past the inactivity threshold. */
export function isUserInactive(
	user: InactivityNudgeUser,
	thresholdDays: number,
): boolean {
	const days = daysSinceDate(user.lastActiveAt);
	return days != null && days >= thresholdDays;
}

/**
 * Lists every user (paginated), unlike listAllUsers() which Appwrite caps at
 * its default page size when no Query.limit is given.
 */
export async function listInactivityNudgeUsers(): Promise<
	InactivityNudgeUser[]
> {
	const { tablesDB } = await createAdminClient();
	const databaseId = appwriteConfig.databaseId || "default-db";
	const tableId = appwriteConfig.usersCollectionId || "users";

	const users: InactivityNudgeUser[] = [];
	let offset = 0;
	while (true) {
		const page = await tablesDB.listRows({
			databaseId,
			tableId,
			queries: [Query.limit(USERS_PAGE_SIZE), Query.offset(offset)],
		});
		for (const row of page.rows) {
			const flat = row as {
				$id?: string;
				$updatedAt?: string;
				$createdAt?: string;
				email?: string;
				fullName?: string;
				inactivityEmailOptedOut?: boolean;
			};
			users.push({
				$id: String(flat.$id || ""),
				lastActiveAt: flat.$updatedAt || flat.$createdAt,
				email: flat.email,
				fullName: flat.fullName,
				inactivityEmailOptedOut: flat.inactivityEmailOptedOut,
			});
		}
		if (page.rows.length < USERS_PAGE_SIZE) break;
		offset += USERS_PAGE_SIZE;
	}

	return users;
}

/** Direct per-user existence check; never ages out like a capped bulk preload would. */
export async function hasAlreadySentInactivityNudge(
	userId: string,
): Promise<boolean> {
	const { tablesDB } = await createAdminClient();
	const tableId = appwriteConfig.notificationsCollectionId || "notifications";

	const existing = await tablesDB.listRows({
		databaseId: appwriteConfig.databaseId,
		tableId,
		queries: [
			Query.equal("type", INACTIVITY_NUDGE_TYPE_KEY),
			Query.equal("userId", userId),
			Query.limit(1),
		],
	});

	return existing.rows.length > 0;
}

async function sendInactivityNudgeToUser(
	user: InactivityNudgeUser,
	thresholdDays: number,
): Promise<void> {
	const { notificationService } = await import(
		"@/lib/services/notificationService"
	);

	const featureHighlight = getInactivityNudgeFeatureHighlight();

	await notificationService.createNotification({
		type: INACTIVITY_NUDGE_TYPE_KEY,
		userId: user.$id,
		title: "We miss you",
		message:
			"It's been a while since you've been active. Come back when you're ready, and let us know why you stepped away.",
		priority: "medium",
		metadata: {
			userId: user.$id,
			thresholdDays,
			lastActiveAt: user.lastActiveAt,
			...(featureHighlight ? { featureHighlight } : {}),
		},
	});
}

const defaultDeps: InactivityNudgeDeps = {
	ensureTypes: ensureInactivityNudgeNotificationTypes,
	listUsers: listInactivityNudgeUsers,
	hasAlreadySent: hasAlreadySentInactivityNudge,
	sendNudge: sendInactivityNudgeToUser,
};

export async function processInactivityNudges(
	deps: Partial<InactivityNudgeDeps> = {},
): Promise<InactivityNudgeStats> {
	const resolved: InactivityNudgeDeps = { ...defaultDeps, ...deps };
	const thresholdDays = getInactivityNudgeThresholdDays();
	await resolved.ensureTypes();

	const users = await resolved.listUsers();

	const stats: InactivityNudgeStats = {
		scanned: users.length,
		eligible: 0,
		sent: 0,
		skipped: 0,
	};

	for (const user of users) {
		if (!user.$id || !isUserInactive(user, thresholdDays)) continue;
		stats.eligible += 1;

		if (await resolved.hasAlreadySent(user.$id)) {
			stats.skipped += 1;
			continue;
		}

		try {
			await resolved.sendNudge(user, thresholdDays);
			stats.sent += 1;
		} catch (error) {
			console.error(
				`[inactivity-nudge] failed to notify user ${user.$id}`,
				error,
			);
			stats.skipped += 1;
		}
	}

	return stats;
}
