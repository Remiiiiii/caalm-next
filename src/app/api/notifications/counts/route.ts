import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { toNotificationSessionUser } from "@/lib/notifications/session";
import type { NotificationView } from "@/lib/services/notificationService";
import { notificationService } from "@/lib/services/notificationService";

const VALID_VIEWS: NotificationView[] = ["inbox", "action", "snoozed", "done"];

export async function GET(request: NextRequest) {
	try {
		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const userId = toNotificationSessionUser(currentUser).accountId;

		const { searchParams } = new URL(request.url);
		const viewParam = searchParams.get("view") || "inbox";
		const view = (
			VALID_VIEWS.includes(viewParam as NotificationView) ? viewParam : "inbox"
		) as NotificationView;

		const counts = await notificationService.getNotificationCounts(
			userId,
			view,
		);

		return NextResponse.json({ success: true, data: counts });
	} catch (error) {
		console.error("Failed to fetch notification counts:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to fetch notification counts" },
			{ status: 500 },
		);
	}
}
