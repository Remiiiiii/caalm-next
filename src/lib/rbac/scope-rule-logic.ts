/**
 * Scoped access rules (attribute based): pure logic.
 *
 * A rule sits on a role or a group and narrows which contracts that grant
 * shows: only listed departments, only listed jurisdictions (regions), and
 * never the listed confidentiality levels. Empty lists add no limit.
 *
 * How rules combine: a person is narrowed only when every way they get
 * contract access carries a rule. One unruled grant means no narrowing.
 * Across several ruled grants, the person sees the union of what each allows.
 */

import { PERMISSIONS } from "@/constants/permissions";
import type { EffectiveRoleGrant } from "@/lib/rbac/group-grants";

export const CONTRACT_CLASSIFICATIONS = [
	"public",
	"internal",
	"confidential",
	"restricted",
] as const;
export type ContractClassification = (typeof CONTRACT_CLASSIFICATIONS)[number];

/** Permissions that let someone see contracts at all. */
export const CONTRACT_VISIBILITY_KEYS: readonly string[] = [
	PERMISSIONS.CONTRACTS.VIEW,
	PERMISSIONS.CONTRACTS.VIEW_OWN,
	PERMISSIONS.CONTRACTS.VIEW_DEPARTMENT,
	PERMISSIONS.CONTRACTS.VIEW_ALL,
	PERMISSIONS.CONTRACTS.REVIEW,
	PERMISSIONS.CONTRACTS.APPROVE,
	PERMISSIONS.APPROVALS.OVERRIDE,
];

export type ScopeSubjectType = "role" | "group";

export type ScopeRule = {
	subjectType: ScopeSubjectType;
	subjectId: string;
	departments: string[];
	jurisdictions: string[];
	excludedClassifications: ContractClassification[];
};

const MAX_LIST = 50;

function cleanList(raw: unknown, max = MAX_LIST): string[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const out: string[] = [];
	for (const item of raw) {
		if (typeof item !== "string") continue;
		const value = item.trim().slice(0, 128);
		const key = value.toLowerCase();
		if (!value || seen.has(key)) continue;
		seen.add(key);
		out.push(value);
		if (out.length >= max) break;
	}
	return out;
}

export type ScopeRuleInput =
	| {
			ok: true;
			value: Omit<ScopeRule, "subjectType" | "subjectId">;
	  }
	| { ok: false; error: string };

/** Validate a rule from a request body. */
export function normalizeScopeRuleInput(raw: unknown): ScopeRuleInput {
	const body = (raw ?? {}) as Record<string, unknown>;
	const departments = cleanList(body.departments);
	const jurisdictions = cleanList(body.jurisdictions);
	const excluded = cleanList(body.excludedClassifications, 4).map((c) =>
		c.toLowerCase(),
	);
	const unknown = excluded.filter(
		(c) => !(CONTRACT_CLASSIFICATIONS as readonly string[]).includes(c),
	);
	if (unknown.length > 0) {
		return {
			ok: false,
			error: `Unknown confidentiality level: ${unknown.join(", ")}.`,
		};
	}
	if (excluded.length === CONTRACT_CLASSIFICATIONS.length) {
		return {
			ok: false,
			error:
				"Hiding every confidentiality level hides all classified contracts. Remove the rule instead.",
		};
	}
	return {
		ok: true,
		value: {
			departments,
			jurisdictions,
			excludedClassifications: excluded as ContractClassification[],
		},
	};
}

/** True when the rule limits nothing. */
export function isEmptyScopeRule(
	rule: Pick<
		ScopeRule,
		"departments" | "jurisdictions" | "excludedClassifications"
	>,
): boolean {
	return (
		rule.departments.length === 0 &&
		rule.jurisdictions.length === 0 &&
		rule.excludedClassifications.length === 0
	);
}

export type ApplicableScope =
	| { restricted: false }
	| { restricted: true; rules: ScopeRule[] };

/**
 * Which rules limit this person. `contractRoleIds` are the roles (among the
 * grants) that carry a contract visibility permission.
 */
