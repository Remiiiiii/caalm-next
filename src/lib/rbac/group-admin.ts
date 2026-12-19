/**
 * Group administration with the same guards as direct role assignment:
 * org scoping, no privilege escalation, separation of duties, and the
 * last-admin lockout. Every change is audited and clears RBAC caches.
 */

import { ID } from "node-appwrite";
import type { PermissionKey } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { parseExpiresAtInput } from "@/lib/rbac/access-expiry";
import { type AuditActor, GovernanceError } from "@/lib/rbac/governance-http";
import {
	type AccessSnapshot,
	effectiveAssignmentsFromSnapshot,
} from "@/lib/rbac/group-grants";
import {
	GROUP_TABLES,
	getGroupForOrg,
	listGroupMemberRows,
	listGroupRoleRows,
	loadOrgAccessSnapshot,
	type RbacGroup,
} from "@/lib/rbac/groups";
import { validateUserOrgAccess } from "@/lib/rbac/permissions";
import {
	escalationErrorMessage,
	findUngrantablePermissions,
	isRoleVisibleToOrg,
	LAST_ADMIN_ERROR,
	wouldLockOutOrg,
} from "@/lib/rbac/role-guards";
import { getRole, getRolePermissions } from "@/lib/rbac/roles";
import { deleteScopeRuleForSubject } from "@/lib/rbac/scope-rules";
import { validateRoleIdsUnionForSod } from "@/lib/rbac/separation-of-duties";
import { logAuditEvent } from "@/lib/services/audit-logger";
import CacheManager from "@/lib/services/cache-manager";

const databaseId = () => appwriteConfig.databaseId || "default-db";

export const SCIM_MANAGED_ERROR =
	"This group is managed by your identity provider. Change its members there.";

function audit(
	actor: AuditActor,
	orgId: string,
	entry: {
		event_id: string;
		event_title: string;
		action: "create" | "update" | "delete";
		target_id: string;
		target_label: string;
		summary: string;
		changes?: Array<{
			field: string;
			before?: string | null;
			after?: string | null;
		}>;
		metadata?: Record<string, unknown>;
	},
) {
	return logAuditEvent({
		...entry,
		source: "caalm",
		user_id: actor.id,
		user_name: actor.name,
		user_email: actor.email,
		orgId,
		status: "success",
		module: "governance",
		target_type: "rbac_group",
	});
}

async function requireGroup(groupId: string, orgId: string) {
	const group = await getGroupForOrg(groupId, orgId);
	if (!group) throw new GovernanceError(404, "Group not found");
	return group;
}

function validateName(raw: unknown): string {
	const name = typeof raw === "string" ? raw.trim() : "";
	if (!name) throw new GovernanceError(400, "Give the group a name.");
	if (name.length > 128) {
		throw new GovernanceError(
			400,
			"Group names can be at most 128 characters.",
		);
	}
	return name;
}

/** Fail with 409 when the snapshot change leaves nobody able to manage access. */
async function assertNoLockout(before: AccessSnapshot, after: AccessSnapshot) {
	const locked = await wouldLockOutOrg({
		before: effectiveAssignmentsFromSnapshot(before),
		after: effectiveAssignmentsFromSnapshot(after),
	});
	if (locked) throw new GovernanceError(409, LAST_ADMIN_ERROR);
}

/** SoD over every role each listed user would hold after the change. */
async function assertSodForUsers(userIds: string[], after: AccessSnapshot) {
	const assignments = effectiveAssignmentsFromSnapshot(after);
	for (const userId of new Set(userIds)) {
		const roleIds = assignments
			.filter((a) => a.userId === userId)
			.map((a) => a.roleId);
		if (roleIds.length === 0) continue;
		const sod = await validateRoleIdsUnionForSod(roleIds);
		if (!sod.ok) throw new GovernanceError(400, sod.message);
	}
}

async function permissionKeysForRoles(roleIds: string[]): Promise<string[]> {
	const keys: string[] = [];
	for (const roleId of roleIds)
		keys.push(...(await getRolePermissions(roleId)));
	return keys;
}

