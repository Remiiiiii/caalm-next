import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { patchCachedDailyBriefItem } from "@/lib/dashboard/daily-brief/cache";
import { getOrgIdFromRequest, requirePermission } from "@/lib/rbac/middleware";

/**
 * Marks one priority resolved in the cached Daily Brief, so approving it in
 * the dropdown is reflected immediately instead of waiting for tomorrow's
 * regeneration (the brief must never contradict what the user just did).
 *
 * This does not yet call through to the underlying system of record
 * (contract approval workflow, ticket assignment, etc.) — those are separate
 * subsystems with their own endpoints and their own review. This route only
 * owns the brief's own "is this still open" state.
 */
export async function PATCH(
	request: NextRequest,
	context: { params: Promise<{ itemId: string }> },
) {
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

		const { itemId } = await context.params;
		const body = await request
			.json()
			.catch(() => ({}) as Record<string, unknown>);

		const division =
			(typeof body.division === "string" ? body.division : "") ||
			request.nextUrl.searchParams.get("division") ||
			(user as { division?: string }).division ||
			(user as { department?: string }).department ||
			(user as { departmentLabel?: string }).departmentLabel ||
			"";

		if (!division) {
			return NextResponse.json(
				{ error: "Division or department is required." },
				{ status: 400 },
			);
		}

		const orgId = getOrgIdFromRequest(request) || "default_organization";
		const resolvedByName =
			(user as { fullName?: string; name?: string }).fullName ||
			(user as { fullName?: string; name?: string }).name ||
			"You";
		const now = new Date();

		const updated = await patchCachedDailyBriefItem(
			orgId,
			division,
			itemId,
			{
				status: "RESOLVED",
				resolvedAt: now.toISOString(),
				resolvedVia: `resolved by ${resolvedByName}`,
				resolvedAgoLabel: "just now",
				actions: [],
			},
			now,
		);

		if (!updated) {
			return NextResponse.json(
				{
					error:
						"No cached briefing for today — refresh the dashboard to generate one.",
				},
				{ status: 404 },
			);
		}

		return NextResponse.json({ success: true, data: updated });
	} catch (error) {
		console.error(
			"[SERVER] PATCH /api/dashboard/daily-brief/items/[itemId]:",
			error,
		);
		return NextResponse.json(
			{
				error: "Failed to update the briefing item",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
