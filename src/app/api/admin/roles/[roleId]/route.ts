import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS, type PermissionKey } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import {
	checkRoleMutableByOrg,
	escalationErrorMessage,
	findUngrantablePermissions,
	isRoleVisibleToOrg,
	LAST_ADMIN_ERROR,
	listOrgRoleAssignments,
	listRoleAssignmentRows,
	reassignRoleMembers,
	wouldLockOutOrg,
} from "@/lib/rbac/role-guards";
import {
	assignPermissionsToRole,
	deleteRole,
	getRole,
	getRolePermissions,
	updateRole,
} from "@/lib/rbac/roles";
import {
	validatePermissionsForSod,
	validateRoleIdsUnionForSod,
} from "@/lib/rbac/separation-of-duties";
import { logAuditEvent } from "@/lib/services/audit-logger";
import CacheManager from "@/lib/services/cache-manager";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

function roleNotFound() {
	return NextResponse.json(
		{ success: false, error: "Role not found" },
		{ status: 404 },
	);
}

async function auditActor() {
	const user = await getCurrentUser();
	if (!user) return null;
	const name =
		(user as { fullName?: string }).fullName || user.email || "unknown";
	return { id: user.$id, name, email: user.email || "" };
}

export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ roleId: string }> },
) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;

		const { roleId } = await params;
		const role = await getRole(roleId);
		if (!role || !isRoleVisibleToOrg(role, context.orgId)) {
			return roleNotFound();
		}

		const [permissions, memberRows] = await Promise.all([
			getRolePermissions(roleId),
			context.orgId
				? listRoleAssignmentRows(roleId, context.orgId)
				: Promise.resolve([]),
		]);
		const memberIds = [...new Set(memberRows.map((m) => m.userId))];
		const profiles = await getUserProfiles(memberIds);
		const members = memberIds.map((userId) => ({
			userId,
			name: profiles[userId]?.name || "Unknown user",
			...(profiles[userId]?.avatarUrl
				? { avatarUrl: profiles[userId].avatarUrl }
				: {}),
		}));

		return NextResponse.json({
			success: true,
			data: {
				role,
				permissions,
				members,
				memberCount: members.length,
			},
		});
	} catch (error) {
		console.error("Error fetching role:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to fetch role" },
			{ status: 500 },
		);
	}
}