export async function createGroup(input: {
	orgId: string;
	name: unknown;
	description?: unknown;
	actor: AuditActor;
}): Promise<RbacGroup> {
	const name = validateName(input.name);
	const description =
		typeof input.description === "string"
			? input.description.trim().slice(0, 512)
			: "";
	const { tablesDB } = await createAdminClient();
	const row = (await tablesDB.createRow({
		databaseId: databaseId(),
		tableId: GROUP_TABLES.groups(),
		rowId: ID.unique(),
		data: {
			orgId: input.orgId,
			name,
			description,
			source: "manual",
			createdBy: input.actor.id,
		},
	})) as unknown as RbacGroup;
	await audit(input.actor, input.orgId, {
		event_id: "rbac_group_created",
		event_title: "Group created",
		action: "create",
		target_id: row.$id,
		target_label: name,
		summary: `${input.actor.name} created group "${name}"`,
		changes: [{ field: "name", before: null, after: name }],
	});
	return row;
}

export async function updateGroup(input: {
	orgId: string;
	groupId: string;
	name?: unknown;
	description?: unknown;
	actor: AuditActor;
}): Promise<RbacGroup> {
	const group = await requireGroup(input.groupId, input.orgId);
	const data: Record<string, string> = {};
	const changes: Array<{ field: string; before: string; after: string }> = [];
	if (input.name !== undefined) {
		const name = validateName(input.name);
		if (name !== group.name) {
			data.name = name;
			changes.push({ field: "name", before: group.name, after: name });
		}
	}
	if (input.description !== undefined) {
		const description =
			typeof input.description === "string"
				? input.description.trim().slice(0, 512)
				: "";
		if (description !== (group.description ?? "")) {
			data.description = description;
			changes.push({
				field: "description",
				before: group.description ?? "",
				after: description,
			});
		}
	}
	if (changes.length === 0) return group;
	const { tablesDB } = await createAdminClient();
	const row = (await tablesDB.updateRow({
		databaseId: databaseId(),
		tableId: GROUP_TABLES.groups(),
		rowId: group.$id,
		data,
	})) as unknown as RbacGroup;
	await audit(input.actor, input.orgId, {
		event_id: "rbac_group_updated",
		event_title: "Group updated",
		action: "update",
		target_id: group.$id,
		target_label: row.name,
		summary: `${input.actor.name} updated group "${row.name}"`,
		changes,
	});
	return row;
}

export async function deleteGroup(input: {
	orgId: string;
	groupId: string;
	actor: AuditActor;
}): Promise<void> {
	const group = await requireGroup(input.groupId, input.orgId);
	const before = await loadOrgAccessSnapshot(input.orgId);
	await assertNoLockout(before, {
		...before,
		memberships: before.memberships.filter((m) => m.groupId !== group.$id),
		groupRoles: before.groupRoles.filter((g) => g.groupId !== group.$id),
	});

	const [members, roles] = await Promise.all([
		listGroupMemberRows(group.$id, input.orgId),
		listGroupRoleRows(group.$id, input.orgId),
	]);
	const { tablesDB } = await createAdminClient();
	for (const m of members) {
		await tablesDB.deleteRow({
			databaseId: databaseId(),
			tableId: GROUP_TABLES.members(),
			rowId: m.$id,
		});
	}
	for (const r of roles) {
		await tablesDB.deleteRow({
			databaseId: databaseId(),
			tableId: GROUP_TABLES.roles(),
			rowId: r.$id,
		});
	}
	await deleteScopeRuleForSubject(input.orgId, "group", group.$id);
	await tablesDB.deleteRow({
		databaseId: databaseId(),
		tableId: GROUP_TABLES.groups(),
		rowId: group.$id,
	});
	await CacheManager.invalidateRBAC();
	await audit(input.actor, input.orgId, {
		event_id: "rbac_group_deleted",
		event_title: "Group deleted",
		action: "delete",
		target_id: group.$id,
		target_label: group.name,
		summary: `${input.actor.name} deleted group "${group.name}" (${members.length} members, ${roles.length} roles)`,
		changes: [
			{ field: "name", before: group.name, after: null },
			{
				field: "roleIds",
				before: roles
					.map((r) => r.roleId)
					.sort()
					.join(", "),
				after: null,
			},
		],
		metadata: {
			memberUserIds: members.map((m) => m.userId),
			roleIds: roles.map((r) => r.roleId),
		},
	});
}

