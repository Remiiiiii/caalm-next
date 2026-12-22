/**
 * View model helpers for the Settings RBAC dashboard (`/settings/roles`).
 * Client-safe: no server imports. Saving goes through the existing
 * `PUT /api/admin/roles/[roleId]` route so the same permission, step-up and
 * separation-of-duties checks apply as everywhere else.
 */

export interface RbacDashboardMember {
	userId: string;
	name: string;
	avatarUrl?: string;
}

export interface RbacDashboardRole {
	$id: string;
	name: string;
	description?: string;
	isSystemRole: boolean;
	orgId?: string | null;
	memberCount: number;
	permissionKeys: string[];
	members: RbacDashboardMember[];
}

export interface RbacDashboardPermission {
	$id: string;
	key: string;
	name: string;
	category: string;
	description?: string;
}

export const RBAC_DASHBOARD_ROLES_URL = "/api/admin/roles?include=details";

/** Normalizes one row from `GET /api/admin/roles?include=details`. */
export function toDashboardRole(raw: unknown): RbacDashboardRole | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Record<string, unknown>;
	const id = typeof r.$id === "string" ? r.$id : "";
	const name = typeof r.name === "string" ? r.name.trim() : "";
	if (!id || !name) return null;

	const members = Array.isArray(r.members)
		? r.members.flatMap((m): RbacDashboardMember[] => {
				if (!m || typeof m !== "object") return [];
				const row = m as Record<string, unknown>;
				if (typeof row.userId !== "string" || !row.userId) return [];
				return [
					{
						userId: row.userId,
						name:
							typeof row.name === "string" && row.name.trim()
								? row.name.trim()
								: "Unknown user",
						...(typeof row.avatarUrl === "string" && row.avatarUrl
							? { avatarUrl: row.avatarUrl }
							: {}),
					},
				];
			})
		: [];

	const permissionKeys = Array.isArray(r.permissionKeys)
		? [
				...new Set(
					r.permissionKeys.filter(
						(k): k is string => typeof k === "string" && k.length > 0,
					),
				),
			]
		: [];

	return {
		$id: id,
		name,
		description: typeof r.description === "string" ? r.description : "",
		isSystemRole: Boolean(r.isSystemRole),
		orgId: typeof r.orgId === "string" ? r.orgId : null,
		memberCount:
			typeof r.memberCount === "number" ? r.memberCount : members.length,
		permissionKeys,
		members,
	};
}

/** Default roles first, then custom roles, each alphabetical. */
export function sortDashboardRoles(
	roles: RbacDashboardRole[],
): RbacDashboardRole[] {
	return [...roles].sort((a, b) => {
		if (a.isSystemRole !== b.isSystemRole) return a.isSystemRole ? -1 : 1;
		return a.name.localeCompare(b.name);
	});
}

export function filterDashboardRoles(
	roles: RbacDashboardRole[],
	query: string,
): RbacDashboardRole[] {
	const q = query.trim().toLowerCase();
	if (!q) return roles;
	return roles.filter(
		(role) =>
			role.name.toLowerCase().includes(q) ||
			(role.description ?? "").toLowerCase().includes(q) ||
			role.members.some((m) => m.name.toLowerCase().includes(q)),
	);
}

export interface PermissionChange {
	added: string[];
	removed: string[];
}

export function diffPermissionKeys(
	before: Iterable<string>,
	after: Iterable<string>,
): PermissionChange {
	const a = new Set(before);
	const b = new Set(after);
	return {
		added: [...b].filter((k) => !a.has(k)).sort(),
		removed: [...a].filter((k) => !b.has(k)).sort(),
	};
}

export function hasPermissionChange(change: PermissionChange): boolean {
	return change.added.length > 0 || change.removed.length > 0;
}

/** Plain-English summary such as "2 added, 1 removed". */
export function describePermissionChange(change: PermissionChange): string {
	const parts: string[] = [];
	if (change.added.length) parts.push(`${change.added.length} added`);
	if (change.removed.length) parts.push(`${change.removed.length} removed`);
	return parts.length ? parts.join(", ") : "No changes";
}

/**
 * Request for saving a role's permissions from the dashboard. Uses the same
 * route and body shape as the role editor at /dashboard/admin/roles/[roleId].
 */
export function buildRoleSaveRequest(params: {
	role: Pick<RbacDashboardRole, "$id" | "name" | "description">;
	permissionKeys: Iterable<string>;
	orgId?: string | null;
}): { url: string; init: RequestInit } {
	const orgId = params.orgId?.trim();
	return {
		url: `/api/admin/roles/${encodeURIComponent(params.role.$id)}`,
		init: {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
				...(orgId ? { "x-org-id": orgId } : {}),
			},
			body: JSON.stringify({
				name: params.role.name,
				description: params.role.description ?? "",
				permissionKeys: [...new Set(params.permissionKeys)].sort(),
			}),
		},
	};
}
