/**
 * Scheduled cleanup for temporary access. Expired rows already grant nothing
 * (checks compare expiresAt at read time); this removes them and writes the
 * audit trail that says the access ended.
 */

import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { GROUP_TABLES } from "@/lib/rbac/groups";
import { listAllRows } from "@/lib/rbac/paginate";
import { logAuditEvent } from "@/lib/services/audit-logger";
import CacheManager from "@/lib/services/cache-manager";

export const SYSTEM_ACTOR = {
	id: "system",
	name: "CAALM scheduler",
	email: "",
};

type ExpiringRow = {
	$id: string;
	userId: string;
	orgId: string;
	roleId?: string;
	groupId?: string;
	expiresAt?: string | null;
};

export type ExpiryCleanupResult = {
	roleAssignmentsRemoved: number;
	groupMembershipsRemoved: number;
	failures: number;
};

async function removeExpired(
	tableId: string,
	kind: "role" | "group",
	now: Date,
	result: ExpiryCleanupResult,
) {
	const { tablesDB } = await createAdminClient();
	const databaseId = appwriteConfig.databaseId || "default-db";
	const rows = await listAllRows<ExpiringRow>(tablesDB, {
		databaseId,
		tableId,
		queries: [
			Query.isNotNull("expiresAt"),
			Query.lessThanEqual("expiresAt", now.toISOString()),
		],
	});
	for (const row of rows) {
		try {
			await tablesDB.deleteRow({ databaseId, tableId, rowId: row.$id });
			if (kind === "role") result.roleAssignmentsRemoved++;
			else result.groupMembershipsRemoved++;
			await logAuditEvent({
				event_id:
					kind === "role"
						? "rbac_temporary_role_expired"
						: "rbac_temporary_group_membership_expired",
				event_title:
					kind === "role"
						? "Temporary role access ended"
						: "Temporary group membership ended",
				action: "delete",
				source: "caalm",
				user_id: SYSTEM_ACTOR.id,
				user_name: SYSTEM_ACTOR.name,
				user_email: SYSTEM_ACTOR.email,
				orgId: row.orgId,
				status: "success",
				module: "governance",
				target_type: kind === "role" ? "user_role" : "rbac_group_member",
				target_id: row.userId,
				target_label: row.userId,
				summary:
					kind === "role"
						? `Temporary access to role ${row.roleId} ended for user ${row.userId}`
						: `Temporary membership in group ${row.groupId} ended for user ${row.userId}`,
				changes: [
					{
						field: kind === "role" ? "roleId" : "groupId",
						before: (kind === "role" ? row.roleId : row.groupId) ?? null,
						after: null,
					},
					{ field: "expiresAt", before: row.expiresAt ?? null, after: null },
				],
				metadata: { userId: row.userId, expiresAt: row.expiresAt },
			});
		} catch (error) {
			result.failures++;
			console.error("[expiry-cleanup] Could not remove row:", row.$id, error);
		}
	}
}

export async function cleanupExpiredAccess(
	now: Date = new Date(),
): Promise<ExpiryCleanupResult> {
	const result: ExpiryCleanupResult = {
		roleAssignmentsRemoved: 0,
		groupMembershipsRemoved: 0,
		failures: 0,
	};
	await removeExpired("user_roles", "role", now, result);
	await removeExpired(GROUP_TABLES.members(), "group", now, result);
	if (result.roleAssignmentsRemoved + result.groupMembershipsRemoved > 0) {
		await CacheManager.invalidateRBAC();
	}
	return result;
}
