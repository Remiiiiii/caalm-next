import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import {
	getCachedDailyBrief,
	patchCachedDailyBriefItem,
} from "@/lib/dashboard/daily-brief/cache";
import { performDailyBriefAction } from "@/lib/dashboard/daily-brief/perform-action";
import type { DailyBriefActionKind } from "@/lib/dashboard/daily-brief/types";
import { getOrgIdFromRequest, requirePermission } from "@/lib/rbac/middleware";

const VALID_KINDS: DailyBriefActionKind[] = [
	"approve",
	"request_changes",
	"claim",
	"remind",
];

/**
 * Runs the real action behind a "Today's priorities" button — approve /
 * request changes / claim call straight into the real contract approval
 * workflow, remind sends a real notification. See perform-action.ts for why
 * a button showing here doesn't guarantee the clicking user is eligible for
 * it: the underlying routes enforce that themselves, same as they do from
 * /contracts/approvals.
 */
export async function POST(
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
		const kind = body.kind as DailyBriefActionKind;

		if (!VALID_KINDS.includes(kind)) {
			return NextResponse.json(
				{ error: "Unsupported action." },
				{ status: 400 },
			);
		}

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
		const brief = await getCachedDailyBrief(orgId, division);
		const item = brief?.priorities.find((p) => p.id === itemId);
		if (!brief || !item) {
			return NextResponse.json(
				{
					error:
						"No cached briefing for today — refresh the dashboard to generate one.",
				},
				{ status: 404 },
			);
		}

		const actingUserId = (user as { accountId?: string }).accountId || user.$id;
		const result = await performDailyBriefAction({
			contractId: item.source.refId,
			kind,
			ownerUserId: item.ownerUserId,
			title: item.title,
			actingUserId,
			href: item.entities[0]?.href || "/contracts/approvals",
		});

		if (!result.ok) {
			return NextResponse.json(
				{ error: result.error },
				{ status: result.status },
			);
		}

		const now = new Date();
		const updated = result.resolved
			? await patchCachedDailyBriefItem(
					orgId,
					division,
					itemId,
					{
						status: "RESOLVED",
						resolvedAt: now.toISOString(),
						resolvedVia: `${kind} by ${actingUserId === item.ownerUserId ? "owner" : "reviewer"}`,
						resolvedAgoLabel: "just now",
						actions: [],
					},
					now,
				)
			: brief;

		return NextResponse.json({
			success: true,
			message: result.message,
			data: updated ?? brief,
		});
	} catch (error) {
		console.error(
			"[SERVER] POST /api/dashboard/daily-brief/items/[itemId]/action:",
			error,
		);
		return NextResponse.json(
			{
				error: "Failed to run that action.",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
