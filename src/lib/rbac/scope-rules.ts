/**
 * Scoped access rules: storage and resolution against contract metadata.
 * Pure combination logic lives in scope-rule-logic.ts.
 */

import { ID, Query } from "node-appwrite";
import {
	CONTRACT_DEPARTMENTS,
	CONTRACT_JURISDICTIONS,
} from "../../../constants";
import type { PermissionKey } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { listOrgUnits } from "@/lib/org/org-units.service";
import { type AuditActor, GovernanceError } from "@/lib/rbac/governance-http";
import { getGroupForOrg, listGroupRoleRows } from "@/lib/rbac/groups";
import { listAllRows } from "@/lib/rbac/paginate";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { getUserRoles } from "@/lib/rbac/permissions";
import { getPermissionKeysByRole, getRole } from "@/lib/rbac/roles";
import { isRoleVisibleToOrg } from "@/lib/rbac/role-guards";
import {
	CONTRACT_VISIBILITY_KEYS,
	contractPassesRules,
	explainMemberContractScope,
	isEmptyScopeRule,
	type MemberContractScope,
	normalizeScopeRuleInput,
	type ResolvedScopeRule,
	type ScopeRule,
	type ScopeSubjectType,
	selectApplicableRules,
} from "@/lib/rbac/scope-rule-logic";
import { logAuditEvent } from "@/lib/services/audit-logger";
import { excludeSoftDeletedQuery } from "@/lib/soft-delete";

type ScopeRuleRow = ScopeRule & { $id: string; orgId: string };

const databaseId = () => appwriteConfig.databaseId || "default-db";
const tableId = () => appwriteConfig.rbacScopeRulesCollectionId;

function toRule(row: Partial<ScopeRuleRow>): ScopeRule {
	return {
		subjectType: row.subjectType === "group" ? "group" : "role",
		subjectId: String(row.subjectId || ""),
		departments: Array.isArray(row.departments) ? row.departments : [],
		jurisdictions: Array.isArray(row.jurisdictions) ? row.jurisdictions : [],
		excludedClassifications: Array.isArray(row.excludedClassifications)
			? row.excludedClassifications
			: [],
	};
}

export async function listScopeRulesForOrg(
	orgId: string,
): Promise<ScopeRule[]> {
	const { tablesDB } = await createAdminClient();
	const rows = await listAllRows<ScopeRuleRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [Query.equal("orgId", orgId)],
	});
	return rows.map(toRule);
}

async function findRuleRow(
	orgId: string,
	subjectType: ScopeSubjectType,
	subjectId: string,
): Promise<ScopeRuleRow | null> {
	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [
			Query.equal("orgId", orgId),
			Query.equal("subjectType", subjectType),
			Query.equal("subjectId", subjectId),
			Query.limit(1),
		],
	});
	return (result.rows[0] as unknown as ScopeRuleRow) ?? null;
}

export async function getScopeRuleForSubject(
	orgId: string,
	subjectType: ScopeSubjectType,
	subjectId: string,
): Promise<ScopeRule | null> {
	try {
		const row = await findRuleRow(orgId, subjectType, subjectId);
		return row ? toRule(row) : null;
	} catch (error) {
		console.warn("[scope-rules] Could not read rule:", error);
		return null;
	}
}

/**
 * Save (or clear, when every list is empty) the rule on a role or group.
 * The caller has already checked that the subject belongs to the org.
 */
