import { describe, expect, it } from "vitest";
import {
	describeScopeRule,
	explainMemberContractScope,
	isEmptyScopeRule,
	joinScopeList,
	matchScopeOption,
	type ScopeRule,
} from "@/lib/rbac/scope-rule-logic";

function rule(
	partial: Partial<ScopeRule> & Pick<ScopeRule, "subjectId">,
): ScopeRule {
	return {
		subjectType: "role",
		departments: [],
		jurisdictions: [],
		excludedClassifications: [],
		...partial,
	};
}

describe("joinScopeList", () => {
	it("joins one, two, and many names", () => {
		expect(joinScopeList(["Legal"])).toBe("Legal");
		expect(joinScopeList(["Legal", "Finance"])).toBe("Legal and Finance");
		expect(joinScopeList(["Legal", "Finance", "Sales"])).toBe(
			"Legal, Finance, and Sales",
		);
	});
});

describe("describeScopeRule", () => {
	it("says unrestricted when every list is empty", () => {
		expect(
			describeScopeRule("group", {
				departments: [],
				jurisdictions: [],
				excludedClassifications: [],
			}),
		).toBe("This group can see every contract its roles allow.");
		expect(
			isEmptyScopeRule({
				departments: [],
				jurisdictions: [],
				excludedClassifications: [],
			}),
		).toBe(true);
	});

	it("names departments, jurisdictions, and excluded levels", () => {
		expect(
			describeScopeRule("group", {
				departments: ["Legal", "Finance"],
				jurisdictions: ["US", "EU"],
				excludedClassifications: ["restricted"],
			}),
		).toBe(
			"This group can see Legal and Finance contracts in US and EU, except any marked Restricted.",
		);
	});
});

describe("explainMemberContractScope", () => {
	const names = {
		roleName: (roleId: string) =>
			roleId === "role_viewer" ? "Viewer" : "Department Manager",
		groupName: () => "Legal reviewers",
	};

	it("keeps a person unrestricted when a direct role has no rule", () => {
		const result = explainMemberContractScope({
			grants: [
				{
					roleId: "role_dept_manager",
					expiresAt: null,
					direct: true,
					viaGroupIds: [],
				},
				{
					roleId: "role_viewer",
					expiresAt: null,
					direct: false,
					viaGroupIds: ["g_legal"],
				},
			],
			contractRoleIds: new Set(["role_dept_manager", "role_viewer"]),
			rules: [
				rule({
					subjectType: "group",
					subjectId: "g_legal",
					departments: ["Operations"],
					jurisdictions: ["Florida"],
				}),
			],
			thisGroupId: "g_legal",
			...names,
		});
		expect(result.restricted).toBe(false);
		expect(result.note).toBe("Direct Department Manager has no rule");
	});

	it("limits a person whose only contract path is this group", () => {
		const result = explainMemberContractScope({
			grants: [
				{
					roleId: "role_viewer",
					expiresAt: null,
					direct: false,
					viaGroupIds: ["g_legal"],
				},
			],
			contractRoleIds: new Set(["role_viewer"]),
			rules: [
				rule({
					subjectType: "group",
					subjectId: "g_legal",
					departments: ["Operations", "Executive"],
					jurisdictions: ["Florida"],
				}),
			],
			thisGroupId: "g_legal",
			...names,
		});
		expect(result).toMatchObject({
			seesContracts: true,
			restricted: true,
			departments: ["Operations", "Executive"],
			jurisdictions: ["Florida"],
			note: "Limited by this group's rule",
		});
	});
});

describe("matchScopeOption", () => {
	it("accepts a catalog value and rejects a typo", () => {
		expect(matchScopeOption("legal", ["Legal", "Finance"])).toBe("Legal");
		expect(matchScopeOption("Leagl", ["Legal", "Finance"])).toBeNull();
	});
});
