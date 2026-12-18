/**
 * Guards for role administration: tenant scoping, privilege escalation,
 * and last-admin lockout. Pure helpers are exported for unit tests; the
 * loaders below read Appwrite with full pagination.
 */

import { Query } from "node-appwrite";
import { PERMISSIONS, type PermissionKey } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { listAllRows } from "@/lib/rbac/paginate";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { getRolePermissions, type Role } from "@/lib/rbac/roles";

/**
 * Permissions that let someone administer access in an org. An org must always
 * keep at least one member holding one of these, or nobody can fix its roles.
 */
export const ADMIN_PERMISSION_KEYS: readonly PermissionKey[] = [
	PERMISSIONS.USERS.ASSIGN_ROLES,
	PERMISSIONS.ROLES.MANAGE,
];

type RoleScope = Pick<Role, "orgId" | "isSystemRole">;

/** Roles an org may read or assign: its own, global (no org), and shared system roles. */
export function isRoleVisibleToOrg(role: RoleScope, orgId?: string): boolean {
	if (role.isSystemRole || !role.orgId) return true;
	return Boolean(orgId) && role.orgId === orgId;
}

/**
 * Whether an org admin may edit or delete this role.
 * Roles from another org look missing (404) so ids do not leak across tenants.
 * Shared system roles are read-only (403).
 */
export function checkRoleMutableByOrg(
	role: RoleScope,
	orgId?: string,
): { ok: true } | { ok: false; status: 403 | 404; error: string } {
	if (!isRoleVisibleToOrg(role, orgId)) {
		return { ok: false, status: 404, error: "Role not found" };
	}
	if (role.isSystemRole) {
		return {
			ok: false,
			status: 403,
			error:
				"Default roles are read-only. Create a custom role to change permissions.",
		};
	}
	if (!role.orgId) {
		return {
			ok: false,
			status: 403,
			error: "Shared roles are read-only. Create a custom role instead.",
		};
	}
	return { ok: true };
}

/** Keys in `granting` the caller does not hold (directly or by implication). */
export function findUngrantablePermissions(
	held: Iterable<string>,
	granting: Iterable<string>,
): string[] {
	const heldSet = new Set(held);
	const missing = new Set<string>();
	for (const key of granting) {
		if (!permissionSatisfied(heldSet, key as PermissionKey)) {
			missing.add(key);
		}
	}
	return [...missing].sort();
}

export function escalationErrorMessage(missing: string[]): string {
	const sample = missing.slice(0, 5).join(", ");
	const more = missing.length > 5 ? ` and ${missing.length - 5} more` : "";
	return `You can only grant permissions you already have. Missing: ${sample}${more}.`;
}

export type RoleAssignment = { userId: string; roleId: string };

/** True when at least one assignment points at a role holding an admin permission. */
export function orgHasAdmin(
	assignments: readonly RoleAssignment[],
	adminRoleIds: ReadonlySet<string>,
): boolean {
	return assignments.some((a) => adminRoleIds.has(a.roleId));
}

/** True when the change removes the org's last admin (orgs with no admin today are left alone). */
export function wouldRemoveLastAdmin(input: {
	before: readonly RoleAssignment[];
	after: readonly RoleAssignment[];
	adminRoleIdsBefore: ReadonlySet<string>;
	adminRoleIdsAfter: ReadonlySet<string>;
}): boolean {
	return (
		orgHasAdmin(input.before, input.adminRoleIdsBefore) &&
		!orgHasAdmin(input.after, input.adminRoleIdsAfter)
	);
}

export function roleGrantsAdmin(keys: Iterable<string>): boolean {
	const set = new Set(keys);
	return ADMIN_PERMISSION_KEYS.some((k) => set.has(k));
}

export const LAST_ADMIN_ERROR =
	"This change would leave your organization without anyone who can manage roles. Give another person an admin role first.";

/** Every user_roles row in the org (paginated). */
export async function listOrgRoleAssignments(
	orgId: string,
): Promise<RoleAssignment[]> {
	const { tablesDB } = await createAdminClient();
	const rows = await listAllRows<{
		$id: string;
		userId?: string;
		roleId?: string;
	}>(tablesDB, {
		databaseId: appwriteConfig.databaseId || "default-db",
		tableId: "user_roles",
		queries: [Query.equal("orgId", orgId)],
	});
	return rows
		.filter((r) => r.userId && r.roleId)
		.map((r) => ({ userId: String(r.userId), roleId: String(r.roleId) }));
}

/**
 * True when the change leaves the org with nobody holding an admin key
 * (users.assign_roles or roles.manage) that someone holds today.
 * `roleKeysAfter` overrides a role's permission keys after the change.
 */
export async function wouldLockOutOrg(input: {
	before: readonly RoleAssignment[];
	after: readonly RoleAssignment[];
	roleKeysAfter?: Record<string, readonly string[]>;
}): Promise<boolean> {
	const roleIds = [
		...new Set([...input.before, ...input.after].map((a) => a.roleId)),
	];
	const keysBefore = new Map<string, Set<string>>();
	await Promise.all(
		roleIds.map(async (id) => {
			keysBefore.set(id, new Set(await getRolePermissions(id)));
		}),
	);
	const keysAfter = (id: string) =>
		input.roleKeysAfter?.[id]
			? new Set(input.roleKeysAfter[id])
			: (keysBefore.get(id) ?? new Set<string>());

	return ADMIN_PERMISSION_KEYS.some((key) => {
		const holdersBefore = new Set(
			roleIds.filter((id) => keysBefore.get(id)?.has(key)),
		);
		const holdersAfter = new Set(
			roleIds.filter((id) => keysAfter(id).has(key)),
		);
		return wouldRemoveLastAdmin({
			before: input.before,
			after: input.after,
			adminRoleIdsBefore: holdersBefore,
			adminRoleIdsAfter: holdersAfter,
		});
	});
}

export type RoleAssignmentRow = RoleAssignment & {
	rowId: string;
	expiresAt?: string | null;
};

/** user_roles rows that give `roleId` to members of `orgId` (all pages). */
export async function listRoleAssignmentRows(
	roleId: string,
	orgId: string,
): Promise<RoleAssignmentRow[]> {
	const { tablesDB } = await createAdminClient();
	const rows = await listAllRows<{
		$id: string;
		userId?: string;
		roleId?: string;
		expiresAt?: string | null;
	}>(tablesDB, {
		databaseId: appwriteConfig.databaseId || "default-db",
		tableId: "user_roles",
		queries: [Query.equal("roleId", roleId), Query.equal("orgId", orgId)],
	});
	return rows
		.filter((r) => r.userId)
		.map((r) => ({
			rowId: r.$id,
			userId: String(r.userId),
			roleId,
			expiresAt: r.expiresAt ?? null,
		}));
}

/**
 * Assignments after every holder of `fromRoleId` is moved to `toRoleId`.
 * A user who already holds `toRoleId` keeps a single copy of it.
 */
export function reassignRoleMembers(
	assignments: readonly RoleAssignment[],
	fromRoleId: string,
	toRoleId: string,
): RoleAssignment[] {
	const seen = new Set<string>();
	const result: RoleAssignment[] = [];
	for (const a of assignments) {
		const roleId = a.roleId === fromRoleId ? toRoleId : a.roleId;
		const key = `${a.userId}\u0000${roleId}`;
		if (seen.has(key)) continue;
		seen.add(key);
		result.push({ userId: a.userId, roleId });
	}
	return result;
}
