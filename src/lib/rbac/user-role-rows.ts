/**
 * Plan the smallest set of user_roles writes to reach a target role list.
 * Roles the user keeps keep their row (and end date) unless this request
 * sets a new end date for them. Expired and duplicate rows are removed.
 */

import { isAssignmentActive } from "@/lib/rbac/access-expiry";

export type ExistingUserRoleRow = {
	$id: string;
	roleId: string;
	expiresAt?: string | null;
};

export type UserRoleRowPlan = {
	deleteRowIds: string[];
	updates: Array<{ rowId: string; expiresAt: string | null }>;
	creates: Array<{ roleId: string; expiresAt: string | null }>;
};

export function planUserRoleRowChanges(input: {
	existing: readonly ExistingUserRoleRow[];
	nextRoleIds: readonly string[];
	/** Roles named in this request; only these take the new end date */
	touchedRoleIds: readonly string[];
	/** undefined keeps end dates; null makes access permanent */
	expiresAt?: string | null;
	now?: Date;
}): UserRoleRowPlan {
	const now = input.now ?? new Date();
	const next = new Set(input.nextRoleIds.filter(Boolean));
	const touched = new Set(input.touchedRoleIds);
	const plan: UserRoleRowPlan = { deleteRowIds: [], updates: [], creates: [] };
	const kept = new Set<string>();

	for (const row of input.existing) {
		const active = isAssignmentActive(row.expiresAt, now);
		if (!next.has(row.roleId) || !active || kept.has(row.roleId)) {
			plan.deleteRowIds.push(row.$id);
			continue;
		}
		kept.add(row.roleId);
		if (
			input.expiresAt !== undefined &&
			touched.has(row.roleId) &&
			(row.expiresAt ?? null) !== input.expiresAt
		) {
			plan.updates.push({ rowId: row.$id, expiresAt: input.expiresAt });
		}
	}

	for (const roleId of next) {
		if (kept.has(roleId)) continue;
		plan.creates.push({
			roleId,
			expiresAt: touched.has(roleId) ? (input.expiresAt ?? null) : null,
		});
	}

	return plan;
}
