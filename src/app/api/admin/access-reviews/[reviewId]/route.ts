import { Query } from "node-appwrite";
import { type NextRequest, NextResponse } from "next/server";
import { type PermissionKey, PERMISSIONS } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { flattenTableRow } from "@/lib/appwrite/flatten-row";
import {
	isSelfReviewEscalated,
	summarizeReview,
} from "@/lib/rbac/access-review-logic";
import {
	applyReviewRevocations,
	closeAccessReview,
	decideReviewItems,
	escalateSelfReviewItem,
	getReviewForOrg,
	listReviewItems,
} from "@/lib/rbac/access-reviews";
import { getPermissionKeysByRole } from "@/lib/rbac/roles";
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
		const reviewKeys = review.permissionKeys ?? [];
		const roleIds = [...new Set(items.map((i) => i.roleId))];
		const keysByRole = await getPermissionKeysByRole(roleIds);
		const rolesByUser = new Map<string, Set<string>>();
		for (const item of items) {
			const label = item.roleName || item.roleId;
			const set = rolesByUser.get(item.userId) ?? new Set<string>();
			set.add(label);
			rolesByUser.set(item.userId, set);
		}
		const userIds = [...new Set(items.map((i) => i.userId))];
		const lastActiveByUser: Record<string, string | null> = {};
		if (userIds.length > 0) {
			const { tablesDB } = await createAdminClient();
			for (let i = 0; i < userIds.length; i += 100) {
				const batch = userIds.slice(i, i + 100);
				const result = await tablesDB.listRows({
					databaseId: appwriteConfig.databaseId || "default-db",
					tableId: appwriteConfig.usersCollectionId || "users",
					queries: [Query.equal("$id", batch), Query.limit(batch.length)],
				});
				for (const row of result.rows) {
					const user = flattenTableRow(
						row as unknown as Record<string, unknown>,
					);
					const id = String(user.$id);
					const lastActive =
						(typeof user.lastActiveAt === "string" && user.lastActiveAt) ||
						(typeof user.$updatedAt === "string" ? user.$updatedAt : null);
					lastActiveByUser[id] = lastActive;
				}
			}
		}
		return NextResponse.json({
			success: true,
			data: {
				review,
				summary: summarizeReview(items),
				items: items.map((i) => {
					const roleKeys = keysByRole[i.roleId] ?? [];
					const reviewedPermissionKeys = reviewKeys.filter((key) =>
						permissionSatisfied(roleKeys, key as PermissionKey),
					);
					const otherRoleNames = [...(rolesByUser.get(i.userId) ?? [])].filter(
						(name) => name !== (i.roleName || i.roleId),
					);
					return {
						...i,
						groupName: i.viaGroupId ? (groupNames[i.viaGroupId] ?? null) : null,
						reviewerName: i.reviewerId
							? (reviewers[i.reviewerId]?.name ?? null)
							: null,
						isSelf:
							i.userId === context.userId || i.userId === context.accountId,
						selfEscalated: isSelfReviewEscalated(i),
						reviewedPermissionKeys,
						lastActiveAt: lastActiveByUser[i.userId] ?? null,
						otherRoleNames,
					};
				}),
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

		if (body.action === "reassign") {
			await escalateSelfReviewItem({
				orgId,
				reviewId,
				itemId: String(body.itemId ?? ""),
				actor,
				reviewerIds: [context.userId, context.accountId],
			});
			return NextResponse.json({ success: true });
		}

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
