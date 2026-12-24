import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/constants/permissions";
import {
	buildRoleComparison,
	buildRoleCompareExportTable,
	cloneRoleName,
	explainEffectivePermissions,
	summarizePermissionEdit,
} from "@/lib/rbac/role-admin-helpers";
import { reassignRoleMembers } from "@/lib/rbac/role-guards";

describe("cloneRoleName", () => {
	it("marks the copy", () => {
		expect(cloneRoleName(" Org Admin ")).toBe("Org Admin (copy)");
	});
});

describe("summarizePermissionEdit", () => {
	it("lists added and removed keys and flags sensitive ones", () => {
		const impact = summarizePermissionEdit(
			[PERMISSIONS.CONTRACTS.VIEW, PERMISSIONS.USERS.ASSIGN_ROLES],
			[PERMISSIONS.CONTRACTS.VIEW, PERMISSIONS.SETTINGS.BILLING],
		);
		expect(impact.added).toEqual([PERMISSIONS.SETTINGS.BILLING]);
		expect(impact.removed).toEqual([PERMISSIONS.USERS.ASSIGN_ROLES]);
		expect(impact.sensitiveAdded).toEqual([PERMISSIONS.SETTINGS.BILLING]);
		expect(impact.sensitiveRemoved).toEqual([PERMISSIONS.USERS.ASSIGN_ROLES]);
	});

	it("warns only about separation-of-duties pairs the edit introduces", () => {
		const impact = summarizePermissionEdit(
			[PERMISSIONS.CONTRACTS.CREATE],
			[PERMISSIONS.CONTRACTS.CREATE, PERMISSIONS.CONTRACTS.APPROVE],
		);
		expect(impact.newSodConflicts).toEqual([
			[PERMISSIONS.CONTRACTS.CREATE, PERMISSIONS.CONTRACTS.APPROVE],
		]);
		const unchanged = summarizePermissionEdit(
			[PERMISSIONS.CONTRACTS.CREATE, PERMISSIONS.CONTRACTS.APPROVE],
			[PERMISSIONS.CONTRACTS.CREATE, PERMISSIONS.CONTRACTS.APPROVE],
		);
		expect(unchanged.newSodConflicts).toEqual([]);
	});
});

describe("buildRoleComparison", () => {
	const roles = [
		{ id: "a", name: "A", permissionKeys: ["contracts.view", "users.view"] },
		{ id: "b", name: "B", permissionKeys: ["contracts.view"] },
	];
	const catalog = [
		{ key: "contracts.view", name: "View contracts", category: "contracts" },
		{ key: "users.view", name: "View users", category: "users" },
		{ key: "contracts.sign", name: "Sign contracts", category: "contracts" },
	];

	it("builds one row per catalog permission with a granted flag per role", () => {
		const rows = buildRoleComparison(roles, catalog);
		expect(rows).toHaveLength(3);
		const users = rows.find((r) => r.key === "users.view");
		expect(users?.granted).toEqual({ a: true, b: false });
		expect(users?.differs).toBe(true);
		expect(users?.grantedByNone).toBe(false);
	});

	it("includes a catalog key that no selected role grants", () => {
		const rows = buildRoleComparison(roles, catalog);
		const sign = rows.find((r) => r.key === "contracts.sign");
		expect(sign?.granted).toEqual({ a: false, b: false });
		expect(sign?.grantedByNone).toBe(true);
		expect(sign?.differs).toBe(false);
	});
});

describe("buildRoleCompareExportTable", () => {
	it("writes Granted or Not granted for each selected role", () => {
		const table = buildRoleCompareExportTable(
			[
				{ id: "a", name: "Alpha", permissionKeys: ["contracts.view"] },
				{ id: "b", name: "Beta", permissionKeys: [] },
			],
			buildRoleComparison(
				[
					{ id: "a", name: "Alpha", permissionKeys: ["contracts.view"] },
					{ id: "b", name: "Beta", permissionKeys: [] },
				],
				[
					{
						key: "contracts.view",
						name: "View contracts",
						category: "contracts",
					},
				],
			),
		);
		expect(table.header).toEqual([
			"Permission",
			"Key",
			"Category",
			"Alpha",
			"Beta",
		]);
		expect(table.body[0]).toEqual([
			"View contracts",
			"contracts.view",
			"contracts",
			"Granted",
			"Not granted",
		]);
	});
});

describe("explainEffectivePermissions", () => {
	it("credits direct role grants and implied permissions", () => {
		const entries = explainEffectivePermissions([
			{
				roleId: "r1",
				roleName: "Org Admin",
				permissionKeys: [PERMISSIONS.ROLES.MANAGE],
			},
		]);
		const manage = entries.find((e) => e.key === PERMISSIONS.ROLES.MANAGE);
		expect(manage?.sources).toEqual([
			{ type: "role", roleId: "r1", roleName: "Org Admin" },
		]);
		expect(manage?.sensitive).toBe(true);
		const view = entries.find((e) => e.key === PERMISSIONS.ROLES.VIEW);
		expect(view?.sources).toEqual([
			{ type: "implied", viaKey: PERMISSIONS.ROLES.MANAGE },
		]);
	});

	it("lists every role that grants the same permission", () => {
		const entries = explainEffectivePermissions([
			{ roleId: "r1", roleName: "A", permissionKeys: ["contracts.view"] },
			{ roleId: "r2", roleName: "B", permissionKeys: ["contracts.view"] },
		]);
		const view = entries.find((e) => e.key === "contracts.view");
		expect(view?.sources).toHaveLength(2);
	});

	it("returns a not-granted entry for catalog keys with no source", () => {
		const entries = explainEffectivePermissions([
			{
				roleId: "r1",
				roleName: "Viewer",
				permissionKeys: [PERMISSIONS.CONTRACTS.VIEW],
			},
		]);
		const approve = entries.find((e) => e.key === PERMISSIONS.CONTRACTS.APPROVE);
		expect(approve?.sources).toEqual([]);
		expect(entries.length).toBeGreaterThan(1);
	});
});

describe("reassignRoleMembers", () => {
	it("moves holders to the new role without duplicates", () => {
		const after = reassignRoleMembers(
			[
				{ userId: "u1", roleId: "old" },
				{ userId: "u2", roleId: "old" },
				{ userId: "u2", roleId: "new" },
				{ userId: "u3", roleId: "other" },
			],
			"old",
			"new",
		);
		expect(after).toEqual([
			{ userId: "u1", roleId: "new" },
			{ userId: "u2", roleId: "new" },
			{ userId: "u3", roleId: "other" },
		]);
	});
});
