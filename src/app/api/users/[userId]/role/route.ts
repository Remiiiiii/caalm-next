import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { authorize } from "@/lib/rbac/authorize";
import {
	isCallerUserId,
	requirePermissionWithContext,
} from "@/lib/rbac/middleware";
import { getUserRoles } from "@/lib/rbac/permissions";
import { CACHE_KEYS } from "@/lib/services/cache-keys";
import CacheManager from "@/lib/services/cache-manager";
import { getHighestPriorityRole } from "@/lib/utils/role-priority";

/**
 * Get role display name(s) for a user
 * Returns the actual role name(s) from the database
 * When a user has multiple roles, returns the highest priority role
 */
export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ userId: string }> },
) {
	// Any org member may read their own role; reading someone else's needs users.view
	const { denied, context } = await requirePermissionWithContext(request, {});
	if (denied) return denied;

	try {
		const { userId } = await params;
		const orgId = context.orgId || "default_organization";
		if (!isCallerUserId(context, userId)) {
			const canView = await authorize({
				userId: context.userId,
				orgId: context.orgId,
				permission: PERMISSIONS.USERS.VIEW,
			});
			if (!canView.allowed) {
				return NextResponse.json(
					{ success: false, error: "Insufficient permissions" },
					{ status: 403 },
				);
			}
		}

		// Cache key for user role
		const cacheKey = CACHE_KEYS.users.roleByUserId(userId, orgId);

		// Fetch user role with caching (15 minutes TTL)
		const result = await CacheManager.withCache(
			"users/role",
			cacheKey,
			async () => {
				// Get user's roles from database
				const userRoles = await getUserRoles(userId, orgId);

				if (userRoles.length > 0) {
					// Get highest priority role (IT > Department Manager, etc.)
					const roleName = getHighestPriorityRole(userRoles);
					if (roleName) {
						return {
							success: true,
							roleName,
							roles: userRoles.map((ur) => ur.roleName).filter(Boolean),
						};
					}
				}

				return {
					success: true,
					roleName: "",
					roles: [],
				};
			},
		);

		return NextResponse.json(result);
	} catch (error) {
		console.error("Error fetching user role:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to fetch user role" },
			{ status: 500 },
		);
	}
}