export async function PUT(
	request: NextRequest,
	{ params }: { params: Promise<{ roleId: string }> },
) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.MANAGE,
		});
		if (denied) return denied;

		const stepUpCheck = await requireStepUpForSession(request);
		if (stepUpCheck) return stepUpCheck;

		const { roleId } = await params;
		const body = (await request.json()) as {
			name?: string;
			description?: string;
			permissionKeys?: string[];
		};

		const { name, description, permissionKeys } = body;
		const existing = await getRole(roleId);

		if (!existing) {
			return roleNotFound();
		}

		const mutable = checkRoleMutableByOrg(existing, context.orgId);
		if (!mutable.ok) {
			return NextResponse.json(
				{ success: false, error: mutable.error },
				{ status: mutable.status },
			);
		}
		const orgId = String(context.orgId);

		if (!String(name ?? "").trim()) {
			return NextResponse.json(
				{ success: false, error: "Role name is required" },
				{ status: 400 },
			);
		}

		const keys = [
			...new Set((permissionKeys ?? []).map((k) => String(k).trim())),
		].filter(Boolean) as PermissionKey[];

		const beforeKeys = await getRolePermissions(roleId);
		const beforeSet = new Set<string>(beforeKeys);
		const afterSet = new Set<string>(keys);
		const added = keys.filter((k) => !beforeSet.has(k)).sort();
		const removed = beforeKeys.filter((k) => !afterSet.has(k)).sort();

		// Only newly granted keys need the caller to hold them
		const missing = findUngrantablePermissions(context.permissions, added);
		if (missing.length > 0) {
			return NextResponse.json(
				{ success: false, error: escalationErrorMessage(missing) },
				{ status: 403 },
			);
		}

		const sod = validatePermissionsForSod(keys, { isSystemRole: false });
		if (!sod.ok) {
			return NextResponse.json(
				{ success: false, error: sod.message },
				{ status: 400 },
			);
		}

		if (removed.length > 0) {
			const assignments = await listOrgRoleAssignments(orgId);
			if (
				await wouldLockOutOrg({
					before: assignments,
					after: assignments,
					roleKeysAfter: { [roleId]: keys },
				})
			) {
				return NextResponse.json(
					{ success: false, error: LAST_ADMIN_ERROR },
					{ status: 409 },
				);
			}
		}

		const nextName = String(name).trim();
		const nextDescription = description ?? "";
		const role = await updateRole(roleId, {
			name: nextName,
			description: nextDescription,
		});
		if (!role) {
			return NextResponse.json(
				{ success: false, error: "Failed to update role" },
				{ status: 500 },
			);
		}

		const assigned = await assignPermissionsToRole(roleId, keys);

		if (!assigned) {
			return NextResponse.json(
				{ success: false, error: "Failed to update permissions for role" },
				{ status: 500 },
			);
		}

		await CacheManager.invalidateRBAC();

		const actor = await auditActor();
		if (actor) {
			const changes = [];
			if (existing.name !== nextName) {
				changes.push({ field: "name", before: existing.name, after: nextName });
			}
			if ((existing.description ?? "") !== nextDescription) {
				changes.push({
					field: "description",
					before: existing.description ?? "",
					after: nextDescription,
				});
			}
			if (added.length || removed.length) {
				changes.push({
					field: "permissions",
					before: [...beforeKeys].sort().join(", "),
					after: [...keys].sort().join(", "),
				});
			}
			await logAuditEvent({
				event_id: "rbac_role_updated",
				event_title: "Role updated",
				action: "update",
				source: "caalm",
				user_id: actor.id,
				user_name: actor.name,
				user_email: actor.email,
				orgId,
				status: "success",
				module: "governance",
				target_type: "role",
				target_id: roleId,
				target_label: nextName,
				summary: `${actor.name} updated role "${nextName}" (${added.length} permission(s) added, ${removed.length} removed)`,
				changes,
				metadata: {
					roleId,
					addedPermissions: added,
					removedPermissions: removed,
				},
			});
		}

		return NextResponse.json({
			success: true,
			data: role,
			sodWarnings: "warnings" in sod ? (sod.warnings ?? []) : [],
		});
	} catch (error) {
		console.error("Error updating role:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to update role" },
			{ status: 500 },
		);
	}
}

