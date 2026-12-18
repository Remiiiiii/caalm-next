import { type NextRequest, NextResponse } from "next/server";
import { ID, Query } from "node-appwrite";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	getOrgIdFromRequest,
	requirePermission,
	requirePermissionWithContext,
} from "@/lib/rbac/middleware";
import {
	isAssignmentActive,
	parseExpiresAtInput,
} from "@/lib/rbac/access-expiry";
import { effectiveAssignmentsFromSnapshot } from "@/lib/rbac/group-grants";
import { loadOrgAccessSnapshot } from "@/lib/rbac/groups";
import { validateUserOrgAccess } from "@/lib/rbac/permissions";
import {
	escalationErrorMessage,
	findUngrantablePermissions,
	isRoleVisibleToOrg,
	LAST_ADMIN_ERROR,
	wouldLockOutOrg,
} from "@/lib/rbac/role-guards";
import { getRole, getRolePermissions } from "@/lib/rbac/roles";
import { validateUserRolesWithGroupsForSod } from "@/lib/rbac/separation-of-duties";
import { planUserRoleRowChanges } from "@/lib/rbac/user-role-rows";
import { logAuditEvent } from "@/lib/services/audit-logger";
import CacheManager from "@/lib/services/cache-manager";

async function listUserRoleRows(
	tablesDB: Awaited<ReturnType<typeof createAdminClient>>["tablesDB"],
	userId: string,
	orgId: string,
) {
	return tablesDB.listRows({
		databaseId: appwriteConfig.databaseId || "default-db",
		tableId: "user_roles",
		queries: [
			Query.equal("userId", userId),
			Query.equal("orgId", orgId),
			Query.limit(100),
		],
	});
}

export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ userId: string }> },
) {
	try {
		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.USERS.VIEW,
		});

		if (permissionCheck) {
			return permissionCheck;
		}

		const { userId } = await params;
		const orgId = await getOrgIdFromRequest(request);
		if (!orgId) {
			return NextResponse.json(
				{ success: false, error: "Organization context required" },
				{ status: 400 },
			);
		}

		const { tablesDB } = await createAdminClient();
		const userRoles = await listUserRoleRows(tablesDB, userId, orgId);

		const roleIds = userRoles.rows.map(
			(ur) => (ur as unknown as { roleId: string }).roleId,
		);

		let roles: unknown[] = [];
		if (roleIds.length > 0) {
			const roleRows = await tablesDB.listRows({
				databaseId: appwriteConfig.databaseId || "default-db",
				tableId: "roles",
				queries: [
					Query.or(roleIds.map((roleId) => Query.equal("$id", roleId))),
					Query.limit(Math.max(roleIds.length, 1)),
				],
			});
			roles = roleRows.rows;
		}

		return NextResponse.json({
			success: true,
			data: {
				assignments: userRoles.rows,
				roles: roles.filter(Boolean),
			},
		});
	} catch (error) {
		console.error("Error fetching user roles:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to fetch user roles" },
			{ status: 500 },
		);
	}
}

/**
 * Assign roles to a user.
 *
 * Body shapes:
 * - { roleId, action?: "replace"|"add"|"remove", orgId? }  (legacy single-role)
 * - { roleIds: string[], mode?: "replace"|"add"|"remove", orgId? } (multi-role)
 *
 * Default mode is "replace" for backward compatibility with the single-role UI.
 */
