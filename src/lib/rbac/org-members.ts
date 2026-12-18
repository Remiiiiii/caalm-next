/**
 * Org membership lookups for tenant-scoping user reads.
 * user_organizations.userId may hold either the users-table $id or the Auth
 * accountId, so callers match a user row on both.
 */

import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { listAllRows } from "@/lib/rbac/paginate";

/** Every user id (either form) that belongs to the org. */
export async function getOrgMemberIdSet(orgId: string): Promise<Set<string>> {
	const ids = new Set<string>();
	if (!orgId) return ids;
	const { tablesDB } = await createAdminClient();
	const rows = await listAllRows<{ $id: string; userId?: string }>(tablesDB, {
		databaseId: appwriteConfig.databaseId || "default-db",
		tableId: "user_organizations",
		queries: [Query.equal("orgId", orgId)],
	});
	for (const row of rows) {
		if (row.userId) ids.add(String(row.userId));
	}
	return ids;
}

type UserRowLike = { $id?: string; accountId?: string; orgId?: string };

/** True when a users-table row belongs to the org. */
export function isUserRowInOrg(
	user: UserRowLike,
	orgId: string,
	memberIds: ReadonlySet<string>,
): boolean {
	if (user.orgId && user.orgId === orgId) return true;
	return Boolean(
		(user.$id && memberIds.has(user.$id)) ||
			(user.accountId && memberIds.has(user.accountId)),
	);
}
