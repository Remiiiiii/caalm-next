/**
 * TODO 15.1: Front-end RBAC dashboard in Settings.
 * The dashboard reads roles, permissions and members from the existing admin
 * roles route and saves through the same PUT route as the role editor.
 */

import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSION_BASED_NAV } from "@/constants/navigation-permissions";
import { PERMISSIONS } from "@/constants/permissions";
import {
	buildRoleSaveRequest,
	describePermissionChange,
	diffPermissionKeys,
	filterDashboardRoles,
	hasPermissionChange,
	RBAC_DASHBOARD_ROLES_URL,
	type RbacDashboardRole,
	sortDashboardRoles,
	toDashboardRole,
} from "@/lib/rbac/rbac-dashboard";

const mockRequirePermission = vi.fn();
const mockListRoles = vi.fn();
const mockGetRoleMemberIdsForOrg = vi.fn();
const mockGetPermissionKeysByRole = vi.fn();
const mockGetUserProfiles = vi.fn();

vi.mock("@/lib/rbac/middleware", () => ({
	requirePermission: (req: NextRequest, opts: unknown) =>
		mockRequirePermission(req, opts),
	// The roles route reads the verified org from the permission check
	requirePermissionWithContext: async (req: NextRequest, opts: unknown) => ({
		denied: await mockRequirePermission(req, opts),
		context: { userId: "user-1", orgId: "org-1", permissions: [] },
	}),
	getOrgIdFromRequest: () => "org-1",
}));

vi.mock("@/lib/rbac/roles", () => ({
	listRoles: (...args: unknown[]) => mockListRoles(...args),
	getRoleMemberIdsForOrg: (...args: unknown[]) =>
		mockGetRoleMemberIdsForOrg(...args),
	getPermissionKeysByRole: (...args: unknown[]) =>
		mockGetPermissionKeysByRole(...args),
	getPermissionCountsForRoles: async () => ({}),
	assignPermissionsToRole: vi.fn(),
	createRole: vi.fn(),
	deleteRole: vi.fn(),
}));

vi.mock("@/lib/tickets/submitter-avatars", () => ({
	getUserProfiles: (...args: unknown[]) => mockGetUserProfiles(...args),
}));

function role(overrides: Partial<RbacDashboardRole> = {}): RbacDashboardRole {
	return {
		$id: "role_1",
		name: "Manager",
		description: "",
		isSystemRole: false,
		orgId: "org-1",
		memberCount: 0,
		permissionKeys: [],
		members: [],
		...overrides,
	};
}

describe("GET /api/admin/roles?include=details", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockRequirePermission.mockResolvedValue(null);
		mockListRoles.mockResolvedValue([
			{ $id: "r_admin", name: "Org Admin", isSystemRole: true },
			{ $id: "r_custom", name: "Grant Writer", isSystemRole: false },
		]);
		mockGetRoleMemberIdsForOrg.mockResolvedValue({
			r_admin: ["u1", "u2"],
		});
		mockGetPermissionKeysByRole.mockResolvedValue({
			r_admin: ["users.view", "users.assign_roles"],
			r_custom: ["contracts.view"],
		});
		mockGetUserProfiles.mockResolvedValue({
			u1: { name: "Elena Vance", avatarUrl: "https://cdn.test/e.png" },
		});
	});

	it("returns each role's permissions and members for the dashboard", async () => {
		const { GET } = await import("@/app/api/admin/roles/route");
		const res = await GET(
			new NextRequest(`http://localhost${RBAC_DASHBOARD_ROLES_URL}`),
		);
		const json = await res.json();

		expect(json.success).toBe(true);
		expect(json.data).toEqual([
			expect.objectContaining({
				$id: "r_admin",
				memberCount: 2,
				permissionKeys: ["users.view", "users.assign_roles"],
				members: [
					{
						userId: "u1",
						name: "Elena Vance",
						avatarUrl: "https://cdn.test/e.png",
					},
					{ userId: "u2", name: "Unknown user" },
				],
			}),
			expect.objectContaining({
				$id: "r_custom",
				memberCount: 0,
				permissionKeys: ["contracts.view"],
				members: [],
			}),
		]);
		expect(mockGetUserProfiles).toHaveBeenCalledWith(["u1", "u2"]);
	});

	it("keeps the plain list lean when details are not asked for", async () => {
		const { GET } = await import("@/app/api/admin/roles/route");
		const res = await GET(new NextRequest("http://localhost/api/admin/roles"));
		const json = await res.json();

		expect(json.data[0]).toMatchObject({ $id: "r_admin", memberCount: 2 });
		expect(json.data[0].members).toBeUndefined();
		expect(mockGetPermissionKeysByRole).not.toHaveBeenCalled();
	});

	it("uses the roles.view check and returns its refusal", async () => {
		mockRequirePermission.mockResolvedValue(
			NextResponse.json({ error: "Forbidden" }, { status: 403 }),
		);
		const { GET } = await import("@/app/api/admin/roles/route");
		const res = await GET(
			new NextRequest(`http://localhost${RBAC_DASHBOARD_ROLES_URL}`),
		);

		expect(res.status).toBe(403);
		expect(mockRequirePermission).toHaveBeenCalledWith(expect.anything(), {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		expect(mockListRoles).not.toHaveBeenCalled();
	});
});

