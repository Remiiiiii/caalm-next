import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { toNotificationSessionUser } from "@/lib/notifications/session";
import { notificationService } from "@/lib/services/notificationService";

export async function PUT(_request: NextRequest) {
	try {
		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const session = toNotificationSessionUser(currentUser);

		await notificationService.markAllAsRead(session.accountId);
		if (session.profileId !== session.accountId) {
			await notificationService.markAllAsRead(session.profileId);
		}

		return NextResponse.json({ success: true });
	} catch (error) {
		console.error("Failed to mark all notifications as read:", error);
		return NextResponse.json(
			{ error: "Failed to mark all notifications as read" },
			{ status: 500 },
		);
	}
}
