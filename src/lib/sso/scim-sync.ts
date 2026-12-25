/**
 * SCIM directory sync through SSOReady (Enterprise only).
 *
 * SSOReady hosts the SCIM endpoint the identity provider pushes to. This job
 * reads that directory and brings CAALM in line:
 * - mapped directory groups become CAALM groups (source "scim") with the
 *   mapped roles, and their members follow the directory;
 * - people removed from the directory are deactivated and signed out;
 * - admin-level roles are never assigned, whatever the mapping says.
 * People in the directory without a CAALM account are reported, not created.
 */

import { ID, Query } from "node-appwrite";
import { updateUserProfile } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { isAssignmentActive } from "@/lib/rbac/access-expiry";
import { type AuditActor, GovernanceError } from "@/lib/rbac/governance-http";
import { effectiveAssignmentsFromSnapshot } from "@/lib/rbac/group-grants";
import {
	GROUP_TABLES,
	listGroupMemberRows,
	listGroupRoleRows,
	listGroupsForOrg,
	loadOrgAccessSnapshot,
	type RbacGroup,
} from "@/lib/rbac/groups";
import { getOrgMemberIdSet } from "@/lib/rbac/org-members";
import { getOrganization } from "@/lib/rbac/organizations";
import { listAllRows } from "@/lib/rbac/paginate";
import { roleGrantsAdmin } from "@/lib/rbac/role-guards";
import { getPermissionKeysByRole } from "@/lib/rbac/roles";
import { validateRoleIdsUnionForSod } from "@/lib/rbac/separation-of-duties";
import { logAuditEvent } from "@/lib/services/audit-logger";
import CacheManager from "@/lib/services/cache-manager";
import { getAdminUsersApi } from "@/lib/sso/appwrite-users";
import { getSsoConnection } from "@/lib/sso/connections";
import {
	canUseEnterpriseSso,
	SSO_UPGRADE_MESSAGE,
} from "@/lib/sso/entitlement";
import {
	isRoleBlockedForScim,
	type OrgMember,
	planScimSync,
} from "@/lib/sso/scim-mapping";
import {
	createSsoReadyClient,
	type SsoReadyClient,
} from "@/lib/sso/ssoready-client";

export type ScimSyncResult = {
	groupsSynced: number;
	membersAdded: number;
	membersRemoved: number;
	rolesChanged: number;
	deactivated: number;
	keptLastAdmin: number;
	notInvited: number;
	skippedForSod: number;
	unmatchedMappings: string[];
	blockedRoleIds: string[];
};

const databaseId = () => appwriteConfig.databaseId || "default-db";

type MemberRow = OrgMember & { accountId?: string };

async function loadOrgMembers(orgId: string): Promise<MemberRow[]> {
	const memberIds = [...(await getOrgMemberIdSet(orgId))];
	const { tablesDB } = await createAdminClient();
	const usersTable = appwriteConfig.usersCollectionId || "users";
	const byId = new Map<string, MemberRow>();
	const add = (rows: unknown[]) => {
		for (const raw of rows as Array<Record<string, unknown>>) {
			const id = String(raw.$id || "");
			if (!id || byId.has(id)) continue;
			byId.set(id, {
				userId: id,
				email: String(raw.email || ""),
				status: (raw.status as string | null) ?? null,
				accountId: raw.accountId ? String(raw.accountId) : undefined,
			});
		}
	};
	add(
		await listAllRows(tablesDB, {
			databaseId: databaseId(),
			tableId: usersTable,
			queries: [Query.equal("orgId", orgId)],
		}),
	);
	for (let i = 0; i < memberIds.length; i += 100) {
		const chunk = memberIds.slice(i, i + 100);
		for (const field of ["$id", "accountId"]) {
			add(
				await listAllRows(tablesDB, {
					databaseId: databaseId(),
					tableId: usersTable,
					queries: [Query.equal(field, chunk)],
				}),
			);
		}
	}
	return [...byId.values()];
}

function auditSync(
	actor: AuditActor,
	orgId: string,
	entry: {
		event_id: string;
		event_title: string;
		action: "create" | "update" | "delete";
		target_type: string;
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
	});
}

