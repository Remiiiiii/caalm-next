/**
 * User groups: data access for rbac_groups, rbac_group_members and
 * rbac_group_roles. Members of a group hold every role granted to the group
 * until their membership expires. All reads are scoped to one org.
 */

import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { isAssignmentActive } from "@/lib/rbac/access-expiry";
import {
	type AccessSnapshot,
	effectiveAssignmentsFromSnapshot,
	type GroupMembershipGrant,
	type GroupRoleGrant,
} from "@/lib/rbac/group-grants";
import { listAllRows } from "@/lib/rbac/paginate";
import type { RoleAssignment } from "@/lib/rbac/role-guards";

export type GroupSource = "manual" | "scim";

export type RbacGroup = {
	$id: string;
	orgId: string;
	name: string;
	description?: string | null;
	source?: GroupSource | string | null;
	externalId?: string | null;
	createdBy?: string | null;
	$createdAt?: string;
};

export type GroupMemberRow = {
	$id: string;
	groupId: string;
	userId: string;
	orgId: string;
	expiresAt?: string | null;
	addedBy?: string | null;
	source?: string | null;
	$createdAt?: string;
};

export type GroupRoleRow = {
	$id: string;
	groupId: string;
	roleId: string;
	orgId: string;
	assignedBy?: string | null;
};

export const GROUP_TABLES = {
	groups: () => appwriteConfig.rbacGroupsCollectionId,
	members: () => appwriteConfig.rbacGroupMembersCollectionId,
	roles: () => appwriteConfig.rbacGroupRolesCollectionId,
};

const databaseId = () => appwriteConfig.databaseId || "default-db";

function anyEqual(field: string, values: string[]): string {
	return values.length === 1
		? Query.equal(field, values[0])
		: Query.or(values.map((v) => Query.equal(field, v)));
}

export async function listGroupsForOrg(orgId: string): Promise<RbacGroup[]> {
	const { tablesDB } = await createAdminClient();
	return listAllRows<RbacGroup>(tablesDB, {
		databaseId: databaseId(),
		tableId: GROUP_TABLES.groups(),
		queries: [Query.equal("orgId", orgId)],
	});
}

/** The group, or null when it is missing or belongs to another org. */
export async function getGroupForOrg(
	groupId: string,
	orgId: string,
): Promise<RbacGroup | null> {
	try {
		const { tablesDB } = await createAdminClient();
		const row = (await tablesDB.getRow({
			databaseId: databaseId(),
			tableId: GROUP_TABLES.groups(),
			rowId: groupId,
		})) as unknown as RbacGroup;
		return row?.orgId === orgId ? row : null;
	} catch {
		return null;
	}
}

export async function listGroupMemberRows(
	groupId: string,
	orgId: string,
): Promise<GroupMemberRow[]> {
	const { tablesDB } = await createAdminClient();
	return listAllRows<GroupMemberRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: GROUP_TABLES.members(),
		queries: [Query.equal("groupId", groupId), Query.equal("orgId", orgId)],
	});
}

export async function listGroupRoleRows(
	groupId: string,
	orgId: string,
): Promise<GroupRoleRow[]> {
	const { tablesDB } = await createAdminClient();
	return listAllRows<GroupRoleRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: GROUP_TABLES.roles(),
		queries: [Query.equal("groupId", groupId), Query.equal("orgId", orgId)],
	});
}

export async function listOrgGroupMemberships(
	orgId: string,
): Promise<GroupMemberRow[]> {
	const { tablesDB } = await createAdminClient();
	return listAllRows<GroupMemberRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: GROUP_TABLES.members(),
		queries: [Query.equal("orgId", orgId)],
	});
}

export async function listOrgGroupRoles(
	orgId: string,
): Promise<GroupRoleRow[]> {
	const { tablesDB } = await createAdminClient();
	return listAllRows<GroupRoleRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: GROUP_TABLES.roles(),
		queries: [Query.equal("orgId", orgId)],
	});
}

/**
 * Group memberships and the roles of those groups for one user, under any of
 * their ids (Auth account id or users-table row id).
 */
export async function loadUserGroupGrants(
	candidateUserIds: string[],
	orgId: string,
): Promise<{
	memberships: GroupMembershipGrant[];
	groupRoles: GroupRoleGrant[];
}> {
	const ids = [...new Set(candidateUserIds.filter(Boolean))];
	if (ids.length === 0 || !orgId) return { memberships: [], groupRoles: [] };

	const { tablesDB } = await createAdminClient();
	const memberRows = await listAllRows<GroupMemberRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: GROUP_TABLES.members(),
		queries: [anyEqual("userId", ids), Query.equal("orgId", orgId)],
	});
	const memberships = memberRows.map((m) => ({
		userId: m.userId,
		groupId: m.groupId,
		expiresAt: m.expiresAt ?? null,
	}));
	const groupIds = [
		...new Set(
			memberships
				.filter((m) => isAssignmentActive(m.expiresAt))
				.map((m) => m.groupId),
		),
	];
	if (groupIds.length === 0) return { memberships, groupRoles: [] };

	const roleRows = await listAllRows<GroupRoleRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: GROUP_TABLES.roles(),
		queries: [anyEqual("groupId", groupIds), Query.equal("orgId", orgId)],
	});
	return {
		memberships,
		groupRoles: roleRows.map((r) => ({ groupId: r.groupId, roleId: r.roleId })),
	};
}

export type DirectAssignmentRow = {
	$id: string;
	userId: string;
	roleId: string;
	orgId: string;
	expiresAt?: string | null;
	$createdAt?: string;
};

export async function listOrgDirectAssignmentRows(
	orgId: string,
): Promise<DirectAssignmentRow[]> {
	const { tablesDB } = await createAdminClient();
	return listAllRows<DirectAssignmentRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: "user_roles",
		queries: [Query.equal("orgId", orgId)],
	});
}

/** Every direct assignment, membership and group role in the org. */
export async function loadOrgAccessSnapshot(
	orgId: string,
): Promise<AccessSnapshot> {
	const [direct, memberships, groupRoles] = await Promise.all([
		listOrgDirectAssignmentRows(orgId),
		listOrgGroupMemberships(orgId),
		listOrgGroupRoles(orgId),
	]);
	return {
		direct: direct.map((r) => ({
			userId: r.userId,
			roleId: r.roleId,
			expiresAt: r.expiresAt ?? null,
		})),
		memberships: memberships.map((m) => ({
			userId: m.userId,
			groupId: m.groupId,
			expiresAt: m.expiresAt ?? null,
		})),
		groupRoles: groupRoles.map((g) => ({
			groupId: g.groupId,
			roleId: g.roleId,
		})),
	};
}

/**
 * Every (user, role) pair that grants access in the org right now: active
 * direct assignments plus roles that come from active group memberships.
 * Used by the last-admin guard so group admins count.
 */
export async function listOrgEffectiveAssignments(
	orgId: string,
	now: Date = new Date(),
): Promise<RoleAssignment[]> {
	return effectiveAssignmentsFromSnapshot(
		await loadOrgAccessSnapshot(orgId),
		now,
	);
}
