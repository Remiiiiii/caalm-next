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

export async function DELETE(
	_request: NextRequest,
	{ params }: { params: Promise<{ notificationId: string }> },
) {
	try {
		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const session = toNotificationSessionUser(currentUser);

		const resolvedParams = await params;
		const { notificationId } = resolvedParams;

		if (!notificationId) {
			return NextResponse.json(
				{ error: "Notification ID is required" },
				{ status: 400 },
			);
		}

		const notification =
			await notificationService.getNotificationById(notificationId);
		if (!notification || !ownsNotification(notification, session)) {
			return NextResponse.json(
				{ error: "Notification not found" },
				{ status: 404 },
			);
		}
		const userId = String(notification.userId || "");

		const { tablesDB } = await createAdminClient();

		// Delete the notification
		await tablesDB.deleteRow({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.notificationsCollectionId || "notifications",
			rowId: notificationId,
		});

		// Invalidate cache immediately for instant UI update
		if (userId) {
			try {
				await CacheManager.invalidateNotifications(userId);
				console.log(
					`[SERVER] Invalidated notification cache for userId: ${userId} after deletion`,
				);
			} catch (cacheError) {
				console.warn(
					"Could not invalidate cache after deletion (non-critical):",
					cacheError,
				);
			}
		}

		return NextResponse.json({ success: true });
	} catch (error) {
		console.error("Failed to delete notification:", error);
		return NextResponse.json(
			{ error: "Failed to delete notification" },
			{ status: 500 },
		);
	}
}

/**
 * Split-view inbox actions (spec §7.3): mark read/unread, mark done/move to
 * inbox, snooze. Body: { read?, done?, snoozeUntil? (ISO string | null) }.
 */
export async function PATCH(
	request: NextRequest,
	{ params }: { params: Promise<{ notificationId: string }> },
) {
	try {
		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const session = toNotificationSessionUser(currentUser);

		const { notificationId } = await params;
		if (!notificationId) {
			return NextResponse.json(
				{ error: "Notification ID is required" },
				{ status: 400 },
			);
		}

		const notification =
			await notificationService.getNotificationById(notificationId);
		if (!notification || !ownsNotification(notification, session)) {
			return NextResponse.json(
				{ error: "Notification not found" },
				{ status: 404 },
			);
		}

		const body = await request.json().catch(() => ({}));
		const data: Record<string, unknown> = {};

		if (typeof body.read === "boolean") {
			data.read = body.read;
		}
		if (typeof body.done === "boolean") {
			data.doneAt = body.done ? new Date().toISOString() : null;
		}
		if ("snoozeUntil" in body) {
			const snoozeUntil = validateSnoozeUntil(body.snoozeUntil);
			if (snoozeUntil === undefined) {
				return NextResponse.json(
					{
						error:
							"snoozeUntil must be a future ISO date within one year, or null",
					},
					{ status: 400 },
				);
			}
			data.snoozedUntil = snoozeUntil;
		}

		if (Object.keys(data).length === 0) {
			return NextResponse.json(
				{ error: "Nothing to update" },
				{ status: 400 },
			);
		}

		const { tablesDB } = await createAdminClient();
		const updated = await tablesDB.updateRow({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.notificationsCollectionId || "notifications",
			rowId: notificationId,
			data,
		});

		const userId = String(notification.userId || "");
		try {
			await CacheManager.invalidateNotifications(userId);
		} catch (cacheError) {
			console.warn(
				"Could not invalidate cache after update (non-critical):",
				cacheError,
			);
		}
		await broadcastNotificationToUser(
			userId,
			updated as unknown as Record<string, unknown>,
		);

		return NextResponse.json({ success: true, data: updated });
	} catch (error) {
		console.error("Failed to update notification:", error);
		return NextResponse.json(
			{ error: "Failed to update notification" },
			{ status: 500 },
		);
	}
}
