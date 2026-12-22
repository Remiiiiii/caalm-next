/**
 * Route-level Phase 1 checks for role administration:
 * tenant isolation, system-role protection, privilege escalation,
 * last-admin lockout, and audit logging.
 */

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/constants/permissions";

const ctx = {
	userId: "admin-1",
	accountId: "acct-1",
	orgId: "org-a",
	permissions: [
		PERMISSIONS.USERS.ASSIGN_ROLES,
		PERMISSIONS.USERS.VIEW,
		PERMISSIONS.CONTRACTS.VIEW,
	] as string[],
};

const mockGetRole = vi.fn();
const mockGetRolePermissions = vi.fn();
const mockUpdateRole = vi.fn();
const mockDeleteRole = vi.fn();
const mockAssignPermissionsToRole = vi.fn();
const mockCreateRole = vi.fn();
const mockLogAuditEvent = vi.fn();
const mockListOrgRoleAssignments = vi.fn();
const mockValidateUserOrgAccess = vi.fn();
const mockListRows = vi.fn();
const mockCreateRow = vi.fn();
const mockDeleteRow = vi.fn();
const mockUpdateRow = vi.fn();

vi.mock("@/lib/rbac/middleware", () => ({
	requirePermissionWithContext: async () => ({ denied: null, context: ctx }),
	requirePermission: async () => null,
	getOrgIdFromRequest: () => "org-a",
}));

vi.mock("@/lib/auth/step-up", () => ({
	requireStepUpForSession: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/actions/user.actions", () => ({
	getCurrentUser: async () => ({
		$id: "admin-1",
		fullName: "Ada Admin",
		email: "ada@example.com",
	}),
}));

vi.mock("@/lib/rbac/roles", () => ({
	getRole: (...a: unknown[]) => mockGetRole(...a),
	getRolePermissions: (...a: unknown[]) => mockGetRolePermissions(...a),
	updateRole: (...a: unknown[]) => mockUpdateRole(...a),
	deleteRole: (...a: unknown[]) => mockDeleteRole(...a),
	assignPermissionsToRole: (...a: unknown[]) =>
		mockAssignPermissionsToRole(...a),
	createRole: (...a: unknown[]) => mockCreateRole(...a),
	listRoles: vi.fn().mockResolvedValue([]),
	getRoleMemberCountsForOrg: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/lib/rbac/role-guards", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/lib/rbac/role-guards")>();
	return {
		...actual,
		listOrgRoleAssignments: (...a: unknown[]) =>
			mockListOrgRoleAssignments(...a),
	};
});

vi.mock("@/lib/rbac/groups", () => ({
	GROUP_TABLES: {
		groups: () => "rbacgroups",
		members: () => "rbacgroupmembers",
		roles: () => "rbacgrouproles",
	},
	listOrgGroupRoles: vi.fn().mockResolvedValue([]),
	listOrgEffectiveAssignments: (...a: unknown[]) =>
		mockListOrgRoleAssignments(...a),
	loadOrgAccessSnapshot: async (...a: unknown[]) => ({
		direct: await mockListOrgRoleAssignments(...a),
		memberships: [],
		groupRoles: [],
	}),
}));

vi.mock("@/lib/rbac/scope-rules", () => ({
	deleteScopeRuleForSubject: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/rbac/permissions", () => ({
	validateUserOrgAccess: (...a: unknown[]) => mockValidateUserOrgAccess(...a),
}));

vi.mock("@/lib/rbac/separation-of-duties", () => ({
	validatePermissionsForSod: () => ({ ok: true, warnings: [] }),
	validateRoleAssignmentForSod: async () => ({ ok: true }),
	validateRoleIdsUnionForSod: async () => ({ ok: true }),
	validateUserRolesWithGroupsForSod: async () => ({ ok: true }),
}));

vi.mock("@/lib/tickets/submitter-avatars", () => ({
	getUserProfiles: async (ids: string[]) =>
		Object.fromEntries(ids.map((id) => [id, { name: `Name ${id}` }])),
}));

vi.mock("@/lib/services/audit-logger", () => ({
	logAuditEvent: (...a: unknown[]) => mockLogAuditEvent(...a),
}));

vi.mock("@/lib/services/cache-manager", () => ({
	default: {
		invalidateRBAC: vi.fn().mockResolvedValue(undefined),
		invalidateUsers: vi.fn().mockResolvedValue(undefined),
	},
}));

vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({
		tablesDB: {
			listRows: (...a: unknown[]) => mockListRows(...a),
			createRow: (...a: unknown[]) => mockCreateRow(...a),
			deleteRow: (...a: unknown[]) => mockDeleteRow(...a),
			updateRow: (...a: unknown[]) => mockUpdateRow(...a),
		},
	}),
}));

