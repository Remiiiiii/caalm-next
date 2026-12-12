import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { toNotificationSessionUser } from "@/lib/notifications/session";
import { CACHE_KEYS } from "@/lib/services/cache-keys";
import CacheManager from "@/lib/services/cache-manager";
import { notificationService } from "@/lib/services/notificationService";

export async function GET(_request: NextRequest) {
	try {
		const currentUser = await getCurrentUser();
		if (!currentUser) {
			// Bell badge is best-effort; avoid 500s/401s that spam the console.
			return NextResponse.json({ success: true, data: { count: 0 }, count: 0 });
		}
		const userId = toNotificationSessionUser(currentUser).accountId;

		const cacheGeneration =
			await CacheManager.getNotificationsCacheGeneration(userId);
		const cacheKey = `${CACHE_KEYS.notifications.unreadCount(userId)}:v${cacheGeneration}`;

		const count = await CacheManager.withCache(
			"notifications",
			cacheKey,
			async () => notificationService.getUnreadCount(userId),
		);

		return NextResponse.json({ success: true, data: { count }, count });
	} catch (error: unknown) {
		console.error("Failed to get unread count:", error);

		// Bell badge is best-effort; avoid 500s that spam the client console
		return NextResponse.json({ success: true, data: { count: 0 }, count: 0 });
	}
}