export async function runScimSync(input: {
	orgId: string;
	actor: AuditActor;
	client?: SsoReadyClient;
}): Promise<ScimSyncResult> {
	const { orgId, actor } = input;
	const org = await getOrganization(orgId);
	if (!org || !canUseEnterpriseSso(org.subscriptionTier)) {
		throw new GovernanceError(403, SSO_UPGRADE_MESSAGE);
	}
	const connection = await getSsoConnection(orgId);
	if (!connection.scimEnabled) {
		throw new GovernanceError(409, "Turn on directory sync first.");
	}
	const client = input.client ?? createSsoReadyClient();
	if (!client.isConfigured()) {
		throw new GovernanceError(
			503,
			"Single sign-on is not configured on this server yet.",
		);
	}
	const ref = {
		organizationId: connection.ssoreadyOrganizationId,
		organizationExternalId: connection.ssoreadyExternalId,
	};

	const [scimUsers, scimGroups] = await Promise.all([
		client.listScimUsers(ref),
		client.listScimGroups(ref),
	]);
	const wanted = new Set(
		connection.groupRoleMap.map((m) => m.scimGroup.toLowerCase()),
	);
	const membersByScimGroup: Record<string, string[]> = {};
	for (const group of scimGroups) {
		if (!group.id || group.deleted) continue;
		const matches =
			wanted.has(group.id.toLowerCase()) ||
			wanted.has(String(group.displayName ?? "").toLowerCase());
		if (!matches) continue;
		membersByScimGroup[group.id] = (await client.listScimUsers(ref, group.id))
			.map((u) => u.id)
			.filter((id): id is string => Boolean(id));
	}

	const orgMembers = await loadOrgMembers(orgId);
	const snapshot = await loadOrgAccessSnapshot(orgId);
	const assignments = effectiveAssignmentsFromSnapshot(snapshot);
	const mappedRoleIds = connection.groupRoleMap.flatMap((m) => m.roleIds);
	const keysByRole = await getPermissionKeysByRole([
		...new Set([...assignments.map((a) => a.roleId), ...mappedRoleIds]),
	]);
	const adminRawIds = new Set(
		assignments
			.filter((a) => roleGrantsAdmin(keysByRole[a.roleId] ?? []))
			.map((a) => a.userId),
	);
	const adminUserIds = new Set(
		orgMembers
			.filter(
				(m) =>
					adminRawIds.has(m.userId) ||
					(m.accountId ? adminRawIds.has(m.accountId) : false),
			)
			.map((m) => m.userId),
	);
	const blockedRoleIds = new Set(
		mappedRoleIds.filter((id) =>
			isRoleBlockedForScim(id, keysByRole[id] ?? []),
		),
	);

	const plan = planScimSync({
		scimUsers,
		scimGroups,
		membersByScimGroup,
		mappings: connection.groupRoleMap,
		blockedRoleIds,
		orgMembers,
		adminUserIds,
	});

	const result: ScimSyncResult = {
		groupsSynced: 0,
		membersAdded: 0,
		membersRemoved: 0,
		rolesChanged: 0,
		deactivated: 0,
		keptLastAdmin: plan.keptLastAdminUserIds.length,
		notInvited: plan.notInvitedEmails.length,
		skippedForSod: 0,
		unmatchedMappings: plan.unmatchedMappings,
		blockedRoleIds: [...blockedRoleIds],
	};

	const { tablesDB } = await createAdminClient();
	const users = getAdminUsersApi();
	const existingGroups = await listGroupsForOrg(orgId);

	for (const planned of plan.groups) {
		let group: RbacGroup | undefined = existingGroups.find(
			(g) => g.source === "scim" && g.externalId === planned.scimGroupId,
		);
		if (!group) {
			const created = (await tablesDB.createRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.groups(),
				rowId: ID.unique(),
				data: {
					orgId,
					name: planned.name.slice(0, 128),
					description: "Managed by your identity provider",
					source: "scim",
					externalId: planned.scimGroupId,
					createdBy: actor.id,
				},
			})) as unknown as RbacGroup;
			group = created;
			await auditSync(actor, orgId, {
				event_id: "scim_group_created",
				event_title: "Directory group linked",
				action: "create",
				target_type: "rbac_group",
				target_id: created.$id,
				target_label: planned.name,
				summary: `Directory sync created group "${planned.name}"`,
			});
		} else if (group.name !== planned.name) {
			await tablesDB.updateRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.groups(),
				rowId: group.$id,
				data: { name: planned.name.slice(0, 128) },
			});
		}
		result.groupsSynced++;

		// Roles follow the mapping (admin roles were already filtered out)
		const roleRows = await listGroupRoleRows(group.$id, orgId);
		const haveRoles = roleRows.map((r) => r.roleId);
		const addRoles = planned.roleIds.filter((id) => !haveRoles.includes(id));
		const dropRoles = roleRows.filter(
			(r) => !planned.roleIds.includes(r.roleId),
		);
		for (const roleId of addRoles) {
			await tablesDB.createRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.roles(),
				rowId: ID.unique(),
				data: { groupId: group.$id, roleId, orgId, assignedBy: actor.id },
			});
		}
		for (const row of dropRoles) {
			await tablesDB.deleteRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.roles(),
				rowId: row.$id,
			});
		}
		if (addRoles.length + dropRoles.length > 0) {
			result.rolesChanged += addRoles.length + dropRoles.length;
			await auditSync(actor, orgId, {
				event_id: "scim_group_roles_synced",
				event_title: "Directory group roles synced",
				action: "update",
				target_type: "rbac_group",
				target_id: group.$id,
				target_label: planned.name,
				summary: `Directory sync changed the roles of "${planned.name}"`,
				changes: [
					{
						field: "roleIds",
						before: haveRoles.sort().join(", "),
						after: [...planned.roleIds].sort().join(", "),
					},
				],
			});
		}

		// Members follow the directory
		const memberRows = await listGroupMemberRows(group.$id, orgId);
		const current = new Set(
			memberRows
				.filter((m) => isAssignmentActive(m.expiresAt))
				.map((m) => m.userId),
		);
		const added: string[] = [];
		for (const userId of planned.memberUserIds) {
			if (current.has(userId)) continue;
			const roleIds = [
				...new Set([
					...assignments
						.filter((a) => a.userId === userId)
						.map((a) => a.roleId),
					...planned.roleIds,
				]),
			];
			const sod = await validateRoleIdsUnionForSod(roleIds);
			if (!sod.ok) {
				result.skippedForSod++;
				continue;
			}
			await tablesDB.createRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.members(),
				rowId: ID.unique(),
				data: {
					groupId: group.$id,
					userId,
					orgId,
					addedBy: actor.id,
					source: "scim",
				},
			});
			added.push(userId);
		}
		const removed: string[] = [];
		for (const row of memberRows) {
			if (planned.memberUserIds.includes(row.userId)) continue;
			await tablesDB.deleteRow({
				databaseId: databaseId(),
				tableId: GROUP_TABLES.members(),
				rowId: row.$id,
			});
			removed.push(row.userId);
		}
		result.membersAdded += added.length;
		result.membersRemoved += removed.length;
		if (added.length + removed.length > 0) {
			await auditSync(actor, orgId, {
				event_id: "scim_group_members_synced",
				event_title: "Directory group members synced",
				action: "update",
				target_type: "rbac_group",
				target_id: group.$id,
				target_label: planned.name,
				summary: `Directory sync added ${added.length} and removed ${removed.length} members in "${planned.name}"`,
				changes: [
					...added.map((id) => ({
						field: `member:${id}`,
						before: null,
						after: "member",
					})),
					...removed.map((id) => ({
						field: `member:${id}`,
						before: "member",
						after: null,
					})),
				],
			});
		}
	}

	// Deprovisioned people: deactivate and end their sessions
	for (const userId of plan.deactivateUserIds) {
		const member = orgMembers.find((m) => m.userId === userId);
		if (!member?.accountId) continue;
		try {
			await updateUserProfile({
				accountId: member.accountId,
				status: "inactive",
			});
			await users.deleteSessions({ userId: member.accountId }).catch(() => {});
			result.deactivated++;
			await auditSync(actor, orgId, {
				event_id: "scim_user_deactivated",
				event_title: "User deactivated by directory sync",
				action: "update",
				target_type: "user",
				target_id: userId,
				target_label: member.email,
				summary: `Directory sync deactivated ${member.email} after they were removed from the identity provider`,
				changes: [
					{
						field: "status",
						before: member.status ?? "active",
						after: "inactive",
					},
				],
			});
		} catch (error) {
			console.error("[scim-sync] Could not deactivate user:", userId, error);
		}
	}

	if (
		result.membersAdded +
			result.membersRemoved +
			result.rolesChanged +
			result.deactivated >
		0
	) {
		await CacheManager.invalidateRBAC();
	}
	await auditSync(actor, orgId, {
		event_id: "scim_sync_completed",
		event_title: "Directory sync finished",
		action: "update",
		target_type: "sso_connection",
		target_id: orgId,
		target_label: "SCIM",
		summary: `Directory sync: ${result.groupsSynced} groups, ${result.membersAdded} added, ${result.membersRemoved} removed, ${result.deactivated} deactivated`,
		metadata: result,
	});
	return result;
}