/** Replace the roles a group grants. */
export async function setGroupRoles(input: {
	orgId: string;
	groupId: string;
	roleIds: unknown;
	actor: AuditActor;
	callerPermissions: readonly PermissionKey[];
}): Promise<string[]> {
	const group = await requireGroup(input.groupId, input.orgId);
	if (!Array.isArray(input.roleIds)) {
		throw new GovernanceError(400, "roleIds must be a list of role ids.");
	}
	const nextRoleIds = [
		...new Set(
			input.roleIds.filter(
				(id): id is string => typeof id === "string" && id.length > 0,
			),
		),
	];
	const current = await listGroupRoleRows(group.$id, input.orgId);
	const currentIds = [...new Set(current.map((r) => r.roleId))];
	const added = nextRoleIds.filter((id) => !currentIds.includes(id));
	const removed = currentIds.filter((id) => !nextRoleIds.includes(id));
	if (added.length === 0 && removed.length === 0) return currentIds;

	for (const roleId of added) {
		const role = await getRole(roleId);
		if (!role || !isRoleVisibleToOrg(role, input.orgId)) {
			throw new GovernanceError(404, "Role not found");
		}
	}
	const missing = findUngrantablePermissions(
		input.callerPermissions,
		await permissionKeysForRoles(added),
	);
	if (missing.length > 0) {
		throw new GovernanceError(403, escalationErrorMessage(missing));
	}

	const before = await loadOrgAccessSnapshot(input.orgId);
	const after: AccessSnapshot = {
		...before,
		groupRoles: [
			...before.groupRoles.filter((g) => g.groupId !== group.$id),
			...nextRoleIds.map((roleId) => ({ groupId: group.$id, roleId })),
		],
	};
	if (removed.length > 0) await assertNoLockout(before, after);
	if (added.length > 0) {
		await assertSodForUsers(
			before.memberships
				.filter((m) => m.groupId === group.$id)
				.map((m) => m.userId),
			after,
		);
	}

	const { tablesDB } = await createAdminClient();
	for (const row of current) {
		if (removed.includes(row.roleId)) {
			await tablesDB.deleteRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.roles(),
				rowId: row.$id,
			});
		}
	}
	for (const roleId of added) {
		await tablesDB.createRow({
			databaseId: databaseId(),
			tableId: GROUP_TABLES.roles(),
			rowId: ID.unique(),
			data: {
				groupId: group.$id,
				roleId,
				orgId: input.orgId,
				assignedBy: input.actor.id,
			},
		});
	}
	await CacheManager.invalidateRBAC();
	await audit(input.actor, input.orgId, {
		event_id: "rbac_group_roles_updated",
		event_title: "Group roles updated",
		action: "update",
		target_id: group.$id,
		target_label: group.name,
		summary: `${input.actor.name} changed the roles of group "${group.name}" (${added.length} added, ${removed.length} removed)`,
		changes: [
			{
				field: "roleIds",
				before: [...currentIds].sort().join(", "),
				after: [...nextRoleIds].sort().join(", "),
			},
		],
		metadata: { added, removed },
	});
	return nextRoleIds;
}

