import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { summarizeReview } from "@/lib/rbac/access-review-logic";
import {
	applyReviewRevocations,
	closeAccessReview,
	decideReviewItems,
	getReviewForOrg,
	listReviewItems,
} from "@/lib/rbac/access-reviews";
import {
	GovernanceError,
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { listGroupsForOrg } from "@/lib/rbac/groups";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

type Params = { params: Promise<{ reviewId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ACCESS_REVIEWS.MANAGE,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const { reviewId } = await params;
		const review = await getReviewForOrg(reviewId, orgId);
		const items = await listReviewItems(review.$id, orgId);
		const [groups, reviewers] = await Promise.all([
			listGroupsForOrg(orgId),
			getUserProfiles(
				items.map((i) => i.reviewerId).filter((id): id is string => !!id),
			),
		]);
		const groupNames = Object.fromEntries(groups.map((g) => [g.$id, g.name]));
		return NextResponse.json({
			success: true,
			data: {
				review,
				summary: summarizeReview(items),
				items: items.map((i) => ({
					...i,
					groupName: i.viaGroupId ? (groupNames[i.viaGroupId] ?? null) : null,
					reviewerName: i.reviewerId
						? (reviewers[i.reviewerId]?.name ?? null)
						: null,
					isSelf: i.userId === context.userId || i.userId === context.accountId,
				})),
			},
		});
	} catch (error) {
		return governanceErrorResponse(error, "Failed to load access review");
	}
}

/**
 * Body, one of:
 * - { action: "decide", decisions: [{ itemId, decision: "keep"|"revoke"|"pending", note? }] }
 * - { action: "apply" }  remove access for revoke decisions
 * - { action: "close" }
 */
export async function POST(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ACCESS_REVIEWS.MANAGE,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const { reviewId } = await params;
		const body = (await request.json().catch(() => ({}))) as Record<
			string,
			unknown
		>;

		if (body.action === "decide") {
			const updated = await decideReviewItems({
				orgId,
				reviewId,
				decisions: body.decisions,
				actor,
				reviewerIds: [context.userId, context.accountId],
			});
			return NextResponse.json({ success: true, data: { updated } });
		}

		if (body.action === "apply") {
			// Revoking access is a role change, so it needs that permission too
			if (
				!permissionSatisfied(
					context.permissions,
					PERMISSIONS.USERS.ASSIGN_ROLES,
				)
			) {
				throw new GovernanceError(
					403,
					"You need permission to assign roles before you can apply revocations.",
				);
			}
			const stepUp = await requireStepUpForSession(request);
			if (stepUp) return stepUp;
			const applied = await applyReviewRevocations({ orgId, reviewId, actor });
			return NextResponse.json({ success: true, data: { applied } });
		}

		if (body.action === "close") {
			await closeAccessReview({ orgId, reviewId, actor });
			return NextResponse.json({ success: true });
		}

		throw new GovernanceError(400, "Unknown action");
	} catch (error) {
		return governanceErrorResponse(error, "Failed to update access review");
	}
}
