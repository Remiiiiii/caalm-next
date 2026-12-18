/**
 * Pure helpers that combine direct role assignments with roles granted
 * through user groups. No database access, so they are unit-tested directly.
 */

import { isAssignmentActive, laterExpiry } from "@/lib/rbac/access-expiry";

export type DirectRoleGrant = {
	userId: string;
	roleId: string;
	expiresAt?: string | null;
};

export type GroupMembershipGrant = {
	userId: string;
	groupId: string;
	expiresAt?: string | null;
};

export type GroupRoleGrant = { groupId: string; roleId: string };

export type EffectiveRoleGrant = {
	roleId: string;
	/** null means at least one source is permanent */
	expiresAt: string | null;
	direct: boolean;
	viaGroupIds: string[];
};

/**
 * One entry per role the user holds right now, from direct assignments and
 * active group memberships. Expired sources are dropped.
 */
export function mergeRoleGrants(input: {
	direct: readonly DirectRoleGrant[];
	memberships: readonly GroupMembershipGrant[];
	groupRoles: readonly GroupRoleGrant[];
	now?: Date;
}): EffectiveRoleGrant[] {
	const now = input.now ?? new Date();
	const byRole = new Map<string, EffectiveRoleGrant>();

	const add = (
		roleId: string,
		expiresAt: string | null,
		source: { direct: true } | { groupId: string },
	) => {
		const existing = byRole.get(roleId);
		if (!existing) {
			byRole.set(roleId, {
				roleId,
				expiresAt,
				direct: "direct" in source,
				viaGroupIds: "groupId" in source ? [source.groupId] : [],
			});
			return;
		}
		existing.expiresAt = laterExpiry(existing.expiresAt, expiresAt);
		if ("direct" in source) existing.direct = true;
		if ("groupId" in source && !existing.viaGroupIds.includes(source.groupId)) {
			existing.viaGroupIds.push(source.groupId);
		}
	};

	for (const grant of input.direct) {
		if (!grant.roleId || !isAssignmentActive(grant.expiresAt, now)) continue;
		add(grant.roleId, grant.expiresAt ?? null, { direct: true });
	}

	const rolesByGroup = new Map<string, string[]>();
	for (const gr of input.groupRoles) {
		const list = rolesByGroup.get(gr.groupId) ?? [];
		if (!list.includes(gr.roleId)) list.push(gr.roleId);
		rolesByGroup.set(gr.groupId, list);
	}

	for (const membership of input.memberships) {
		if (!isAssignmentActive(membership.expiresAt, now)) continue;
		for (const roleId of rolesByGroup.get(membership.groupId) ?? []) {
			add(roleId, membership.expiresAt ?? null, {
				groupId: membership.groupId,
			});
		}
	}

	return [...byRole.values()];
}

/**
 * Flatten group memberships into (userId, roleId) pairs, so last-admin and
 * access-review logic can treat group roles like direct ones.
 */
export function expandGroupAssignments(input: {
	memberships: readonly GroupMembershipGrant[];
	groupRoles: readonly GroupRoleGrant[];
	now?: Date;
}): Array<{ userId: string; roleId: string; groupId: string }> {
	const now = input.now ?? new Date();
	const rolesByGroup = new Map<string, string[]>();
	for (const gr of input.groupRoles) {
		const list = rolesByGroup.get(gr.groupId) ?? [];
		if (!list.includes(gr.roleId)) list.push(gr.roleId);
		rolesByGroup.set(gr.groupId, list);
	}
	const seen = new Set<string>();
	const result: Array<{ userId: string; roleId: string; groupId: string }> =
		[];
	for (const m of input.memberships) {
		if (!isAssignmentActive(m.expiresAt, now)) continue;
		for (const roleId of rolesByGroup.get(m.groupId) ?? []) {
			const key = `${m.userId}\u0000${roleId}\u0000${m.groupId}`;
			if (seen.has(key)) continue;
			seen.add(key);
			result.push({ userId: m.userId, roleId, groupId: m.groupId });
		}
	}
	return result;
}

/** Raw access rows for one org: direct assignments, memberships, group roles. */
export type AccessSnapshot = {
	direct: DirectRoleGrant[];
	memberships: GroupMembershipGrant[];
	groupRoles: GroupRoleGrant[];
};

/**
 * Unique (userId, roleId) pairs that grant access now. Feed a modified
 * snapshot to see what a change would leave behind (last-admin checks).
 */
export function effectiveAssignmentsFromSnapshot(
	snapshot: AccessSnapshot,
	now: Date = new Date(),
): Array<{ userId: string; roleId: string }> {
	const seen = new Set<string>();
	const result: Array<{ userId: string; roleId: string }> = [];
	const push = (userId: string, roleId: string) => {
		const key = `${userId}\u0000${roleId}`;
		if (!userId || !roleId || seen.has(key)) return;
		seen.add(key);
		result.push({ userId, roleId });
	};
	for (const row of snapshot.direct) {
		if (isAssignmentActive(row.expiresAt, now)) push(row.userId, row.roleId);
	}
	for (const g of expandGroupAssignments({
		memberships: snapshot.memberships,
		groupRoles: snapshot.groupRoles,
		now,
	})) {
		push(g.userId, g.roleId);
	}
	return result;
}