/** Add people to a group, or change the end date of their membership. */
export async function addGroupMembers(input: {
	orgId: string;
	groupId: string;
	userIds: unknown;
	expiresAt?: unknown;
	actor: AuditActor;
	callerPermissions: readonly PermissionKey[];
	/** SCIM sync may edit SCIM groups; people may not */
	allowScimManaged?: boolean;
}): Promise<void> {
	const group = await requireGroup(input.groupId, input.orgId);
	if (group.source === "scim" && !input.allowScimManaged) {
		throw new GovernanceError(409, SCIM_MANAGED_ERROR);
	}
	if (!Array.isArray(input.userIds) || input.userIds.length === 0) {
		throw new GovernanceError(400, "Pick at least one person to add.");
	}
	const userIds = [
		...new Set(
			input.userIds.filter(
				(id): id is string => typeof id === "string" && id.length > 0,
			),
		),
	];
	const expiry = parseExpiresAtInput(input.expiresAt);
	if (!expiry.ok) throw new GovernanceError(400, expiry.error);

	for (const userId of userIds) {
		if (!(await validateUserOrgAccess(userId, input.orgId))) {
			throw new GovernanceError(404, "User not found in this organization");
		}
	}

	const groupRoles = await listGroupRoleRows(group.$id, input.orgId);
	const missing = findUngrantablePermissions(
		input.callerPermissions,
		await permissionKeysForRoles(groupRoles.map((r) => r.roleId)),
	);
	if (missing.length > 0) {
		throw new GovernanceError(403, escalationErrorMessage(missing));
	}

	const before = await loadOrgAccessSnapshot(input.orgId);
	const after: AccessSnapshot = {
		...before,
		memberships: [
			...before.memberships.filter(
				(m) => !(m.groupId === group.$id && userIds.includes(m.userId)),
			),
			...userIds.map((userId) => ({
				userId,
				groupId: group.$id,
				expiresAt: expiry.value,
			})),
		],
	};
	await assertSodForUsers(userIds, after);

	const existing = await listGroupMemberRows(group.$id, input.orgId);
	const { tablesDB } = await createAdminClient();
	const changes: Array<{
		field: string;
		before: string | null;
		after: string;
	}> = [];
	for (const userId of userIds) {
		const rows = existing.filter((m) => m.userId === userId);
		const [keep, ...dupes] = rows;
		for (const dupe of dupes) {
			await tablesDB.deleteRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.members(),
				rowId: dupe.$id,
			});
		}
		if (keep) {
			if ((keep.expiresAt ?? null) !== expiry.value) {
				await tablesDB.updateRow({
					databaseId: databaseId(),
					tableId: GROUP_TABLES.members(),
					rowId: keep.$id,
					data: { expiresAt: expiry.value },
				});
				changes.push({
					field: `member:${userId}:expiresAt`,
					before: keep.expiresAt ?? "permanent",
					after: expiry.value ?? "permanent",
				});
			}
			continue;
		}
		await tablesDB.createRow({
			databaseId: databaseId(),
			tableId: GROUP_TABLES.members(),
			rowId: ID.unique(),
			data: {
				groupId: group.$id,
				userId,
				orgId: input.orgId,
				expiresAt: expiry.value,
				addedBy: input.actor.id,
				source: input.allowScimManaged ? "scim" : "manual",
			},
		});
		changes.push({
			field: `member:${userId}`,
			before: null,
			after: expiry.value ? `until ${expiry.value}` : "permanent",
		});
	}
	if (changes.length === 0) return;
	await CacheManager.invalidateRBAC();
	await audit(input.actor, input.orgId, {
		event_id: "rbac_group_members_added",
		event_title: "Group members added",
		action: "update",
		target_id: group.$id,
		target_label: group.name,
		summary: `${input.actor.name} updated ${changes.length} ${changes.length === 1 ? "membership" : "memberships"} in group "${group.name}"`,
		changes,
		metadata: { userIds, expiresAt: expiry.value },
	});
}

export async function removeGroupMember(input: {
	orgId: string;
	groupId: string;
	userId: string;
	actor: AuditActor;
	allowScimManaged?: boolean;
	reason?: string;
}): Promise<void> {
	const group = await requireGroup(input.groupId, input.orgId);
	if (group.source === "scim" && !input.allowScimManaged) {
		throw new GovernanceError(409, SCIM_MANAGED_ERROR);
	}
	const rows = (await listGroupMemberRows(group.$id, input.orgId)).filter(
		(m) => m.userId === input.userId,
	);
	if (rows.length === 0) {
		throw new GovernanceError(404, "That person is not in this group.");
	}
	const before = await loadOrgAccessSnapshot(input.orgId);
	await assertNoLockout(before, {
		...before,
		memberships: before.memberships.filter(
			(m) => !(m.groupId === group.$id && m.userId === input.userId),
		),
	});
	const { tablesDB } = await createAdminClient();
	for (const row of rows) {
		await tablesDB.deleteRow({
			databaseId: databaseId(),
			tableId: GROUP_TABLES.members(),
			rowId: row.$id,
		});
	}
	await CacheManager.invalidateRBAC();
	await audit(input.actor, input.orgId, {
		event_id: "rbac_group_member_removed",
		event_title: "Group member removed",
		action: "update",
		target_id: group.$id,
		target_label: group.name,
		summary: `${input.actor.name} removed a member from group "${group.name}"${input.reason ? ` (${input.reason})` : ""}`,
		changes: [
			{ field: `member:${input.userId}`, before: "member", after: null },
		],
		metadata: { userId: input.userId, reason: input.reason },
	});
}