describe("toDashboardRole", () => {
	it("normalizes a route row and drops bad members", () => {
		expect(
			toDashboardRole({
				$id: "r1",
				name: " Viewer ",
				isSystemRole: true,
				permissionKeys: ["a", "a", 3, "b"],
				members: [{ userId: "u1", name: "" }, { name: "no id" }, null],
			}),
		).toEqual({
			$id: "r1",
			name: "Viewer",
			description: "",
			isSystemRole: true,
			orgId: null,
			memberCount: 1,
			permissionKeys: ["a", "b"],
			members: [{ userId: "u1", name: "Unknown user" }],
		});
	});

	it("rejects rows without an id or name", () => {
		expect(toDashboardRole({ name: "x" })).toBeNull();
		expect(toDashboardRole({ $id: "x", name: "  " })).toBeNull();
		expect(toDashboardRole(null)).toBeNull();
	});
});

describe("sortDashboardRoles / filterDashboardRoles", () => {
	const roles = [
		role({ $id: "c", name: "Zeta", isSystemRole: false }),
		role({
			$id: "b",
			name: "Viewer",
			isSystemRole: true,
			members: [{ userId: "u1", name: "Ayaan Khan" }],
		}),
		role({ $id: "a", name: "Admin", isSystemRole: true }),
	];

	it("lists default roles first, then custom, alphabetically", () => {
		expect(sortDashboardRoles(roles).map((r) => r.$id)).toEqual([
			"a",
			"b",
			"c",
		]);
	});

	it("matches on role name or member name", () => {
		expect(filterDashboardRoles(roles, "zet").map((r) => r.$id)).toEqual(["c"]);
		expect(filterDashboardRoles(roles, "ayaan").map((r) => r.$id)).toEqual([
			"b",
		]);
		expect(filterDashboardRoles(roles, "  ")).toHaveLength(3);
	});
});

describe("permission diff", () => {
	it("reports added and removed keys", () => {
		const change = diffPermissionKeys(["a", "b"], ["b", "c", "d"]);
		expect(change).toEqual({ added: ["c", "d"], removed: ["a"] });
		expect(hasPermissionChange(change)).toBe(true);
		expect(describePermissionChange(change)).toBe("2 added, 1 removed");
	});

	it("is empty when nothing changed", () => {
		const change = diffPermissionKeys(["a"], new Set(["a"]));
		expect(hasPermissionChange(change)).toBe(false);
		expect(describePermissionChange(change)).toBe("No changes");
	});
});

describe("buildRoleSaveRequest", () => {
	it("saves through the existing role PUT route with the org header", () => {
		const { url, init } = buildRoleSaveRequest({
			role: role({ $id: "role/1", name: "Manager", description: "Leads" }),
			permissionKeys: new Set(["b", "a"]),
			orgId: " org-1 ",
		});
		expect(url).toBe("/api/admin/roles/role%2F1");
		expect(init.method).toBe("PUT");
		expect(init.headers).toEqual({
			"Content-Type": "application/json",
			"x-org-id": "org-1",
		});
		expect(JSON.parse(String(init.body))).toEqual({
			name: "Manager",
			description: "Leads",
			permissionKeys: ["a", "b"],
		});
	});
});

describe("navigation", () => {
	it("puts Roles & Permissions on the Settings flyout at /settings/roles", () => {
		const settings = PERMISSION_BASED_NAV.find((s) => s.header === "Settings");
		const item = settings?.items.find(
			(entry) => entry.name === "Roles & Permissions",
		);
		expect(item?.url).toBe("/settings/roles");
		expect(item?.group).toBe("Organization");
	});
});
