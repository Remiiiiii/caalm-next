import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { reconcileCachedDailyBriefFromActivity } from "@/lib/dashboard/daily-brief/cache";
import {
	getDepartmentDashboardData,
	getOrgWideDashboardData,
} from "@/lib/dashboard/department-dashboard.service";
import { ORG_WIDE_SCOPE } from "@/lib/dashboard/department-dashboard.types";
import { getOrgIdFromRequest, requirePermission } from "@/lib/rbac/middleware";
import { getUserRoles } from "@/lib/rbac/permissions";

const ORG_WIDE_ROLE_IDS = new Set(["role_super_admin", "role_org_admin"]);

export async function POST(request: NextRequest) {
	try {
		const permissionCheck = await requirePermission(request, {
			permission: [
				PERMISSIONS.CALENDAR.VIEW_TEAM,
				PERMISSIONS.CONTRACTS.REVIEW,
				PERMISSIONS.CONTRACTS.APPROVE,
				PERMISSIONS.CONTRACTS.VIEW,
			],
		});
		if (permissionCheck) return permissionCheck;

		const user = await getCurrentUser();
		if (!user) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}

		const orgId = getOrgIdFromRequest(request) || "default_organization";
		const body = await request
			.json()
			.catch(() => ({}) as Record<string, unknown>);

		const roles = await getUserRoles(user.$id, orgId);
		const isOrgWideRole = roles.some((r) => ORG_WIDE_ROLE_IDS.has(r.roleId));

		const division = isOrgWideRole
			? ORG_WIDE_SCOPE
			: typeof body.division === "string" && body.division
				? body.division
				: request.nextUrl.searchParams.get("division") ||
					(user as { division?: string }).division ||
					(user as { department?: string }).department ||
					"";

		if (!division) {
			return NextResponse.json(
				{ error: "Division or department is required." },
				{ status: 400 },
			);
		}

		const dashboard =
			division === ORG_WIDE_SCOPE
				? await getOrgWideDashboardData()
				: await getDepartmentDashboardData(division);

		const updated = await reconcileCachedDailyBriefFromActivity(
			orgId,
			division,
			dashboard.recentActivity ?? [],
		);

		if (!updated) {
			return NextResponse.json(
				{ error: "No cached briefing for today yet." },
				{ status: 404 },
			);
		}

		return NextResponse.json({ success: true, data: updated });
	} catch (error) {
		console.error("[SERVER] POST /api/dashboard/daily-brief/reconcile:", error);
		return NextResponse.json(
			{ error: "Could not refresh priority status. Try again." },
			{ status: 500 },
		);
	}
}