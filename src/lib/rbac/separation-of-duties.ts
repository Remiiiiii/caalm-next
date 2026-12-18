/**
 * Separation of duties: DB-backed validators for role assignment.
 * Pure conflict rules live in sod-rules.ts (client-safe).
 */

import type { PermissionKey } from "@/constants/permissions";
import { mergeRoleGrants } from "@/lib/rbac/group-grants";
import { loadUserGroupGrants } from "@/lib/rbac/groups";
import { getRole, getRolePermissions } from "@/lib/rbac/roles";
import {
	type SodResult,
	validatePermissionsForSod,
} from "@/lib/rbac/sod-rules";

export {
	findSodConflicts,
	SOD_CONFLICT_PAIRS,
	type SodResult,
	validatePermissionsForSod,
} from "@/lib/rbac/sod-rules";

export async function validateRoleAssignmentForSod(
	roleId: string,
): Promise<SodResult> {
	const role = await getRole(roleId);
	const keys = await getRolePermissions(roleId);
	return validatePermissionsForSod(keys, {
		isSystemRole: Boolean(role?.isSystemRole),
	});
}

/**
 * Validate the union of permissions across multiple roles (multi-role SoD).
 */
export async function validateRoleIdsUnionForSod(
	roleIds: string[],
): Promise<SodResult> {
	const all = new Set<PermissionKey>();
	let allSystem = true;
	for (const roleId of roleIds) {
		const role = await getRole(roleId);
		if (!role?.isSystemRole) {
			allSystem = false;
		}
		const keys = await getRolePermissions(roleId);
		for (const key of keys) {
			all.add(key);
		}
	}
	return validatePermissionsForSod([...all], { isSystemRole: allSystem });
}

/**
 * Role ids a user holds through active group memberships in an org.
 * SoD checks add these to direct roles so a group cannot sneak in a conflict.
 */
export async function getGroupRoleIdsForUser(
	userId: string,
	orgId: string,
): Promise<string[]> {
	const grants = await loadUserGroupGrants([userId], orgId);
	return mergeRoleGrants({
		direct: [],
		memberships: grants.memberships,
		groupRoles: grants.groupRoles,
	}).map((g) => g.roleId);
}

/** SoD over direct roles plus whatever the user gets from groups. */
export async function validateUserRolesWithGroupsForSod(
	userId: string,
	orgId: string,
	directRoleIds: string[],
): Promise<SodResult> {
	const groupRoleIds = await getGroupRoleIdsForUser(userId, orgId);
	const all = [...new Set([...directRoleIds, ...groupRoleIds])];
	if (all.length === 0) return { ok: true };
	return all.length === 1
		? validateRoleAssignmentForSod(all[0])
		: validateRoleIdsUnionForSod(all);
}
