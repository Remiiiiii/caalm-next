import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { getOrGenerateDailyBrief } from "@/lib/dashboard/daily-brief/cache";
import { getOrgIdFromRequest, requirePermission } from "@/lib/rbac/middleware";

/**
 * Same permission set as /api/dashboard/department — this is the same
 * division-scoped audience (admins and department managers), just a
 * different view of their own data.
 */
export async function GET(request: NextRequest) {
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

		const division =
			request.nextUrl.searchParams.get("division") ||
			(user as { division?: string }).division ||
			(user as { department?: string }).department ||
			(user as { departmentLabel?: string }).departmentLabel ||
			"";

		if (!division) {
			return NextResponse.json(
				{
					error:
						"Division or department is required. Update your profile with a placement.",
				},
				{ status: 400 },
			);
		}

		const orgId = getOrgIdFromRequest(request) || "default_organization";
		const brief = await getOrGenerateDailyBrief(orgId, division);

		return NextResponse.json({ success: true, data: brief });
	} catch (error) {
		console.error("[SERVER] GET /api/dashboard/daily-brief:", error);
		return NextResponse.json(
			{
				error: "Failed to load today's briefing",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
