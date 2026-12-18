import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	createAccessReview,
	listAccessReviews,
} from "@/lib/rbac/access-reviews";
import {
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ACCESS_REVIEWS.MANAGE,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const data = await listAccessReviews(orgId);
		return NextResponse.json({ success: true, data });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to load access reviews");
	}
}

/** Start a review. Body: { name, permissionKeys: string[], dueAt? } */
export async function POST(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ACCESS_REVIEWS.MANAGE,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const body = (await request.json().catch(() => ({}))) as Record<
			string,
			unknown
		>;
		const review = await createAccessReview({
			orgId,
			name: body.name,
			permissionKeys: body.permissionKeys,
			dueAt: body.dueAt,
			actor,
		});
		return NextResponse.json({ success: true, data: review }, { status: 201 });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to start access review");
	}
}