export async function saveScopeRule(input: {
	orgId: string;
	subjectType: ScopeSubjectType;
	subjectId: string;
	subjectLabel: string;
	body: unknown;
	actor: AuditActor;
}): Promise<ScopeRule | null> {
	const parsed = normalizeScopeRuleInput(input.body);
	if (!parsed.ok) throw new GovernanceError(400, parsed.error);

	const existing = await findRuleRow(
		input.orgId,
		input.subjectType,
		input.subjectId,
	);
	const before = existing ? toRule(existing) : null;
	const { tablesDB } = await createAdminClient();
	let saved: ScopeRule | null = null;

	if (isEmptyScopeRule(parsed.value)) {
		if (!existing) return null;
		await tablesDB.deleteRow({
			databaseId: databaseId(),
			tableId: tableId(),
			rowId: existing.$id,
		});
	} else {
		const data = { ...parsed.value, updatedBy: input.actor.id };
		if (existing) {
			await tablesDB.updateRow({
				databaseId: databaseId(),
				tableId: tableId(),
				rowId: existing.$id,
				data,
			});
		} else {
			await tablesDB.createRow({
				databaseId: databaseId(),
				tableId: tableId(),
				rowId: ID.unique(),
				data: {
					...data,
					orgId: input.orgId,
					subjectType: input.subjectType,
					subjectId: input.subjectId,
				},
			});
		}
		saved = {
			subjectType: input.subjectType,
			subjectId: input.subjectId,
			...parsed.value,
		};
	}

	const fmt = (list?: string[]) => (list?.length ? list.join(", ") : "any");
	await logAuditEvent({
		event_id: "rbac_scope_rule_saved",
		event_title: saved
			? "Access scope rule saved"
			: "Access scope rule removed",
		action: saved ? (before ? "update" : "create") : "delete",
		source: "caalm",
		user_id: input.actor.id,
		user_name: input.actor.name,
		user_email: input.actor.email,
		orgId: input.orgId,
		status: "success",
		module: "governance",
		target_type: `rbac_scope_rule_${input.subjectType}`,
		target_id: input.subjectId,
		target_label: input.subjectLabel,
		summary: `${input.actor.name} ${saved ? "set" : "removed"} the contract access rule on ${input.subjectType} "${input.subjectLabel}"`,
		changes: [
			{
				field: "departments",
				before: fmt(before?.departments),
				after: fmt(saved?.departments),
			},
			{
				field: "jurisdictions",
				before: fmt(before?.jurisdictions),
				after: fmt(saved?.jurisdictions),
			},
			{
				field: "excludedClassifications",
				before: before?.excludedClassifications.join(", ") || "none",
				after: saved?.excludedClassifications.join(", ") || "none",
			},
		],
	});
	return saved;
}

/** Remove any rule for a deleted role or group (no audit; the delete is audited). */
export async function deleteScopeRuleForSubject(
	orgId: string,
	subjectType: ScopeSubjectType,
	subjectId: string,
): Promise<void> {
	const row = await findRuleRow(orgId, subjectType, subjectId).catch(
		() => null,
	);
	if (!row) return;
	const { tablesDB } = await createAdminClient();
	await tablesDB.deleteRow({
		databaseId: databaseId(),
		tableId: tableId(),
		rowId: row.$id,
	});
}

async function contractIdsByMetadata(
	orgId: string,
	field: "jurisdiction" | "confidentialityClassification",
	values: string[],
): Promise<string[]> {
	if (values.length === 0) return [];
	const { tablesDB } = await createAdminClient();
	const rows = await listAllRows<{ $id: string; contractId?: string }>(
		tablesDB,
		{
			databaseId: databaseId(),
			tableId: appwriteConfig.contractsEnterpriseMetadataCollectionId,
			queries: [
				Query.equal("orgId", orgId),
				Query.equal(field, values),
				Query.select(["$id", "contractId"]),
			],
		},
	);
	return [
		...new Set(
			rows.map((r) => r.contractId).filter((id): id is string => Boolean(id)),
		),
	];
}

/**
 * The rules that narrow this person's contract list, with metadata lookups
 * done, or null when nothing narrows it. Fails closed: if rules exist but
 * cannot be resolved, the error is thrown rather than showing everything.
 */
export async function resolveContractScopeRules(
	orgId: string,
	/** The person's active roles from getUserRoles (direct and via groups) */
	activeRoles: Array<{
		roleId: string;
		expiresAt?: string | null;
		direct?: boolean;
		viaGroupIds?: string[];
	}>,
): Promise<ResolvedScopeRule[] | null> {
	let rules: ScopeRule[];
	try {
		rules = await listScopeRulesForOrg(orgId);
	} catch (error) {
		// No rules table (older environments) means no rules to apply
		console.warn("[scope-rules] Rules unavailable:", error);
		return null;
	}
	if (rules.length === 0) return null;

	const grants = activeRoles.map((r) => ({
		roleId: r.roleId,
		expiresAt: r.expiresAt ?? null,
		direct: r.direct ?? true,
		viaGroupIds: r.viaGroupIds ?? [],
	}));
	if (grants.length === 0) return null;

	const keysByRole = await getPermissionKeysByRole(grants.map((g) => g.roleId));
	const contractRoleIds = new Set(
		grants
			.map((g) => g.roleId)
			.filter((roleId) =>
				CONTRACT_VISIBILITY_KEYS.some((key) =>
					permissionSatisfied(keysByRole[roleId] ?? [], key as PermissionKey),
				),
			),
	);
	const applicable = selectApplicableRules({ grants, contractRoleIds, rules });
	if (!applicable.restricted) return null;

	const resolved: ResolvedScopeRule[] = [];
	for (const rule of applicable.rules) {
		resolved.push({
			departments: rule.departments,
			allowedContractIds:
				rule.jurisdictions.length > 0
					? await contractIdsByMetadata(
							orgId,
							"jurisdiction",
							rule.jurisdictions,
						)
					: null,
			excludedContractIds: await contractIdsByMetadata(
				orgId,
				"confidentialityClassification",
				rule.excludedClassifications,
			),
		});
	}
	return resolved;
}

