import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS, type PermissionKey } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import {
	checkRoleMutableByOrg,
	escalationErrorMessage,
	findAdminRoleIds,
	findUngrantablePermissions,
	isRoleVisibleToOrg,
	LAST_ADMIN_ERROR,
	listOrgRoleAssignments,
	roleGrantsAdmin,
	wouldRemoveLastAdmin,
} from "@/lib/rbac/role-guards";
import {
	assignPermissionsToRole,
	deleteRole,
	getRole,
	getRolePermissions,
	updateRole,
} from "@/lib/rbac/roles";
import { validatePermissionsForSod } from "@/lib/rbac/separation-of-duties";
import { logAuditEvent } from "@/lib/services/audit-logger";
import CacheManager from "@/lib/services/cache-manager";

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
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});
		if (denied) return denied;

		const { roleId } = await params;
		const role = await getRole(roleId);
		if (!role || !isRoleVisibleToOrg(role, context.orgId)) {
			return roleNotFound();
		}

		const permissions = await getRolePermissions(roleId);

		return NextResponse.json({
			success: true,
			data: {
				role,
				permissions,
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
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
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

		if (roleGrantsAdmin(beforeKeys) && !roleGrantsAdmin(keys)) {
			const assignments = await listOrgRoleAssignments(orgId);
			const adminBefore = await findAdminRoleIds([
				...assignments.map((a) => a.roleId),
				roleId,
			]);
			const adminAfter = new Set(adminBefore);
			adminAfter.delete(roleId);
			if (
				wouldRemoveLastAdmin({
					before: assignments,
					after: assignments,
					adminRoleIdsBefore: adminBefore,
					adminRoleIdsAfter: adminAfter,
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
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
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

		const beforeKeys = await getRolePermissions(roleId);
		await deleteRole(roleId);
		await CacheManager.invalidateRBAC();

		const actor = await auditActor();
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
				metadata: { roleId, removedPermissions: beforeKeys },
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
