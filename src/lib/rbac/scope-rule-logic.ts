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

const CLASSIFICATION_LABEL: Record<ContractClassification, string> = {
	public: "Public",
	internal: "Internal",
	confidential: "Confidential",
	restricted: "Restricted",
};

/** Join names the way a sentence would: "A", "A and B", or "A, B, and C". */
export function joinScopeList(items: readonly string[]): string {
	if (items.length === 0) return "";
	if (items.length === 1) return items[0];
	if (items.length === 2) return `${items[0]} and ${items[1]}`;
	return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * Plain-English effect of a rule. Empty lists mean the grant is unrestricted.
 * The rule still only narrows; it never grants extra access.
 */
export function describeScopeRule(
	subjectType: ScopeSubjectType,
	rule: Pick<
		ScopeRule,
		"departments" | "jurisdictions" | "excludedClassifications"
	>,
): string {
	const who = subjectType === "role" ? "This role" : "This group";
	if (isEmptyScopeRule(rule)) {
		return `${who} can see every contract its roles allow.`;
	}
	const parts: string[] = [];
	if (rule.departments.length > 0) {
		parts.push(`${joinScopeList(rule.departments)} contracts`);
	} else {
		parts.push("contracts its roles allow");
	}
	if (rule.jurisdictions.length > 0) {
		parts.push(`in ${joinScopeList(rule.jurisdictions)}`);
	}
	let sentence = `${who} can see ${parts.join(" ")}`;
	if (rule.excludedClassifications.length > 0) {
		const labels = rule.excludedClassifications.map(
			(c) => CLASSIFICATION_LABEL[c] ?? c,
		);
		sentence += `, except any marked ${joinScopeList(labels)}`;
	}
	return `${sentence}.`;
}

export const SCOPE_RULE_CAVEAT =
	"A rule only narrows a path that has one. A member who also reaches the same contracts through an unruled role or group is not limited.";

/** Pick the catalog spelling, or null when the value is not on the list. */
export function matchScopeOption(
	raw: string,
	options: readonly string[],
): string | null {
	const key = raw.trim().toLowerCase();
	if (!key) return null;
	return options.find((option) => option.toLowerCase() === key) ?? null;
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

/** What the Members table shows for one person's contract access. */
export type MemberContractScope = {
	seesContracts: boolean;
	restricted: boolean;
	departments: string[];
	jurisdictions: string[];
	excludedClassifications: ContractClassification[];
	note: string;
};

function uniqueScopeValues(values: Iterable<string>): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of values) {
		const value = raw.trim();
		const key = value.toLowerCase();
		if (!value || seen.has(key)) continue;
		seen.add(key);
		out.push(value);
	}
	return out;
}

/**
 * Union of several ruled grants. An empty list on any rule means that
 * dimension is open on that path, so the person is not limited there.
 * A confidentiality level stays hidden only when every rule hides it.
 */
export function unionScopeRulesForDisplay(
	rules: readonly Pick<
		ScopeRule,
		"departments" | "jurisdictions" | "excludedClassifications"
	>[],
): Pick<
	ScopeRule,
	"departments" | "jurisdictions" | "excludedClassifications"
> {
	return {
		departments: rules.some((rule) => rule.departments.length === 0)
			? []
			: uniqueScopeValues(rules.flatMap((rule) => rule.departments)),
		jurisdictions: rules.some((rule) => rule.jurisdictions.length === 0)
			? []
			: uniqueScopeValues(rules.flatMap((rule) => rule.jurisdictions)),
		excludedClassifications: CONTRACT_CLASSIFICATIONS.filter((level) =>
			rules.every((rule) => rule.excludedClassifications.includes(level)),
		),
	};
}

export function scopeClassificationLabel(
	value: ContractClassification,
): string {
	return CLASSIFICATION_LABEL[value] ?? value;
}

/**
 * Effective contract scope for one person, including why they stay
 * unrestricted when another grant has no rule.
 */
export function explainMemberContractScope(input: {
	grants: readonly EffectiveRoleGrant[];
	contractRoleIds: ReadonlySet<string>;
	rules: readonly ScopeRule[];
	roleName: (roleId: string) => string;
	groupName: (groupId: string) => string;
	thisGroupId?: string;
}): MemberContractScope {
	const empty: MemberContractScope = {
		seesContracts: false,
		restricted: false,
		departments: [],
		jurisdictions: [],
		excludedClassifications: [],
		note: "This person's roles cannot see contracts",
	};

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
			if (!rule) {
				return {
					seesContracts: true,
					restricted: false,
					departments: [],
					jurisdictions: [],
					excludedClassifications: [],
					note: `Direct ${input.roleName(grant.roleId)} has no rule`,
				};
			}
			chosen.set(`role:${rule.subjectId}`, rule);
		}
		for (const groupId of grant.viaGroupIds) {
			const groupRule = byGroup.get(groupId);
			const rule = groupRule ?? byRole.get(grant.roleId);
			if (!rule) {
				return {
					seesContracts: true,
					restricted: false,
					departments: [],
					jurisdictions: [],
					excludedClassifications: [],
					note: `The ${input.groupName(groupId)} grant has no rule`,
				};
			}
			chosen.set(`${rule.subjectType}:${rule.subjectId}`, rule);
		}
	}

	if (!anyContractGrant) return empty;
	if (chosen.size === 0) {
		return {
			seesContracts: true,
			restricted: false,
			departments: [],
			jurisdictions: [],
			excludedClassifications: [],
			note: "Every contract their roles allow",
		};
	}

	const rules = [...chosen.values()];
	const merged = unionScopeRulesForDisplay(rules);
	const onlyThisGroup =
		Boolean(input.thisGroupId) &&
		rules.length === 1 &&
		rules[0]?.subjectType === "group" &&
		rules[0]?.subjectId === input.thisGroupId;
	return {
		seesContracts: true,
		restricted: true,
		...merged,
		note: onlyThisGroup
			? "Limited by this group's rule"
			: `Limited by ${joinScopeList(
					rules.map((rule) =>
						rule.subjectType === "group"
							? input.groupName(rule.subjectId)
							: input.roleName(rule.subjectId),
					),
				)}`,
	};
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