function req(method: string, body?: unknown) {
	return new NextRequest("http://localhost:3000/api/admin/roles/x", {
		method,
		headers: { "Content-Type": "application/json" },
		body: body ? JSON.stringify(body) : undefined,
	});
}

const params = (roleId: string) => ({ params: Promise.resolve({ roleId }) });

const customRole = {
	$id: "role_custom",
	name: "Legal",
	description: "",
	orgId: "org-a",
	isSystemRole: false,
};

beforeEach(() => {
	vi.clearAllMocks();
	mockGetRole.mockResolvedValue(customRole);
	mockGetRolePermissions.mockResolvedValue([PERMISSIONS.CONTRACTS.VIEW]);
	mockUpdateRole.mockImplementation(async (_id, u) => ({
		...customRole,
		...u,
	}));
	mockAssignPermissionsToRole.mockResolvedValue(true);
	mockDeleteRole.mockResolvedValue(true);
	mockCreateRole.mockImplementation(async (r) => ({ $id: "role_new", ...r }));
	mockListOrgRoleAssignments.mockResolvedValue([]);
	mockValidateUserOrgAccess.mockResolvedValue(true);
	mockListRows.mockResolvedValue({ rows: [], total: 0 });
	mockCreateRow.mockImplementation(async ({ data }) => ({
		$id: "ur",
		...data,
	}));
	mockDeleteRow.mockResolvedValue(undefined);
	mockUpdateRow.mockResolvedValue(undefined);
});

describe("/api/admin/roles/[roleId] tenant isolation", () => {
	it("GET returns 404 for a custom role from another org", async () => {
		mockGetRole.mockResolvedValue({ ...customRole, orgId: "org-b" });
		const { GET } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await GET(req("GET"), params("role_custom"));
		expect(res.status).toBe(404);
	});

	it("PUT returns 404 for another org's role and never writes", async () => {
		mockGetRole.mockResolvedValue({ ...customRole, orgId: "org-b" });
		const { PUT } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await PUT(
			req("PUT", { name: "x", permissionKeys: [] }),
			params("role_custom"),
		);
		expect(res.status).toBe(404);
		expect(mockUpdateRole).not.toHaveBeenCalled();
	});

	it("DELETE returns 404 for another org's role", async () => {
		mockGetRole.mockResolvedValue({ ...customRole, orgId: "org-b" });
		const { DELETE } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await DELETE(req("DELETE"), params("role_custom"));
		expect(res.status).toBe(404);
		expect(mockDeleteRole).not.toHaveBeenCalled();
	});

	it("PUT and DELETE refuse shared system roles", async () => {
		mockGetRole.mockResolvedValue({ ...customRole, isSystemRole: true });
		const { PUT, DELETE } = await import(
			"@/app/api/admin/roles/[roleId]/route"
		);
		const put = await PUT(
			req("PUT", { name: "x", permissionKeys: [] }),
			params("role_super_admin"),
		);
		const del = await DELETE(req("DELETE"), params("role_super_admin"));
		expect(put.status).toBe(403);
		expect(del.status).toBe(403);
		expect(mockUpdateRole).not.toHaveBeenCalled();
		expect(mockDeleteRole).not.toHaveBeenCalled();
	});
});

describe("/api/admin/roles privilege escalation", () => {
	it("PUT rejects granting a permission the caller lacks", async () => {
		const { PUT } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await PUT(
			req("PUT", {
				name: "Legal",
				permissionKeys: [
					PERMISSIONS.CONTRACTS.VIEW,
					PERMISSIONS.PLATFORM.ELEVATE,
				],
			}),
			params("role_custom"),
		);
		expect(res.status).toBe(403);
		expect(mockAssignPermissionsToRole).not.toHaveBeenCalled();
	});

	it("PUT allows keeping existing keys the caller lacks while editing others", async () => {
		mockGetRolePermissions.mockResolvedValue([PERMISSIONS.SETTINGS.BILLING]);
		const { PUT } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await PUT(
			req("PUT", {
				name: "Legal",
				permissionKeys: [
					PERMISSIONS.SETTINGS.BILLING,
					PERMISSIONS.CONTRACTS.VIEW,
				],
			}),
			params("role_custom"),
		);
		expect(res.status).toBe(200);
	});

	it("POST rejects creating a role with permissions the caller lacks", async () => {
		const { POST } = await import("@/app/api/admin/roles/route");
		const res = await POST(
			req("POST", {
				name: "Sneaky",
				permissionKeys: [PERMISSIONS.PLATFORM.ELEVATE],
			}),
		);
		expect(res.status).toBe(403);
		expect(mockCreateRole).not.toHaveBeenCalled();
	});

	it("POST ignores body.orgId and creates the role in the caller's org", async () => {
		const { POST } = await import("@/app/api/admin/roles/route");
		const res = await POST(
			req("POST", {
				name: "Legal",
				orgId: null,
				permissionKeys: [PERMISSIONS.CONTRACTS.VIEW],
			}),
		);
		expect(res.status).toBe(200);
		expect(mockCreateRole).toHaveBeenCalledWith(
			expect.objectContaining({ orgId: "org-a", isSystemRole: false }),
		);
		expect(mockLogAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				event_id: "rbac_role_created",
				orgId: "org-a",
			}),
		);
	});
});