export function selectApplicableRules(input: {
	grants: readonly EffectiveRoleGrant[];
	contractRoleIds: ReadonlySet<string>;
	rules: readonly ScopeRule[];
}): ApplicableScope {
	const byRole = new Map<string, ScopeRule>();
	const byGroup = new Map<string, ScopeRule>();
	for (const rule of input.rules) {
		if (isEmptyScopeRule(rule)) continue;
		(rule.subjectType === "role" ? byRole : byGroup).set(rule.subjectId, rule);
	}

	const chosen = new Map<string, ScopeRule>();
	let anyContractGrant = false;
	for (const grant of input.grants) {
		if (!input.contractRoleIds.has(grant.roleId)) continue;
		anyContractGrant = true;
		if (grant.direct) {
			const rule = byRole.get(grant.roleId);
			if (!rule) return { restricted: false };
			chosen.set(`role:${rule.subjectId}`, rule);
		}
		for (const groupId of grant.viaGroupIds) {
			// A group rule wins; otherwise the role's own rule applies
			const rule = byGroup.get(groupId) ?? byRole.get(grant.roleId);
			if (!rule) return { restricted: false };
			chosen.set(`${rule.subjectType}:${rule.subjectId}`, rule);
		}
	}
	if (!anyContractGrant || chosen.size === 0) return { restricted: false };
	return { restricted: true, rules: [...chosen.values()] };
}

/**
 * A rule with its metadata lookups done: jurisdictions become the contract
 * ids allowed (null = no jurisdiction limit), excluded levels become ids.
 */
export type ResolvedScopeRule = {
	departments: string[];
	allowedContractIds: string[] | null;
	excludedContractIds: string[];
};

export type ContractScopeFields = {
	$id: string;
	department?: string | null;
};

/** In-memory check, same meaning as the queries below. */
export function contractPassesRules(
	contract: ContractScopeFields,
	rules: readonly ResolvedScopeRule[],
): boolean {
	return rules.some((rule) => {
		if (
			rule.departments.length > 0 &&
			!rule.departments.includes(String(contract.department ?? ""))
		) {
			return false;
		}
		if (
			rule.allowedContractIds !== null &&
			!rule.allowedContractIds.includes(contract.$id)
		) {
			return false;
		}
		return !rule.excludedContractIds.includes(contract.$id);
	});
}

/** Appwrite caps the values in one query, so long id lists are chunked. */
export const ID_CHUNK = 100;

function chunk<T>(list: readonly T[], size = ID_CHUNK): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
	return out;
}

/** Query builders, injected so this file stays free of the Appwrite SDK. */
export type QueryBuilders = {
	equal: (attribute: string, value: string[]) => string;
	notEqual: (attribute: string, value: string[]) => string;
	and: (queries: string[]) => string;
	or: (queries: string[]) => string;
};

/** Never matches; used when a rule allows no contract at all. */
export const NO_MATCH_ID = "scope0none";

function ruleConditions(rule: ResolvedScopeRule, q: QueryBuilders): string[] {
	const conds: string[] = [];
	if (rule.departments.length > 0) {
		conds.push(q.equal("department", rule.departments));
	}
	if (rule.allowedContractIds !== null) {
		const ids = rule.allowedContractIds.length
			? rule.allowedContractIds
			: [NO_MATCH_ID];
		const parts = chunk(ids).map((c) => q.equal("$id", c));
		conds.push(parts.length === 1 ? parts[0] : q.or(parts));
	}
	for (const c of chunk(rule.excludedContractIds)) {
		conds.push(q.notEqual("$id", c));
	}
	return conds;
}

/** Queries to AND onto a contracts listRows call. Empty means no limit. */
export function buildScopeRuleQueries(
	rules: readonly ResolvedScopeRule[],
	q: QueryBuilders,
): string[] {
	if (rules.length === 0) return [];
	const perRule = rules.map((r) => ruleConditions(r, q));
	if (perRule.some((conds) => conds.length === 0)) return [];
	if (perRule.length === 1) return perRule[0];
	return [
		q.or(
			perRule.map((conds) => (conds.length === 1 ? conds[0] : q.and(conds))),
		),
	];
}