export async function DELETE(
	request: NextRequest,
	{ params }: { params: Promise<{ roleId: string }> },
) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.MANAGE,
		});
		if (denied) return denied;

		const stepUpCheck = await requireStepUpForSession(request);
		if (stepUpCheck) return stepUpCheck;

		const { roleId } = await params;
		const existing = await getRole(roleId);
		if (!existing) {
			return roleNotFound();
		}

		const mutable = checkRoleMutableByOrg(existing, context.orgId);
		if (!mutable.ok) {
			return NextResponse.json(
				{ success: false, error: mutable.error },
				{ status: mutable.status },
			);
		}

		const orgId = String(context.orgId);
		const body = (await request.json().catch(() => ({}))) as {
			reassignToRoleId?: string;
		};
		const reassignToRoleId = body.reassignToRoleId?.trim() || undefined;

		const memberRows = await listRoleAssignmentRows(roleId, orgId);
		const movedUserIds = [...new Set(memberRows.map((m) => m.userId))];
		let replacementName: string | null = null;

		if (movedUserIds.length > 0) {
			if (!reassignToRoleId) {
				return NextResponse.json(
					{
						success: false,
						error: `This role still has ${movedUserIds.length} ${movedUserIds.length === 1 ? "member" : "members"}. Pick a replacement role to move them to, then delete.`,
						memberCount: movedUserIds.length,
					},
					{ status: 409 },
				);
			}
			if (reassignToRoleId === roleId) {
				return NextResponse.json(
					{
						success: false,
						error: "Pick a different role to move members to.",
					},
					{ status: 400 },
				);
			}
			// Moving members is a role assignment, so it needs that permission too
			if (
				!permissionSatisfied(
					context.permissions,
					PERMISSIONS.USERS.ASSIGN_ROLES,
				)
			) {
				return NextResponse.json(
					{
						success: false,
						error:
							"You need permission to assign roles before you can move this role's members.",
					},
					{ status: 403 },
				);
			}

			const replacement = await getRole(reassignToRoleId);
			if (!replacement || !isRoleVisibleToOrg(replacement, orgId)) {
				return NextResponse.json(
					{ success: false, error: "Replacement role not found" },
					{ status: 404 },
				);
			}
			replacementName = replacement.name;

			const missing = findUngrantablePermissions(
				context.permissions,
				await getRolePermissions(reassignToRoleId),
			);
			if (missing.length > 0) {
				return NextResponse.json(
					{ success: false, error: escalationErrorMessage(missing) },
					{ status: 403 },
				);
			}

			const before = await listOrgRoleAssignments(orgId);
			const after = reassignRoleMembers(before, roleId, reassignToRoleId);
			if (await wouldLockOutOrg({ before, after })) {
				return NextResponse.json(
					{ success: false, error: LAST_ADMIN_ERROR },
					{ status: 409 },
				);
			}

			for (const userId of movedUserIds) {
				const nextRoleIds = after
					.filter((a) => a.userId === userId)
					.map((a) => a.roleId);
				const sod = await validateRoleIdsUnionForSod(nextRoleIds);
				if (!sod.ok) {
					return NextResponse.json(
						{ success: false, error: sod.message },
						{ status: 400 },
					);
				}
			}

			const { tablesDB } = await createAdminClient();
			const databaseId = appwriteConfig.databaseId || "default-db";
			const alreadyHolds = new Set(
				before
					.filter((a) => a.roleId === reassignToRoleId)
					.map((a) => a.userId),
			);
			for (const row of memberRows) {
				if (alreadyHolds.has(row.userId)) {
					await tablesDB.deleteRow({
						databaseId,
						tableId: "user_roles",
						rowId: row.rowId,
					});
				} else {
					await tablesDB.updateRow({
						databaseId,
						tableId: "user_roles",
						rowId: row.rowId,
						data: { roleId: reassignToRoleId },
					});
					alreadyHolds.add(row.userId);
				}
			}
			await Promise.all(
				movedUserIds.map((userId) =>
					CacheManager.invalidateRBAC(userId, orgId),
				),
			);
		}

		const beforeKeys = await getRolePermissions(roleId);
		await deleteRole(roleId);
		await CacheManager.invalidateRBAC();

		const actor = await auditActor();
		if (actor && reassignToRoleId && movedUserIds.length > 0) {
			await logAuditEvent({
				event_id: "rbac_role_members_reassigned",
				event_title: "Role members reassigned",
				action: "update",
				source: "caalm",
				user_id: actor.id,
				user_name: actor.name,
				user_email: actor.email,
				orgId,
				status: "success",
				module: "governance",
				target_type: "role",
				target_id: roleId,
				target_label: existing.name,
				summary: `${actor.name} moved ${movedUserIds.length} ${movedUserIds.length === 1 ? "member" : "members"} from "${existing.name}" to "${replacementName}" before deleting it`,
				changes: [{ field: "roleId", before: roleId, after: reassignToRoleId }],
				metadata: {
					fromRoleId: roleId,
					toRoleId: reassignToRoleId,
					userIds: movedUserIds,
				},
			});
		}
		if (actor) {
			await logAuditEvent({
				event_id: "rbac_role_deleted",
				event_title: "Role deleted",
				action: "delete",
				source: "caalm",
				user_id: actor.id,
				user_name: actor.name,
				user_email: actor.email,
				orgId: String(context.orgId),
				status: "success",
				module: "governance",
				target_type: "role",
				target_id: roleId,
				target_label: existing.name,
				summary: `${actor.name} deleted role "${existing.name}"`,
				changes: [
					{ field: "name", before: existing.name, after: null },
					{
						field: "permissions",
						before: [...beforeKeys].sort().join(", "),
						after: null,
					},
				],
				metadata: {
					roleId,
					removedPermissions: beforeKeys,
					...(reassignToRoleId ? { reassignedTo: reassignToRoleId } : {}),
				},
			});
		}

		return NextResponse.json({
			success: true,
			message: "Role deleted successfully",
		});
	} catch (error) {
		console.error("Error deleting role:", error);
		return NextResponse.json(
			{
				success: false,
				error: toUserFacingErrorMessage(error, "Failed to delete role"),
			},
			{ status: 500 },
		);
	}
}
