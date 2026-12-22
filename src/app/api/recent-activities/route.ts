import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getRecentActivities } from "@/lib/actions/recentActivity.actions";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { CACHE_KEYS } from "@/lib/services/cache-keys";
import CacheManager from "@/lib/services/cache-manager";

export async function GET(request: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(request, {
		permission: [
			PERMISSIONS.CONTRACTS.VIEW,
			PERMISSIONS.SETTINGS.VIEW,
			PERMISSIONS.AUDIT.VIEW,
		],
	});
	if (denied) return denied;
	// Activities are always read from the caller's verified org
	const orgId = context.orgId;
	if (!orgId) {
		return NextResponse.json(
			{ error: "Organization context required" },
			{ status: 400 },
		);
	}

	try {
		const { searchParams } = new URL(request.url);
		const limit = parseInt(searchParams.get("limit") || "15", 10);

		console.log("Fetching recent activities with limit:", limit);

		// Cache key for recent activities
		const cacheKey = `${CACHE_KEYS.recentActivities.list(limit)}:${orgId}`;

		// Fetch recent activities with caching (2 minutes TTL)
		const activities = await CacheManager.withCache(
			"recent-activities",
			cacheKey,
			async () => {
				const data = await getRecentActivities(limit, orgId);
				console.log("Recent activities fetched:", data.length);
				return data;
			},
		);

		return NextResponse.json(activities);
	} catch (error) {
		console.error("Error fetching recent activities:", error);
		return NextResponse.json(
			{ error: "Failed to fetch recent activities" },
			{ status: 500 },
		);
	}
}