describe("/api/admin/roles audit trail", () => {
	it("PUT logs added and removed permission keys", async () => {
		mockGetRolePermissions.mockResolvedValue([
			PERMISSIONS.CONTRACTS.VIEW,
			PERMISSIONS.USERS.VIEW,
		]);
		const { PUT } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await PUT(
			req("PUT", {
				name: "Legal",
				permissionKeys: [
					PERMISSIONS.CONTRACTS.VIEW,
					PERMISSIONS.USERS.ASSIGN_ROLES,
				],
			}),
			params("role_custom"),
		);
		expect(res.status).toBe(200);
		expect(mockLogAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				event_id: "rbac_role_updated",
				orgId: "org-a",
				target_id: "role_custom",
				metadata: expect.objectContaining({
					addedPermissions: [PERMISSIONS.USERS.ASSIGN_ROLES],
					removedPermissions: [PERMISSIONS.USERS.VIEW],
				}),
			}),
		);
	});

	it("DELETE logs the removed role", async () => {
		const { DELETE } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await DELETE(req("DELETE"), params("role_custom"));
		expect(res.status).toBe(200);
		expect(mockLogAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				event_id: "rbac_role_deleted",
				action: "delete",
			}),
		);
	});

	it("DELETE returns plain language instead of a raw error", async () => {
		mockDeleteRole.mockRejectedValue(
			new Error('AppwriteException: {"code":500,"type":"general_unknown"}'),
		);
		const { DELETE } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await DELETE(req("DELETE"), params("role_custom"));
		const body = await res.json();
		expect(res.status).toBe(500);
		expect(body.error).toBe("Failed to delete role");
	});
});

describe("last-admin lockout", () => {
	it("PUT blocks removing users.assign_roles from the only admin role in use", async () => {
		mockGetRolePermissions.mockResolvedValue([PERMISSIONS.USERS.ASSIGN_ROLES]);
		mockListOrgRoleAssignments.mockResolvedValue([
			{ userId: "admin-1", roleId: "role_custom" },
		]);
		const { PUT } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await PUT(
			req("PUT", { name: "Legal", permissionKeys: [] }),
			params("role_custom"),
		);
		expect(res.status).toBe(409);
		expect(mockAssignPermissionsToRole).not.toHaveBeenCalled();
	});

	it("user role POST blocks removing the org's last admin assignment", async () => {
		mockListRows.mockResolvedValue({
			rows: [{ $id: "ur1", userId: "user-2", roleId: "role_admin" }],
			total: 1,
		});
		mockListOrgRoleAssignments.mockResolvedValue([
			{ userId: "user-2", roleId: "role_admin" },
		]);
		mockGetRolePermissions.mockImplementation(async (id: string) =>
			id === "role_admin" ? [PERMISSIONS.USERS.ASSIGN_ROLES] : [],
		);
		mockGetRole.mockResolvedValue({ ...customRole, $id: "role_viewer" });
		const { POST } = await import("@/app/api/admin/users/[userId]/roles/route");
		const res = await POST(req("POST", { roleIds: ["role_viewer"] }), {
			params: Promise.resolve({ userId: "user-2" }),
		});
		expect(res.status).toBe(409);
		expect(mockDeleteRow).not.toHaveBeenCalled();
	});
});

describe("user role assignment escalation and scope", () => {
	const userParams = { params: Promise.resolve({ userId: "user-2" }) };

	it("rejects assigning a role whose permissions the caller lacks", async () => {
		mockGetRolePermissions.mockResolvedValue([PERMISSIONS.PLATFORM.ELEVATE]);
		const { POST } = await import("@/app/api/admin/users/[userId]/roles/route");
		const res = await POST(
			req("POST", { roleIds: ["role_custom"] }),
			userParams,
		);
		expect(res.status).toBe(403);
		expect(mockCreateRow).not.toHaveBeenCalled();
	});

	it("rejects a body.orgId that is not the caller's verified org", async () => {
		const { POST } = await import("@/app/api/admin/users/[userId]/roles/route");
		const res = await POST(
			req("POST", { roleIds: ["role_custom"], orgId: "org-b" }),
			userParams,
		);
		expect(res.status).toBe(403);
	});

	it("rejects assigning another org's custom role", async () => {
		mockGetRole.mockResolvedValue({ ...customRole, orgId: "org-b" });
		const { POST } = await import("@/app/api/admin/users/[userId]/roles/route");
		const res = await POST(
			req("POST", { roleIds: ["role_custom"] }),
			userParams,
		);
		expect(res.status).toBe(404);
	});

	it("assigns a grantable role and audits before and after", async () => {
		const { POST } = await import("@/app/api/admin/users/[userId]/roles/route");
		const res = await POST(
			req("POST", { roleIds: ["role_custom"] }),
			userParams,
		);
		expect(res.status).toBe(200);
		expect(mockLogAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				event_id: "rbac_user_role_assigned",
				orgId: "org-a",
				changes: [{ field: "roleIds", before: "", after: "role_custom" }],
			}),
		);
	});
});