function uniqueSorted(values: Iterable<string>): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of values) {
		const value = raw.trim();
		const key = value.toLowerCase();
		if (!value || seen.has(key)) continue;
		seen.add(key);
		out.push(value);
	}
	return out.sort((a, b) => a.localeCompare(b));
}

function roleSeesContracts(keys: readonly string[]): boolean {
	return CONTRACT_VISIBILITY_KEYS.some((key) =>
		permissionSatisfied(keys, key as PermissionKey),
	);
}

/** Departments and jurisdictions the tag picker may add. */
export async function loadScopePickerOptions(orgId: string): Promise<{
	departments: string[];
	jurisdictions: string[];
}> {
	const departments: string[] = [...CONTRACT_DEPARTMENTS];
	const jurisdictions: string[] = [...CONTRACT_JURISDICTIONS];
	try {
		const units = await listOrgUnits(orgId);
		for (const unit of units) {
			if (unit.type === "department" && unit.name) departments.push(unit.name);
		}
	} catch (error) {
		console.warn("[scope-rules] Org units unavailable:", error);
	}
	try {
		const { tablesDB } = await createAdminClient();
		const contracts = await listAllRows<{
			$id: string;
			department?: string | null;
		}>(tablesDB, {
			databaseId: databaseId(),
			tableId: appwriteConfig.contractsCollectionId || "contracts",
			queries: [
				excludeSoftDeletedQuery(),
				Query.equal("orgId", orgId),
				Query.select(["$id", "department"]),
			],
		});
		for (const row of contracts) {
			if (row.department) departments.push(String(row.department));
		}
		const meta = await listAllRows<{
			$id: string;
			jurisdiction?: string | null;
		}>(tablesDB, {
			databaseId: databaseId(),
			tableId:
				appwriteConfig.contractsEnterpriseMetadataCollectionId ||
				"contracts-enterprise-metadata",
			queries: [
				Query.equal("orgId", orgId),
				Query.select(["$id", "jurisdiction"]),
			],
		});
		for (const row of meta) {
			if (row.jurisdiction) jurisdictions.push(String(row.jurisdiction));
		}
	} catch (error) {
		console.warn("[scope-rules] Contract lists unavailable:", error);
	}
	return {
		departments: uniqueSorted(departments),
		jurisdictions: uniqueSorted(jurisdictions),
	};
}

async function subjectSeesContracts(
	orgId: string,
	subjectType: ScopeSubjectType,
	subjectId: string,
): Promise<boolean> {
	const roleIds =
		subjectType === "role"
			? [subjectId]
			: (await listGroupRoleRows(subjectId, orgId)).map((row) => row.roleId);
	if (roleIds.length === 0) return false;
	const keysByRole = await getPermissionKeysByRole(roleIds);
	return roleIds.some((roleId) => roleSeesContracts(keysByRole[roleId] ?? []));
}

/**
 * Indicative count of org contracts this subject would see under a candidate
 * rule. Does not write. The save path stays the source of truth.
 */
