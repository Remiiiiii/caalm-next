/**
 * SCIM directory sync: pure planning. Maps identity provider groups to CAALM
 * groups and roles, finds people to deactivate, and refuses to hand out
 * admin-level roles automatically.
 */

import { PERMISSIONS } from "@/constants/permissions";
import { ADMIN_PERMISSION_KEYS } from "@/lib/rbac/role-guards";
import type { ScimGroup, ScimUser } from "@/lib/sso/ssoready-client";

export type ScimGroupMapping = {
	/** SCIM group id or display name, as the identity provider sends it */
	scimGroup: string;
	roleIds: string[];
};

/** Never granted by directory sync, whatever the mapping says. */
export const SCIM_BLOCKED_ROLE_IDS: readonly string[] = ["role_super_admin"];

/** Permission keys that make a role too powerful to assign automatically. */
export const SCIM_BLOCKED_PERMISSION_KEYS: readonly string[] = [
	...ADMIN_PERMISSION_KEYS,
	PERMISSIONS.SSO.MANAGE,
];

export function isRoleBlockedForScim(
	roleId: string,
	permissionKeys: readonly string[],
): boolean {
	if (SCIM_BLOCKED_ROLE_IDS.includes(roleId)) return true;
	return permissionKeys.some(
		(key) =>
			SCIM_BLOCKED_PERMISSION_KEYS.includes(key) || key.startsWith("platform."),
	);
}

export function parseGroupRoleMap(
	raw: string | null | undefined,
): ScimGroupMapping[] {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		const result = normalizeGroupRoleMapInput(parsed);
		return result.ok ? result.value : [];
	} catch {
		return [];
	}
}

export function normalizeGroupRoleMapInput(
	raw: unknown,
): { ok: true; value: ScimGroupMapping[] } | { ok: false; error: string } {
	if (raw === null || raw === undefined) return { ok: true, value: [] };
	if (!Array.isArray(raw)) {
		return { ok: false, error: "Group mapping must be a list." };
	}
	if (raw.length > 100) {
		return { ok: false, error: "Map at most 100 directory groups." };
	}
	const seen = new Set<string>();
	const value: ScimGroupMapping[] = [];
	for (const entry of raw as Array<Record<string, unknown>>) {
		const scimGroup =
			typeof entry?.scimGroup === "string" ? entry.scimGroup.trim() : "";
		if (!scimGroup) {
			return {
				ok: false,
				error: "Every mapping needs a directory group name.",
			};
		}
		const key = scimGroup.toLowerCase();
		if (seen.has(key)) {
			return { ok: false, error: `"${scimGroup}" is mapped more than once.` };
		}
		seen.add(key);
		const roleIds = Array.isArray(entry.roleIds)
			? [
					...new Set(
						entry.roleIds.filter(
							(id): id is string => typeof id === "string" && id.length > 0,
						),
					),
				]
			: [];
		value.push({ scimGroup: scimGroup.slice(0, 255), roleIds });
	}
	return { ok: true, value };
}

export type OrgMember = {
	userId: string;
	email: string;
	status?: string | null;
};

export type PlannedScimGroup = {
	scimGroupId: string;
	name: string;
	roleIds: string[];
	blockedRoleIds: string[];
	memberUserIds: string[];
};

export type ScimSyncPlan = {
	groups: PlannedScimGroup[];
	/** Org members the directory marked as removed */
	deactivateUserIds: string[];
	/** Kept active so the org still has someone who can manage access */
	keptLastAdminUserIds: string[];
	/** Active directory users with no CAALM account in this org yet */
	notInvitedEmails: string[];
	/** Mappings that matched no directory group */
	unmatchedMappings: string[];
};

const normEmail = (email?: string | null) => (email ?? "").trim().toLowerCase();

export function planScimSync(input: {
	scimUsers: readonly ScimUser[];
	scimGroups: readonly ScimGroup[];
	/** SCIM user ids in each SCIM group */
	membersByScimGroup: Record<string, readonly string[]>;
	mappings: readonly ScimGroupMapping[];
	/** Roles the sync must never grant */
	blockedRoleIds: ReadonlySet<string>;
	orgMembers: readonly OrgMember[];
	/** Users who hold an admin key today */
	adminUserIds: ReadonlySet<string>;
}): ScimSyncPlan {
	const memberByEmail = new Map(
		input.orgMembers.map((m) => [normEmail(m.email), m]),
	);
	const scimUserById = new Map(
		input.scimUsers.filter((u) => u.id).map((u) => [String(u.id), u]),
	);

	// Deprovisioned in the directory → deactivate in CAALM
	const activeEmails = new Set(
		input.scimUsers.filter((u) => !u.deleted).map((u) => normEmail(u.email)),
	);
	const toDeactivate: string[] = [];
	for (const u of input.scimUsers) {
		if (!u.deleted) continue;
		const email = normEmail(u.email);
		if (!email || activeEmails.has(email)) continue;
		const member = memberByEmail.get(email);
		if (
			!member ||
			member.status === "inactive" ||
			member.status === "suspended"
		)
			continue;
		if (!toDeactivate.includes(member.userId)) toDeactivate.push(member.userId);
	}
	// Never deactivate every remaining admin
	const remainingAdmins = [...input.adminUserIds].filter(
		(id) => !toDeactivate.includes(id),
	);
	const keptLastAdminUserIds: string[] = [];
	if (input.adminUserIds.size > 0 && remainingAdmins.length === 0) {
		for (const id of toDeactivate) {
			if (input.adminUserIds.has(id)) keptLastAdminUserIds.push(id);
		}
	}
	const deactivateUserIds = toDeactivate.filter(
		(id) => !keptLastAdminUserIds.includes(id),
	);

	const notInvitedEmails = [...activeEmails]
		.filter((email) => email && !memberByEmail.has(email))
		.sort();

	const groups: PlannedScimGroup[] = [];
	const unmatchedMappings: string[] = [];
	for (const mapping of input.mappings) {
		const wanted = mapping.scimGroup.toLowerCase();
		const scimGroup = input.scimGroups.find(
			(g) =>
				!g.deleted &&
				(String(g.id ?? "").toLowerCase() === wanted ||
					String(g.displayName ?? "").toLowerCase() === wanted),
		);
		if (!scimGroup?.id) {
			unmatchedMappings.push(mapping.scimGroup);
			continue;
		}
		const memberUserIds: string[] = [];
		for (const scimUserId of input.membersByScimGroup[scimGroup.id] ?? []) {
			const scimUser = scimUserById.get(scimUserId);
			if (!scimUser || scimUser.deleted) continue;
			const member = memberByEmail.get(normEmail(scimUser.email));
			if (!member || deactivateUserIds.includes(member.userId)) continue;
			if (!memberUserIds.includes(member.userId)) {
				memberUserIds.push(member.userId);
			}
		}
		groups.push({
			scimGroupId: scimGroup.id,
			name: scimGroup.displayName || mapping.scimGroup,
			roleIds: mapping.roleIds.filter((id) => !input.blockedRoleIds.has(id)),
			blockedRoleIds: mapping.roleIds.filter((id) =>
				input.blockedRoleIds.has(id),
			),
			memberUserIds,
		});
	}

	return {
		groups,
		deactivateUserIds,
		keptLastAdminUserIds,
		notInvitedEmails,
		unmatchedMappings,
	};
}
