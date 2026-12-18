import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRequirePermission = vi.fn();
const mockGetCurrentUserId = vi.fn();
const mockGetValidIntegration = vi.fn();
const mockToggleSyncEnabled = vi.fn();

vi.mock("@/lib/rbac/middleware", () => ({
	requirePermission: (...args: unknown[]) => mockRequirePermission(...args),
}));

vi.mock("@/lib/microsoft/auth-utils", () => ({
	getCurrentUserId: () => mockGetCurrentUserId(),
}));

vi.mock("@/lib/actions/calendar-integration.actions", () => ({
	getValidIntegration: (...args: unknown[]) => mockGetValidIntegration(...args),
	toggleSyncEnabled: (...args: unknown[]) => mockToggleSyncEnabled(...args),
}));

describe("POST /api/microsoft/calendar/sync-settings", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockRequirePermission.mockResolvedValue(null);
		mockGetCurrentUserId.mockResolvedValue("user-1");
		mockGetValidIntegration.mockResolvedValue({ $id: "int-1" });
		mockToggleSyncEnabled.mockResolvedValue({ sync_enabled: true });
	});

	it("returns 400 when syncEnabled is missing", async () => {
		const { POST } = await import(
			"@/app/api/microsoft/calendar/sync-settings/route"
		);
		const req = new NextRequest(
			"http://localhost/api/microsoft/calendar/sync-settings",
			{
				method: "POST",
				body: JSON.stringify({}),
				headers: { "Content-Type": "application/json" },
			},
		);
		const res = await POST(req);
		expect(res.status).toBe(400);
	});

	it("toggles sync when integration exists", async () => {
		const { POST } = await import(
			"@/app/api/microsoft/calendar/sync-settings/route"
		);
		const req = new NextRequest(
			"http://localhost/api/microsoft/calendar/sync-settings",
			{
				method: "POST",
				body: JSON.stringify({ syncEnabled: false }),
				headers: { "Content-Type": "application/json" },
			},
		);
		const res = await POST(req);
		expect(res.status).toBe(200);
		expect(mockToggleSyncEnabled).toHaveBeenCalledWith("int-1", false);
	});
});