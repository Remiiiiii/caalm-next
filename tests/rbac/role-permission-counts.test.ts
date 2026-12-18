import { beforeEach, describe, expect, it, vi } from "vitest";

const listRows = vi.fn();

vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({ tablesDB: { listRows } }),
}));
vi.mock("@/lib/appwrite/config", () => ({
	appwriteConfig: { databaseId: "db" },
}));

import { getPermissionCountsForRoles } from "@/lib/rbac/roles";

describe("getPermissionCountsForRoles", () => {
	beforeEach(() => {
		listRows.mockReset();
	});

	it("returns an empty map for no roleIds", async () => {
		const counts = await getPermissionCountsForRoles([]);
		expect(counts).toEqual({});
		expect(listRows).not.toHaveBeenCalled();
	});

	it("counts role_permissions rows per roleId", async () => {
		listRows.mockResolvedValueOnce({
			rows: [
				{ roleId: "role1", permissionId: "p1" },
				{ roleId: "role1", permissionId: "p2" },
				{ roleId: "role2", permissionId: "p1" },
			],
		});

		const counts = await getPermissionCountsForRoles(["role1", "role2"]);

		expect(counts).toEqual({ role1: 2, role2: 1 });
	});

	it("deduplicates repeated roleIds before querying", async () => {
		listRows.mockResolvedValueOnce({ rows: [] });

		await getPermissionCountsForRoles(["role1", "role1", ""]);

		expect(listRows).toHaveBeenCalledTimes(1);
	});
});
