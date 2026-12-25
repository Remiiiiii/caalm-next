/**
 * Pure helpers for the role admin screens (clone, impact preview, compare,
 * effective permissions). Client and server safe: no Appwrite access.
 */

import {
	PERMISSION_DEFINITIONS,
	type PermissionKey,
	SENSITIVE_PERMISSIONS,
} from "@/constants/permissions";
import { PERMISSION_IMPLICATIONS } from "@/lib/rbac/permission-implications";
import { findSodConflicts } from "@/lib/rbac/sod-rules";

/** Name for a cloned role, e.g. "Org Admin (copy)". */
export function cloneRoleName(name: string): string {
	return `${name.trim()} (copy)`;
}

const LABELS = new Map<string, string>(
	PERMISSION_DEFINITIONS.map((d) => [d.key, d.name]),
);

/** Human label for a permission key, falling back to the key itself. */
export function permissionLabel(key: string): string {
	return LABELS.get(key) ?? key;
}

export function isSensitivePermission(key: string): boolean {
	return SENSITIVE_PERMISSIONS.includes(key);
}

export type PermissionEditImpact = {
	added: string[];
	removed: string[];
	sensitiveAdded: string[];
	sensitiveRemoved: string[];
	/** Separation-of-duties pairs present in the new set that were not there before. */
	newSodConflicts: Array<[string, string]>;
};

/** What saving `after` over `before` changes, for the confirm-before-save preview. */
export function summarizePermissionEdit(
	before: Iterable<string>,
	after: Iterable<string>,
): PermissionEditImpact {
	const beforeSet = new Set(before);
	const afterSet = new Set(after);
	const added = [...afterSet].filter((k) => !beforeSet.has(k)).sort();
	const removed = [...beforeSet].filter((k) => !afterSet.has(k)).sort();
	const pairKey = ([a, b]: [string, string]) => `${a}|${b}`;
	const existingPairs = new Set(
		findSodConflicts([...beforeSet] as PermissionKey[]).map(pairKey),
	);
	const newSodConflicts = findSodConflicts([
		...afterSet,
	] as PermissionKey[]).filter((pair) => !existingPairs.has(pairKey(pair)));
	return {
		added,
		removed,
		sensitiveAdded: added.filter(isSensitivePermission),
		sensitiveRemoved: removed.filter(isSensitivePermission),
		newSodConflicts,
	};
}

export type RoleForCompare = {
	id: string;
	name: string;
	permissionKeys: readonly string[];
};

export type RoleCompareCatalogItem = {
	key: string;
	name?: string;
	category?: string;
};

export type RoleCompareRow = {
	key: string;
	label: string;
	category: string;
	/** Role id to whether that role grants the key. */
	granted: Record<string, boolean>;
	/** True when the selected roles disagree on this key. */
	differs: boolean;
	/** True when none of the selected roles grant this key. */
	grantedByNone: boolean;
};

const CATEGORIES = new Map<string, string>(
	PERMISSION_DEFINITIONS.map((d) => [d.key, d.category]),
);

/** Category for a permission key, falling back to "other". */
export function permissionCategory(key: string): string {
	return CATEGORIES.get(key) ?? "other";
}

/**
 * One row per catalog permission, so a key none of the selected roles grant
 * still shows up. Sorted by label. `differs` is unchanged: true when the
 * selected roles disagree.
 */
export function buildRoleComparison(
	roles: readonly RoleForCompare[],
	catalog: readonly RoleCompareCatalogItem[] = PERMISSION_DEFINITIONS,
): RoleCompareRow[] {
	const sets = roles.map((r) => ({
		id: r.id,
		keys: new Set(r.permissionKeys),
	}));
	const rows: RoleCompareRow[] = catalog.map((item) => {
		const granted: Record<string, boolean> = {};
		for (const s of sets) granted[s.id] = s.keys.has(item.key);
		const values = Object.values(granted);
		return {
			key: item.key,
			label: item.name?.trim() || permissionLabel(item.key),
			category: item.category?.trim() || permissionCategory(item.key),
			granted,
			differs: values.some((v) => v !== values[0]),
			grantedByNone: values.length > 0 && values.every((v) => !v),
		};
	});
	rows.sort((a, b) => a.label.localeCompare(b.label));
	return rows;
}

/** Shared CSV/PDF table: one header plus Granted / Not granted per role. */
export function buildRoleCompareExportTable(
	roles: readonly RoleForCompare[],
	rows: readonly RoleCompareRow[],
): { header: string[]; body: string[][] } {
	return {
		header: ["Permission", "Key", "Category", ...roles.map((r) => r.name)],
		body: rows.map((row) => [
			row.label,
			row.key,
			row.category,
			...roles.map((role) =>
				row.granted[role.id] ? "Granted" : "Not granted",
			),
		]),
	};
}

export type PermissionSource =
	| { type: "role"; roleId: string; roleName: string }
	| { type: "implied"; viaKey: string };

export type EffectivePermissionEntry = {
	key: string;
	label: string;
	category: string;
	sensitive: boolean;
	sources: PermissionSource[];
};

/**
 * Every catalog permission for a user, with what grants it: a role that lists
 * it directly, or a broader permission that implies it. An empty `sources`
 * array means the permission is not granted, so absence is visible.
 */
export function explainEffectivePermissions(
	roles: ReadonlyArray<{
		roleId: string;
		roleName: string;
		permissionKeys: readonly string[];
	}>,
	catalog: readonly RoleCompareCatalogItem[] = PERMISSION_DEFINITIONS,
): EffectivePermissionEntry[] {
	const sources = new Map<string, PermissionSource[]>();
	const add = (key: string, source: PermissionSource) => {
		const list = sources.get(key) ?? [];
		list.push(source);
		sources.set(key, list);
	};
	for (const role of roles) {
		for (const key of new Set(role.permissionKeys)) {
			add(key, { type: "role", roleId: role.roleId, roleName: role.roleName });
		}
	}
	const direct = new Set(sources.keys());
	for (const [narrow, broads] of Object.entries(PERMISSION_IMPLICATIONS)) {
		for (const broad of broads ?? []) {
			if (direct.has(broad)) add(narrow, { type: "implied", viaKey: broad });
		}
	}
	return catalog
		.map((item) => ({
			key: item.key,
			label: item.name?.trim() || permissionLabel(item.key),
			category: item.category?.trim() || permissionCategory(item.key),
			sensitive: isSensitivePermission(item.key),
			sources: sources.get(item.key) ?? [],
		}))
		.sort((a, b) => a.label.localeCompare(b.label));
}
