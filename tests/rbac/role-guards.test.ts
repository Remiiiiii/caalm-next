/**
 * Phase 1 RBAC guards: tenant isolation, privilege escalation,
 * last-admin lockout, diff-based role permissions, and pagination.
 */

import { Query } from "node-appwrite";
import { describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/constants/permissions";
import { listAllRows } from "@/lib/rbac/paginate";
import {
	checkRoleMutableByOrg,
	findUngrantablePermissions,
	isRoleVisibleToOrg,
	roleGrantsAdmin,
	wouldRemoveLastAdmin,
} from "@/lib/rbac/role-guards";
import { diffRolePermissionRows } from "@/lib/rbac/roles";

describe("tenant isolation", () => {
	it("lets an org see its own roles, global roles, and shared system roles", () => {
		expect(
			isRoleVisibleToOrg({ orgId: "org-a", isSystemRole: false }, "org-a"),
		).toBe(true);
		expect(
			isRoleVisibleToOrg({ orgId: null, isSystemRole: false }, "org-a"),
		).toBe(true);
		expect(
			isRoleVisibleToOrg(
				{ orgId: "default_organization", isSystemRole: true },
				"org-a",
			),
		).toBe(true);
	});

	it("hides another org's custom roles", () => {
		expect(
			isRoleVisibleToOrg({ orgId: "org-b", isSystemRole: false }, "org-a"),
		).toBe(false);
		expect(
			isRoleVisibleToOrg({ orgId: "org-b", isSystemRole: false }, undefined),
		).toBe(false);
	});

	it("returns 404 for another org's role and 403 for system or global roles", () => {
		expect(
			checkRoleMutableByOrg({ orgId: "org-b", isSystemRole: false }, "org-a"),
		).toMatchObject({
			ok: false,
			status: 404,
		});
		expect(
			checkRoleMutableByOrg({ orgId: "org-a", isSystemRole: true }, "org-a"),
		).toMatchObject({
			ok: false,
			status: 403,
		});
		expect(
			checkRoleMutableByOrg({ orgId: null, isSystemRole: false }, "org-a"),
		).toMatchObject({
			ok: false,
			status: 403,
		});
		expect(
			checkRoleMutableByOrg({ orgId: "org-a", isSystemRole: false }, "org-a"),
		).toEqual({
			ok: true,
		});
	});
});

describe("privilege escalation", () => {
	it("flags permissions the caller does not hold", () => {
		const held = [PERMISSIONS.USERS.ASSIGN_ROLES, PERMISSIONS.CONTRACTS.VIEW];
		expect(
			findUngrantablePermissions(held, [
				PERMISSIONS.CONTRACTS.VIEW,
				PERMISSIONS.PLATFORM.ELEVATE,
				PERMISSIONS.SETTINGS.BILLING,
			]),
		).toEqual(
			[PERMISSIONS.PLATFORM.ELEVATE, PERMISSIONS.SETTINGS.BILLING].sort(),
		);
	});

	it("accepts narrower keys implied by a broader held key", () => {
		const held = [
			PERMISSIONS.CALENDAR.VIEW_ALL,
			PERMISSIONS.CONTRACTS.VIEW_ALL,
		];
		expect(
			findUngrantablePermissions(held, [
				PERMISSIONS.CALENDAR.VIEW_OWN,
				PERMISSIONS.CALENDAR.VIEW_TEAM,
				PERMISSIONS.CONTRACTS.VIEW_DEPARTMENT,
			]),
		).toEqual([]);
	});

	it("does not let a narrow key stand in for a broader one", () => {
		expect(
			findUngrantablePermissions(
				[PERMISSIONS.CALENDAR.VIEW_OWN],
				[PERMISSIONS.CALENDAR.VIEW_ALL],
			),
		).toEqual([PERMISSIONS.CALENDAR.VIEW_ALL]);
	});
});

describe("last-admin lockout", () => {
	const admin = new Set(["role_admin"]);

	it("blocks removing the only admin assignment", () => {
		const before = [
			{ userId: "u1", roleId: "role_admin" },
			{ userId: "u2", roleId: "role_viewer" },
		];
		const after = [
			{ userId: "u1", roleId: "role_viewer" },
			{ userId: "u2", roleId: "role_viewer" },
		];
		expect(
			wouldRemoveLastAdmin({
				before,
				after,
				adminRoleIdsBefore: admin,
				adminRoleIdsAfter: admin,
			}),
		).toBe(true);
	});

	it("allows the change when another admin remains", () => {
		const before = [
			{ userId: "u1", roleId: "role_admin" },
			{ userId: "u2", roleId: "role_admin" },
		];
		const after = [
			{ userId: "u1", roleId: "role_viewer" },
			{ userId: "u2", roleId: "role_admin" },
		];
		expect(
			wouldRemoveLastAdmin({
				before,
				after,
				adminRoleIdsBefore: admin,
				adminRoleIdsAfter: admin,
			}),
		).toBe(false);
	});

	it("blocks stripping users.assign_roles from the last role holding it", () => {
		const assignments = [{ userId: "u1", roleId: "role_admin" }];
		expect(
			wouldRemoveLastAdmin({
				before: assignments,
				after: assignments,
				adminRoleIdsBefore: admin,
				adminRoleIdsAfter: new Set(),
			}),
		).toBe(true);
	});

	it("treats users.assign_roles as the admin key", () => {
		expect(roleGrantsAdmin([PERMISSIONS.USERS.ASSIGN_ROLES])).toBe(true);
		expect(roleGrantsAdmin([PERMISSIONS.USERS.VIEW])).toBe(false);
	});
});

describe("diff-based role permission updates", () => {
	it("inserts only new ids and deletes only removed rows", () => {
		const existing = [
			{ $id: "rp1", permissionId: "p_keep" },
			{ $id: "rp2", permissionId: "p_drop" },
		];
		expect(diffRolePermissionRows(existing, ["p_keep", "p_new"])).toEqual({
			toCreate: ["p_new"],
			toDelete: ["rp2"],
		});
	});

	it("changes nothing when the set is unchanged", () => {
		const existing = [
			{ $id: "rp1", permissionId: "a" },
			{ $id: "rp2", permissionId: "b" },
		];
		expect(diffRolePermissionRows(existing, ["b", "a"])).toEqual({
			toCreate: [],
			toDelete: [],
		});
	});

	it("cleans up duplicate and empty rows", () => {
		const existing = [
			{ $id: "rp1", permissionId: "a" },
			{ $id: "rp2", permissionId: "a" },
			{ $id: "rp3" },
		];
		expect(diffRolePermissionRows(existing, ["a"])).toEqual({
			toCreate: [],
			toDelete: ["rp2", "rp3"],
		});
	});
});

describe("pagination past 200 rows", () => {
	it("reads every page with cursorAfter instead of stopping at a fixed limit", async () => {
		const total = 437;
		const all = Array.from({ length: total }, (_, i) => ({
			$id: `row${String(i).padStart(4, "0")}`,
		}));
		const listRows = vi.fn(async ({ queries }: { queries: string[] }) => {
			const parsed = queries.map(
				(q) => JSON.parse(q) as { method: string; values?: unknown[] },
			);
			const limit = Number(
				parsed.find((q) => q.method === "limit")?.values?.[0],
			);
			const cursor = parsed.find((q) => q.method === "cursorAfter")
				?.values?.[0];
			const start = cursor ? all.findIndex((r) => r.$id === cursor) + 1 : 0;
			return { rows: all.slice(start, start + limit) };
		});

		const rows = await listAllRows(
			{ listRows },
			{
				databaseId: "db",
				tableId: "role_permissions",
				queries: [Query.equal("roleId", "r1")],
			},
		);

		expect(rows).toHaveLength(total);
		expect(new Set(rows.map((r) => r.$id)).size).toBe(total);
		expect(listRows).toHaveBeenCalledTimes(5);
	});
});
