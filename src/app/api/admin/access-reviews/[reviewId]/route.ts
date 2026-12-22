import { type NextRequest, NextResponse } from "next/server";
import { Query } from "node-appwrite";
import {
	ALL_PERMISSIONS,
	PERMISSIONS,
	type PermissionKey,
} from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { flattenTableRow } from "@/lib/appwrite/flatten-row";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	countNarrowlyHeldPermissions,
	holderIdsForRole,
	holdersByPermission,
	isSelfReviewEscalated,
	rankReviewedPermissionKeys,
	snapshotAfterRevocations,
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
import {
	GovernanceError,
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { effectiveAssignmentsFromSnapshot } from "@/lib/rbac/group-grants";
import {
	listGroupsForOrg,
	listOrgDirectAssignmentRows,
	listOrgGroupMemberships,
	loadOrgAccessSnapshot,
} from "@/lib/rbac/groups";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { isSensitivePermission } from "@/lib/rbac/role-admin-helpers";
import {
	ADMIN_PERMISSION_KEYS,
	wouldRemoveLastAdmin,
} from "@/lib/rbac/role-guards";
import { getPermissionKeysByRole } from "@/lib/rbac/roles";
import { findSodConflicts } from "@/lib/rbac/sod-rules";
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
		const [groups, snapshot, assignments, memberships] = await Promise.all([
			listGroupsForOrg(orgId),
			loadOrgAccessSnapshot(orgId),
			listOrgDirectAssignmentRows(orgId),
			listOrgGroupMemberships(orgId),
		]);
		const groupNames = Object.fromEntries(groups.map((g) => [g.$id, g.name]));
		const roleIds = [...new Set(items.map((i) => i.roleId))];
		const assignmentsNow = effectiveAssignmentsFromSnapshot(snapshot);
		const keysByRole = await getPermissionKeysByRole([
			...roleIds,
			...assignmentsNow.map((a) => a.roleId),
		]);
		const holderIds = holdersByPermission(
			snapshot,
			keysByRole,
			ALL_PERMISSIONS,
		);
		const holderCounts: Record<string, number> = {};
		for (const [key, ids] of Object.entries(holderIds)) {
			holderCounts[key] = ids.length;
		}
		const holderPack = { counts: holderCounts, holderIds };
		const profileIds = [
			...items.map((i) => i.userId),
			...items.map((i) => i.reviewerId).filter((id): id is string => !!id),
			...(review.createdBy ? [review.createdBy] : []),
		];
		const profiles = await getUserProfiles(profileIds);
		const reviewers = profiles;
		const holderProfiles = profiles;
		const createdByProfile = review.createdBy
			? profiles[review.createdBy]
			: undefined;
		const orgPeopleCount = new Set(assignmentsNow.map((a) => a.userId)).size;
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

		const grantsAdminKey = (roleId: string, key: PermissionKey) =>
			permissionSatisfied(keysByRole[roleId] ?? [], key);
		const lockoutByItem = new Map<string, boolean>();
		for (const item of items) {
			if (item.appliedAt) {
				lockoutByItem.set(item.$id, false);
				continue;
			}
			const after = effectiveAssignmentsFromSnapshot(
				snapshotAfterRevocations(snapshot, [item]),
			);
			const locked = ADMIN_PERMISSION_KEYS.some((key) => {
				const adminRoleIdsBefore = new Set(
					assignmentsNow
						.map((a) => a.roleId)
						.filter((roleId) => grantsAdminKey(roleId, key)),
				);
				const adminRoleIdsAfter = new Set(
					after
						.map((a) => a.roleId)
						.filter((roleId) => grantsAdminKey(roleId, key)),
				);
				return wouldRemoveLastAdmin({
					before: assignmentsNow,
					after,
					adminRoleIdsBefore,
					adminRoleIdsAfter,
				});
			});
			lockoutByItem.set(item.$id, locked);
		}

		return NextResponse.json({
			success: true,
			data: {
				review: {
					...review,
					createdByName: createdByProfile?.name || null,
					permissionHolderCounts: holderPack.counts,
				},
				summary: summarizeReview(items),
				orgPeopleCount,
				items: items.map((i) => {
					const roleKeys = [...new Set(keysByRole[i.roleId] ?? [])];
					// Show the full grant so a reviewer can judge sensitive keys
					// against the routine tail. The snapshot still decides who is
					// in the queue.
					const rankedKeys = rankReviewedPermissionKeys(
						roleKeys,
						holderPack.counts,
						isSensitivePermission,
					);
					const roleHolderIds = holderIdsForRole(assignmentsNow, i.roleId);
					const otherRoleNames = [...(rolesByUser.get(i.userId) ?? [])].filter(
						(name) => name !== (i.roleName || i.roleId),
					);
					const grantedAt = i.viaGroupId
						? (memberships.find(
								(m) => m.userId === i.userId && m.groupId === i.viaGroupId,
							)?.$createdAt ?? null)
						: (assignments.find(
								(a) => a.userId === i.userId && a.roleId === i.roleId,
							)?.$createdAt ?? null);
					const sodPairs = findSodConflicts(roleKeys as PermissionKey[]).map(
						([a, b]) => [a, b] as [string, string],
					);
					const profile = holderProfiles[i.userId];
					const holderMissing = !profile && !i.userName;
					return {
						...i,
						groupName: i.viaGroupId ? (groupNames[i.viaGroupId] ?? null) : null,
						reviewerName: i.reviewerId
							? (reviewers[i.reviewerId]?.name ?? null)
							: null,
						isSelf:
							i.userId === context.userId || i.userId === context.accountId,
						selfEscalated: isSelfReviewEscalated(i),
						reviewedPermissionKeys: rankedKeys,
						reviewedPermissions: rankedKeys.map((key) => ({
							key,
							holderCount: holderPack.counts[key] ?? 0,
							sensitive: isSensitivePermission(key),
						})),
						lastActiveAt: lastActiveByUser[i.userId] ?? null,
						otherRoleNames,
						avatarUrl: profile?.avatarUrl ?? null,
						holderMissing,
						grantedAt,
						roleHolderCount: roleHolderIds.size,
						narrowlyHeldCount: countNarrowlyHeldPermissions(
							rankedKeys,
							holderPack.holderIds,
							roleHolderIds,
						),
						sodPairs,
						revokeWouldLockOutOrg: lockoutByItem.get(i.$id) ?? false,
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
 * - { action: "reassign", itemId }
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

		if (body.action === "reassign" || body.action === "escalate") {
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
