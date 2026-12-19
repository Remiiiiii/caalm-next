/**
 * getUserRoles / getUserPermissions pick up group-granted roles and drop
 * expired ones, and nightly cleanup removes expired rows with an audit trail.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeTablesDB } from "./fake-tables-db";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const PAST = "2026-12-17T12:00:00.000Z";
const SOON = "2026-12-18T13:00:00.000Z";

const mockLogAuditEvent = vi.fn();
const mockInvalidateRBAC = vi.fn();

vi.mock("@/lib/services/audit-logger", () => ({
	logAuditEvent: (...a: unknown[]) => mockLogAuditEvent(...a),
}));
vi.mock("@/lib/services/cache-manager", () => ({
	default: { invalidateRBAC: (...a: unknown[]) => mockInvalidateRBAC(...a) },
}));

let fake: ReturnType<typeof createFakeTablesDB>;

vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({ tablesDB: fake }),
}));

// permissions.ts caches with React's cache(); each test needs a fresh module.
async function freshPermissions() {
	vi.resetModules();
	const mod = await import("@/lib/rbac/permissions");
	return mod;
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
	vi.clearAllMocks();
	fake = createFakeTablesDB({
		users: [{ $id: "u1", accountId: "u1" }],
		user_roles: [
			{ $id: "ur1", userId: "u1", roleId: "role_viewer", orgId: "org-a" },
			{
				$id: "ur2",
				userId: "u1",
				roleId: "role_expired",
				orgId: "org-a",
				expiresAt: PAST,
			},
		],
		roles: [
			{ $id: "role_viewer", name: "Viewer" },
			{ $id: "role_expired", name: "Expired role" },
			{ $id: "role_legal", name: "Legal" },
		],
		rbacgroupmembers: [
			{
				$id: "gm1",
				groupId: "g_legal",
				userId: "u1",
				orgId: "org-a",
				expiresAt: SOON,
			},
			{
				$id: "gm2",
				groupId: "g_gone",
				userId: "u1",
				orgId: "org-a",
				expiresAt: PAST,
			},
		],
		rbacgrouproles: [
			{ $id: "gr1", groupId: "g_legal", roleId: "role_legal", orgId: "org-a" },
			{ $id: "gr2", groupId: "g_gone", roleId: "role_viewer", orgId: "org-a" },
		],
	});
});

describe("getUserRoles with groups and expiry", () => {
	it("includes active group roles and drops expired direct and group grants", async () => {
		const { getUserRoles } = await freshPermissions();
		const roles = await getUserRoles("u1", "org-a");
		const ids = roles.map((r) => r.roleId).sort();
		expect(ids).toEqual(["role_legal", "role_viewer"]);
		const legal = roles.find((r) => r.roleId === "role_legal");
		expect(legal).toMatchObject({ direct: false, viaGroupIds: ["g_legal"] });
	});

	it("no longer returns a role once its expiry passes, even mid-cache-TTL", async () => {
		const { getUserRoles } = await freshPermissions();
		const before = await getUserRoles("u1", "org-a");
		expect(before.map((r) => r.roleId)).toContain("role_legal");

		vi.setSystemTime(new Date("2026-12-19T00:00:00.000Z"));
		const after = await getUserRoles("u1", "org-a");
		expect(after.map((r) => r.roleId)).not.toContain("role_legal");
	});
});

describe("expiry cleanup job", () => {
	it("removes expired user_roles and group membership rows and audits each", async () => {
		const { cleanupExpiredAccess } = await import("@/lib/rbac/expiry-cleanup");
		const result = await cleanupExpiredAccess(NOW);
		expect(result).toEqual({
			roleAssignmentsRemoved: 1,
			groupMembershipsRemoved: 1,
			failures: 0,
		});
		expect(fake.rows("user_roles").map((r) => r.$id)).toEqual(["ur1"]);
		expect(fake.rows("rbacgroupmembers").map((r) => r.$id)).toEqual(["gm1"]);
		expect(mockLogAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({ event_id: "rbac_temporary_role_expired" }),
		);
		expect(mockLogAuditEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				event_id: "rbac_temporary_group_membership_expired",
			}),
		);
		expect(mockInvalidateRBAC).toHaveBeenCalled();
	});

	it("does nothing when nothing has expired", async () => {
		fake = createFakeTablesDB({});
		const { cleanupExpiredAccess } = await import("@/lib/rbac/expiry-cleanup");
		const result = await cleanupExpiredAccess(NOW);
		expect(result).toEqual({
			roleAssignmentsRemoved: 0,
			groupMembershipsRemoved: 0,
			failures: 0,
		});
		expect(mockInvalidateRBAC).not.toHaveBeenCalled();
	});
});
