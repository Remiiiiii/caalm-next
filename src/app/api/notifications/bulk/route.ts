import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite/admin";
import { appwriteConfig } from "@/lib/appwrite/config";
import { broadcastNotificationToUser } from "@/lib/notifications/broadcastNotification";
import {
	ownsNotification,
	toNotificationSessionUser,
} from "@/lib/notifications/session";
import { validateSnoozeUntil } from "@/lib/notifications/snooze";
import CacheManager from "@/lib/services/cache-manager";
import { notificationService } from "@/lib/services/notificationService";

const VALID_ACTIONS = ["read", "unread", "done", "snooze", "delete"] as const;
type BulkAction = (typeof VALID_ACTIONS)[number];

/**
 * Bulk notification actions (spec §7.3). Every id must belong to the
 * session user, or the whole request fails with 404 — no partial writes.
 */
export async function POST(request: NextRequest) {
	try {
		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const session = toNotificationSessionUser(currentUser);

		const body = await request.json().catch(() => ({}));
		const ids: unknown = body.ids;
		const action: unknown = body.action;

		if (
			!Array.isArray(ids) ||
			ids.length === 0 ||
			ids.length > 100 ||
			!ids.every((id) => typeof id === "string")
		) {
			return NextResponse.json(
				{ error: "ids must be an array of 1-100 strings" },
				{ status: 400 },
			);
		}
		if (
			typeof action !== "string" ||
			!VALID_ACTIONS.includes(action as BulkAction)
		) {
			return NextResponse.json(
				{ error: `action must be one of ${VALID_ACTIONS.join(", ")}` },
				{ status: 400 },
			);
		}

		let snoozeUntil: string | null | undefined;
		if (action === "snooze") {
			snoozeUntil = validateSnoozeUntil(body.snoozeUntil);
			if (snoozeUntil === undefined) {
				return NextResponse.json(
					{ error: "snoozeUntil must be a future ISO date within one year" },
					{ status: 400 },
				);
			}
		}

		// Load + ownership-check every id first; fail the whole request on any mismatch.
		const notifications = await Promise.all(
			(ids as string[]).map((id) =>
				notificationService.getNotificationById(id),
			),
		);
		for (const notification of notifications) {
			if (!notification || !ownsNotification(notification, session)) {
				return NextResponse.json(
					{ error: "Notification not found" },
					{ status: 404 },
				);
			}
		}

		const { tablesDB } = await createAdminClient();
		const databaseId = appwriteConfig.databaseId;
		const tableId = appwriteConfig.notificationsCollectionId || "notifications";

		const data: Record<string, unknown> | null =
			action === "read"
				? { read: true }
				: action === "unread"
					? { read: false }
					: action === "done"
						? { doneAt: new Date().toISOString() }
						: action === "snooze"
							? { snoozedUntil: snoozeUntil }
							: null;

		if (action === "delete") {
			await Promise.all(
				(ids as string[]).map((id) =>
					tablesDB.deleteRow({ databaseId, tableId, rowId: id }),
				),
			);
		} else if (data) {
			await Promise.all(
				(ids as string[]).map((id) =>
					tablesDB.updateRow({ databaseId, tableId, rowId: id, data }),
				),
			);
		}

		const userIds = new Set(
			notifications.map((n) => String(n?.userId || "")).filter(Boolean),
		);
		await Promise.all(
			[...userIds].map(async (userId) => {
				try {
					await CacheManager.invalidateNotifications(userId);
				} catch (cacheError) {
					console.warn(
						"Could not invalidate cache after bulk action (non-critical):",
						cacheError,
					);
				}
				await broadcastNotificationToUser(userId, { bulkAction: action, ids });
			}),
		);

		return NextResponse.json({ success: true, updated: (ids as string[]).length });
	} catch (error) {
		console.error("Failed bulk notification action:", error);
		return NextResponse.json(
			{ error: "Failed to apply bulk action" },
			{ status: 500 },
		);
	}
}