describe("Phase 2: role members and safe delete", () => {
	const memberRows = [
		{ $id: "ur1", userId: "u1", roleId: "role_custom" },
		{ $id: "ur2", userId: "u2", roleId: "role_custom" },
	];
	const replacement = {
		$id: "role_other",
		name: "Reviewer",
		orgId: "org-a",
		isSystemRole: false,
	};

	function withMembers() {
		mockListRows.mockImplementation(async ({ tableId }) =>
			tableId === "user_roles"
				? { rows: memberRows, total: memberRows.length }
				: { rows: [], total: 0 },
		);
	}

	it("GET lists the role's members in the caller's org", async () => {
		withMembers();
		const { GET } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await GET(req("GET"), params("role_custom"));
		const json = await res.json();
		expect(json.data.memberCount).toBe(2);
		expect(json.data.members[0]).toEqual({
			userId: "u1",
			name: "Name u1",
			expiresAt: null,
		});
		const query = mockListRows.mock.calls.find(
			([a]) => a.tableId === "user_roles",
		)?.[0];
		expect(JSON.stringify(query.queries)).toContain("org-a");
	});

	it("DELETE refuses a role that still has members unless a replacement is given", async () => {
		withMembers();
		const { DELETE } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await DELETE(req("DELETE"), params("role_custom"));
		expect(res.status).toBe(409);
		const json = await res.json();
		expect(json.memberCount).toBe(2);
		expect(mockDeleteRole).not.toHaveBeenCalled();
	});

	it("DELETE moves members to the replacement role, then deletes and audits", async () => {
		withMembers();
		mockGetRole.mockImplementation(async (id: string) =>
			id === "role_other" ? replacement : customRole,
		);
		mockListOrgRoleAssignments.mockResolvedValue([
			{ userId: "u1", roleId: "role_custom" },
			{ userId: "u2", roleId: "role_custom" },
			{ userId: "u2", roleId: "role_other" },
		]);
		const { DELETE } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await DELETE(
			req("DELETE", { reassignToRoleId: "role_other" }),
			params("role_custom"),
		);
		expect(res.status).toBe(200);
		// u1 is moved; u2 already holds the replacement so the old row is removed
		expect(mockUpdateRow).toHaveBeenCalledWith(
			expect.objectContaining({ rowId: "ur1", data: { roleId: "role_other" } }),
		);
		expect(mockDeleteRow).toHaveBeenCalledWith(
			expect.objectContaining({ rowId: "ur2" }),
		);
		expect(mockDeleteRole).toHaveBeenCalledWith("role_custom");
		expect(mockLogAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({ event_id: "rbac_role_members_reassigned" }),
		);
	});

	it("DELETE refuses a replacement role whose permissions the caller lacks", async () => {
		withMembers();
		mockGetRole.mockImplementation(async (id: string) =>
			id === "role_other" ? replacement : customRole,
		);
		mockGetRolePermissions.mockImplementation(async (id: string) =>
			id === "role_other"
				? [PERMISSIONS.SETTINGS.BILLING]
				: [PERMISSIONS.CONTRACTS.VIEW],
		);
		const { DELETE } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await DELETE(
			req("DELETE", { reassignToRoleId: "role_other" }),
			params("role_custom"),
		);
		expect(res.status).toBe(403);
		expect(mockUpdateRow).not.toHaveBeenCalled();
		expect(mockDeleteRole).not.toHaveBeenCalled();
	});

	it("DELETE refuses another org's role as the replacement", async () => {
		withMembers();
		mockGetRole.mockImplementation(async (id: string) =>
			id === "role_other" ? { ...replacement, orgId: "org-b" } : customRole,
		);
		const { DELETE } = await import("@/app/api/admin/roles/[roleId]/route");
		const res = await DELETE(
			req("DELETE", { reassignToRoleId: "role_other" }),
			params("role_custom"),
		);
		expect(res.status).toBe(404);
		expect(mockDeleteRole).not.toHaveBeenCalled();
	});
});
