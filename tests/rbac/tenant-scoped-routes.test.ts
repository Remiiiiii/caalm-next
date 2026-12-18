/**
 * Legacy routes that used to read across orgs now scope to the caller's org.
 */

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isUserRowInOrg } from "@/lib/rbac/org-members";

const ctx = {
	userId: "u-1",
	accountId: "acct-1",
	orgId: "org-a",
	permissions: [],
};

const mockListRows = vi.fn();
const mockGetRow = vi.fn();
const mockGetRecentActivities = vi.fn();
const mockRevokeInvitation = vi.fn();
const mockDeleteReport = vi.fn();

vi.mock("@/lib/rbac/middleware", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/rbac/middleware")>();
	return {
		...actual,
		requirePermissionWithContext: async () => ({ denied: null, context: ctx }),
		requirePermission: async () => null,
	};
});

vi.mock("@/lib/rbac/org-members", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/lib/rbac/org-members")>();
	return {
		...actual,
		getOrgMemberIdSet: async () => new Set(["member-doc", "member-acct"]),
	};
});

vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({
		tablesDB: {
			listRows: (...a: unknown[]) => mockListRows(...a),
			getRow: (...a: unknown[]) => mockGetRow(...a),
		},
	}),
}));

vi.mock("@/lib/actions/recentActivity.actions", () => ({
	getRecentActivities: (...a: unknown[]) => mockGetRecentActivities(...a),
}));

vi.mock("@/lib/actions/user.actions", () => ({
	revokeInvitation: (...a: unknown[]) => mockRevokeInvitation(...a),
}));

vi.mock("@/lib/actions/report.actions", () => ({
	deleteReport: (...a: unknown[]) => mockDeleteReport(...a),
}));

vi.mock("@/lib/services/cache-manager", () => ({
	default: {
		withCache: async (_n: string, _k: string, fn: () => Promise<unknown>) =>
			fn(),
	},
}));

const get = (url: string) => new NextRequest(`http://localhost:3000${url}`);
const post = (url: string, body: unknown) =>
	new NextRequest(`http://localhost:3000${url}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});

beforeEach(() => {
	vi.clearAllMocks();
});

describe("isUserRowInOrg", () => {
	const members = new Set(["doc-1", "acct-2"]);
	it("matches by membership id in either form, or the primary orgId", () => {
		expect(isUserRowInOrg({ $id: "doc-1" }, "org-a", members)).toBe(true);
		expect(
			isUserRowInOrg({ $id: "x", accountId: "acct-2" }, "org-a", members),
		).toBe(true);
		expect(isUserRowInOrg({ $id: "y", orgId: "org-a" }, "org-a", members)).toBe(
			true,
		);
		expect(isUserRowInOrg({ $id: "z", orgId: "org-b" }, "org-a", members)).toBe(
			false,
		);
	});
});

describe("users/search", () => {
	it("drops users from other orgs", async () => {
		mockListRows.mockResolvedValue({
			rows: [
				{ $id: "member-doc", fullName: "Ann Member", email: "ann@a.com" },
				{
					$id: "outsider",
					fullName: "Ann Outsider",
					email: "ann@b.com",
					orgId: "org-b",
				},
			],
		});
		const { GET } = await import("@/app/api/users/search/route");
		const res = await GET(get("/api/users/search?q=ann"));
		const users = (await res.json()) as Array<{ $id: string }>;
		expect(users.map((u) => u.$id)).toEqual(["member-doc"]);
	});
});

describe("recent-activities", () => {
	it("reads only the caller's org", async () => {
		mockGetRecentActivities.mockResolvedValue([]);
		const { GET } = await import("@/app/api/recent-activities/route");
		await GET(get("/api/recent-activities?limit=5"));
		expect(mockGetRecentActivities).toHaveBeenCalledWith(5, "org-a");
	});
});

describe("reports", () => {
	it("hides another person's report content", async () => {
		mockGetRow.mockResolvedValue({
			$id: "r1",
			userId: "someone-else",
			content: "<p>x</p>",
		});
		const { GET } = await import("@/app/api/reports/[reportId]/content/route");
		const res = await GET(get("/api/reports/r1/content"), {
			params: Promise.resolve({ reportId: "r1" }),
		});
		expect(res.status).toBe(404);
	});

	it("does not delete another person's report", async () => {
		mockGetRow.mockResolvedValue({ $id: "r1", userId: "someone-else" });
		const { DELETE } = await import("@/app/api/reports/[reportId]/route");
		const res = await DELETE(
			new NextRequest("http://localhost:3000/api/reports/r1", {
				method: "DELETE",
			}),
			{
				params: Promise.resolve({ reportId: "r1" }),
			},
		);
		expect(res.status).toBe(404);
		expect(mockDeleteReport).not.toHaveBeenCalled();
	});

	it("serves the owner's own report", async () => {
		mockGetRow.mockResolvedValue({
			$id: "r1",
			userId: "acct-1",
			content: "<p>mine</p>",
		});
		const { GET } = await import("@/app/api/reports/[reportId]/content/route");
		const res = await GET(get("/api/reports/r1/content"), {
			params: Promise.resolve({ reportId: "r1" }),
		});
		expect(res.status).toBe(200);
	});
});

describe("invite/revoke", () => {
	it("limits revocation to the caller's org", async () => {
		mockRevokeInvitation.mockResolvedValue({ success: true });
		const { POST } = await import("@/app/api/invite/revoke/route");
		const res = await POST(post("/api/invite/revoke", { token: "t" }));
		expect(res.status).toBe(200);
		expect(mockRevokeInvitation).toHaveBeenCalledWith({
			token: "t",
			orgId: "org-a",
		});
	});
});
