import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite/admin";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	ownsNotification,
	toNotificationSessionUser,
} from "@/lib/notifications/session";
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