export async function previewScopeRule(input: {
	orgId: string;
	subjectType: ScopeSubjectType;
	subjectId: string;
	body: unknown;
}): Promise<{ visible: number; total: number; seesContracts: boolean }> {
	const parsed = normalizeScopeRuleInput(input.body);
	if (!parsed.ok) throw new GovernanceError(400, parsed.error);

	if (input.subjectType === "role") {
		const role = await getRole(input.subjectId);
		if (!role || !isRoleVisibleToOrg(role, input.orgId)) {
			throw new GovernanceError(404, "Role not found");
		}
	}

	const seesContracts = await subjectSeesContracts(
		input.orgId,
		input.subjectType,
		input.subjectId,
	);
	const { tablesDB } = await createAdminClient();
	const contracts = await listAllRows<{
		$id: string;
		department?: string | null;
	}>(tablesDB, {
		databaseId: databaseId(),
		tableId: appwriteConfig.contractsCollectionId || "contracts",
		queries: [
			excludeSoftDeletedQuery(),
			Query.equal("orgId", input.orgId),
			Query.select(["$id", "department"]),
		],
	});
	const total = contracts.length;
	if (!seesContracts) {
		return { visible: 0, total, seesContracts: false };
	}
	if (isEmptyScopeRule(parsed.value)) {
		return { visible: total, total, seesContracts: true };
	}
	const resolved: ResolvedScopeRule = {
		departments: parsed.value.departments,
		allowedContractIds:
			parsed.value.jurisdictions.length > 0
				? await contractIdsByMetadata(
						input.orgId,
						"jurisdiction",
						parsed.value.jurisdictions,
					)
				: null,
		excludedContractIds: await contractIdsByMetadata(
			input.orgId,
			"confidentialityClassification",
			parsed.value.excludedClassifications,
		),
	};
	const visible = contracts.filter((row) =>
		contractPassesRules(
			{ $id: row.$id, department: row.department },
			[resolved],
		),
	).length;
	return { visible, total, seesContracts: true };
}

/**
 * Effective contract scope for each group member. Used by the Members table
 * so a row shows what that person can see, not a copy of the group rule.
 */
export async function loadMemberContractScopes(
	orgId: string,
	userIds: readonly string[],
	thisGroupId?: string,
): Promise<Record<string, MemberContractScope>> {
	const ids = [...new Set(userIds.filter(Boolean))];
	const empty: MemberContractScope = {
		seesContracts: false,
		restricted: false,
		departments: [],
		jurisdictions: [],
		excludedClassifications: [],
		note: "This person's roles cannot see contracts",
	};
	const result: Record<string, MemberContractScope> = {};
	for (const id of ids) result[id] = empty;
	if (ids.length === 0) return result;

	let rules: ScopeRule[] = [];
	try {
		rules = await listScopeRulesForOrg(orgId);
	} catch (error) {
		console.warn("[scope-rules] Rules unavailable:", error);
	}

	const grantsByUser = await Promise.all(
		ids.map(async (userId) => ({
			userId,
			grants: await getUserRoles(userId, orgId),
		})),
	);
	const roleIds = [
		...new Set(grantsByUser.flatMap((row) => row.grants.map((g) => g.roleId))),
	];
	const keysByRole = await getPermissionKeysByRole(roleIds);
	const contractRoleIds = new Set(
		roleIds.filter((roleId) =>
			CONTRACT_VISIBILITY_KEYS.some((key) =>
				permissionSatisfied(keysByRole[roleId] ?? [], key as PermissionKey),
			),
		),
	);

	const roleNameById = new Map<string, string>();
	await Promise.all(
		roleIds.map(async (roleId) => {
			const role = await getRole(roleId);
			roleNameById.set(roleId, role?.name || "role");
		}),
	);
	const groupIds = [
		...new Set(
			grantsByUser.flatMap((row) =>
				row.grants.flatMap((grant) => grant.viaGroupIds ?? []),
			),
		),
	];
	const groupNameById = new Map<string, string>();
	await Promise.all(
		groupIds.map(async (groupId) => {
			const group = await getGroupForOrg(groupId, orgId);
			groupNameById.set(groupId, group?.name || "group");
		}),
	);

	for (const row of grantsByUser) {
		result[row.userId] = explainMemberContractScope({
			grants: row.grants.map((grant) => ({
				roleId: grant.roleId,
				expiresAt: grant.expiresAt ?? null,
				direct: grant.direct ?? true,
				viaGroupIds: grant.viaGroupIds ?? [],
			})),
			contractRoleIds,
			rules,
			roleName: (roleId) => roleNameById.get(roleId) || "role",
			groupName: (groupId) => groupNameById.get(groupId) || "group",
			thisGroupId,
		});
	}
	return result;
}
