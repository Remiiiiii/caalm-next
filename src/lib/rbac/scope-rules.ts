/**
 * Scoped access rules: storage and resolution against contract metadata.
 * Pure combination logic lives in scope-rule-logic.ts.
 */

import { ID, Query } from "node-appwrite";
import type { PermissionKey } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { type AuditActor, GovernanceError } from "@/lib/rbac/governance-http";
import { listAllRows } from "@/lib/rbac/paginate";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { getPermissionKeysByRole } from "@/lib/rbac/roles";
import {
	CONTRACT_VISIBILITY_KEYS,
	isEmptyScopeRule,
	normalizeScopeRuleInput,
	type ResolvedScopeRule,
	type ScopeRule,
	type ScopeSubjectType,
	selectApplicableRules,
} from "@/lib/rbac/scope-rule-logic";
import { logAuditEvent } from "@/lib/services/audit-logger";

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