export async function POST(
	request: NextRequest,
	{ params }: { params: Promise<{ userId: string }> },
) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});
		if (denied) return denied;

		const stepUpCheck = await requireStepUpForSession(request);
		if (stepUpCheck) return stepUpCheck;

		const { userId } = await params;
		const body = await request.json();
		const {
			roleId,
			roleIds,
			orgId,
			action,
			mode,
		}: {
			roleId?: string;
			roleIds?: string[];
			orgId?: string;
			action?: "replace" | "add" | "remove";
			mode?: "replace" | "add" | "remove";
		} = body;

		// Optional end date for the roles in this request (temporary access).
		// Leave it out to keep current end dates; send null for permanent.
		const hasExpiry = Object.hasOwn(body ?? {}, "expiresAt");
		const parsedExpiry = parseExpiresAtInput(body?.expiresAt);
		if (hasExpiry && !parsedExpiry.ok) {
			return NextResponse.json(
				{ success: false, error: parsedExpiry.error },
				{ status: 400 },
			);
		}
		const requestedExpiry = parsedExpiry.ok ? parsedExpiry.value : null;

		const op = mode || action || "replace";
		// Always act in the caller's verified org; a different body.orgId is refused
		const targetOrgId = context.orgId;
		if (!targetOrgId) {
			return NextResponse.json(
				{ success: false, error: "Organization context required" },
				{ status: 400 },
			);
		}
		if (orgId && orgId !== targetOrgId) {
			return NextResponse.json(
				{ success: false, error: "Access denied to this organization" },
				{ status: 403 },
			);
		}

		if (!(await validateUserOrgAccess(userId, targetOrgId))) {
			return NextResponse.json(
				{ success: false, error: "User not found in this organization" },
				{ status: 404 },
			);
		}

		const incomingIds: string[] = Array.isArray(roleIds)
			? roleIds.filter(Boolean)
			: roleId
				? [roleId]
				: [];

		if (incomingIds.length === 0 && op !== "remove") {
			return NextResponse.json(
				{ success: false, error: "roleId or roleIds is required" },
				{ status: 400 },
			);
		}

		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ success: false, error: "Authentication required" },
				{ status: 401 },
			);
		}

		const { tablesDB } = await createAdminClient();
		const existing = await listUserRoleRows(tablesDB, userId, targetOrgId);
		const existingRows = existing.rows as unknown as Array<{
			$id: string;
			roleId: string;
			expiresAt?: string | null;
		}>;
		// Expired rows grant nothing, so treat them as already gone
		const existingRoleIds = [
			...new Set(
				existingRows
					.filter((r) => isAssignmentActive(r.expiresAt))
					.map((r) => r.roleId),
			),
		];

		let nextRoleIds: string[] = existingRoleIds;
		if (op === "replace") {
			nextRoleIds = incomingIds;
		} else if (op === "add") {
			nextRoleIds = [...new Set([...existingRoleIds, ...incomingIds])];
		} else if (op === "remove") {
			const removeSet = new Set(incomingIds);
			nextRoleIds = existingRoleIds.filter((id) => !removeSet.has(id));
		}

		// Roles being newly granted must belong to this org (or be shared defaults),
		// and the caller must already hold every permission they carry.
		const existingSet = new Set(existingRoleIds);
		const grantedRoleIds = [...new Set(nextRoleIds)].filter(
			(id) => !existingSet.has(id),
		);
		const grantedKeys: string[] = [];
		for (const grantedId of grantedRoleIds) {
			const role = await getRole(grantedId);
			if (!role || !isRoleVisibleToOrg(role, targetOrgId)) {
				return NextResponse.json(
					{ success: false, error: "Role not found" },
					{ status: 404 },
				);
			}
			grantedKeys.push(...(await getRolePermissions(grantedId)));
		}
		const missing = findUngrantablePermissions(
			context.permissions,
			grantedKeys,
		);
		if (missing.length > 0) {
			return NextResponse.json(
				{ success: false, error: escalationErrorMessage(missing) },
				{ status: 403 },
			);
		}

		const removedRoleIds = existingRoleIds.filter(
			(id) => !nextRoleIds.includes(id),
		);
		if (removedRoleIds.length > 0) {
			// Includes roles from groups, so a group admin still counts
			const snapshot = await loadOrgAccessSnapshot(targetOrgId);
			const before = effectiveAssignmentsFromSnapshot(snapshot);
			const after = effectiveAssignmentsFromSnapshot({
				...snapshot,
				direct: [
					...snapshot.direct.filter((a) => a.userId !== userId),
					...nextRoleIds.map((rid) => ({ userId, roleId: rid })),
				],
			});
			if (await wouldLockOutOrg({ before, after })) {
				return NextResponse.json(
					{ success: false, error: LAST_ADMIN_ERROR },
					{ status: 409 },
				);
			}
		}

		const sod = await validateUserRolesWithGroupsForSod(
			userId,
			targetOrgId,
			nextRoleIds,
		);
		if (!sod.ok) {
			return NextResponse.json(
				{ success: false, error: sod.message },
				{ status: 400 },
			);
		}

		// Only touch rows that change, so roles that stay keep their end dates
		const plan = planUserRoleRowChanges({
			existing: existingRows,
			nextRoleIds,
			touchedRoleIds: op === "remove" ? [] : incomingIds,
			expiresAt: hasExpiry ? requestedExpiry : undefined,
		});
		const databaseId = appwriteConfig.databaseId || "default-db";
		await Promise.all(
			plan.deleteRowIds.map((rowId) =>
				tablesDB.deleteRow({ databaseId, tableId: "user_roles", rowId }),
			),
		);
		await Promise.all(
			plan.updates.map((u) =>
				tablesDB.updateRow({
					databaseId,
					tableId: "user_roles",
					rowId: u.rowId,
					data: { expiresAt: u.expiresAt },
				}),
			),
		);
		const assignments = await Promise.all(
			plan.creates.map((c) =>
				tablesDB.createRow({
					databaseId,
					tableId: "user_roles",
					rowId: ID.unique(),
					data: {
						userId,
						roleId: c.roleId,
						orgId: targetOrgId,
						assignedBy: currentUser.$id,
						assignedAt: new Date().toISOString(),
						expiresAt: c.expiresAt,
					},
				}),
			),
		);

		await CacheManager.invalidateRBAC(userId, targetOrgId);
		await CacheManager.invalidateUsers(undefined, userId);

		await logAuditEvent({
			event_id: "rbac_user_role_assigned",
			event_title: "User role assignment updated",
			action: "update",
			source: "caalm",
			user_id: currentUser.$id,
			user_name:
				(currentUser as { fullName?: string }).fullName ||
				currentUser.email ||
				"unknown",
			user_email: currentUser.email || "",
			orgId: targetOrgId,
			status: "success",
			module: "governance",
			target_type: "user_role",
			target_id: userId,
			target_label: userId,
			summary: `${(currentUser as { fullName?: string }).fullName || currentUser.email} updated roles for user ${userId} (${op})`,
			changes: [
				{
					field: "roleIds",
					before: [...existingRoleIds].sort().join(", "),
					after: [...nextRoleIds].sort().join(", "),
				},
				...(hasExpiry
					? [
							{
								field: "expiresAt",
								before: null,
								after: requestedExpiry ?? "permanent",
							},
						]
					: []),
			],
			metadata: {
				targetUserId: userId,
				roleIds: nextRoleIds,
				previousRoleIds: existingRoleIds,
				mode: op,
				expiresAt: hasExpiry ? requestedExpiry : undefined,
			},
		});

		return NextResponse.json({
			success: true,
			data: {
				assignments,
				roleIds: nextRoleIds,
				mode: op,
			},
		});
	} catch (error) {
		console.error("Error assigning role to user:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to assign role" },
			{ status: 500 },
		);
	}
}
