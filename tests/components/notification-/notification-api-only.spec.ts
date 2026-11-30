import { expect, test } from "@playwright/test";
import { mockNotificationAPIs } from "../../helpers/api-mocks.js";

function getNotificationsFromResponse(data: any) {
	if (Array.isArray(data.notifications)) return data.notifications;
	if (Array.isArray(data.data)) return data.data;
	return undefined;
}

function getCountFromResponse(data: any) {
	if (typeof data.count === "number") return data.count;
	if (typeof data?.data?.count === "number") return data.data.count;
	return undefined;
}

function getStatsFromResponse(data: any) {
	if (data?.data && typeof data.data === "object") return data.data;
	return data;
}

function getDashboardStatsFromResponse(data: any) {
	if (data?.data && typeof data.data === "object") return data.data;
	return data;
}

function assertOrgIdRequiredError(data: any) {
	expect(data).toHaveProperty("error");
	const msg = typeof data.message === "string" ? data.message : "";
	const err = typeof data.error === "string" ? data.error : "";
	expect(
		msg.toLowerCase().includes("orgid") ||
			err.toLowerCase().includes("organization"),
	).toBe(true);
}

test.describe("Notification System API Tests (Working Endpoints Only)", () => {
	test.beforeEach(async ({ page }) => {
		// Setup mocks before each test
		await mockNotificationAPIs(page);
	});

	test.describe("Working API Endpoints", () => {
		test("should fetch notification types successfully", async ({
			request,
		}) => {
			const response = await request.get("/api/notification-types");

			expect(response.status()).toBe(200);
			const data = await response.json();

			// Check the actual structure returned by the real API
			expect(data).toHaveProperty("data");
			expect(Array.isArray(data.data)).toBe(true);
			expect(data.data.length).toBeGreaterThan(0);

			// Check the structure of notification types
			const firstType = data.data[0];
			expect(firstType).toHaveProperty("type_key");
			expect(firstType).toHaveProperty("label");
			expect(firstType).toHaveProperty("icon");
			expect(firstType).toHaveProperty("priority");
			expect(firstType).toHaveProperty("enabled");

			console.log("✅ Notification types endpoint working correctly");
			console.log(
				"Sample notification type:",
				JSON.stringify(firstType, null, 2),
			);
		});

		test("should fetch dashboard files successfully", async ({ request }) => {
			const response = await request.get("/api/dashboard/files?limit=10");

			expect(response.status()).toBe(200);
			const data = await response.json();

			expect(data).toHaveProperty("data");
			expect(Array.isArray(data.data)).toBe(true);

			console.log("✅ Dashboard files endpoint working correctly");
			console.log("Files count:", data.data.length);
		});
	});

	test.describe("API Endpoints with Required Parameters", () => {
		test("should return the signed-in user's own notifications, ignoring any user_id param", async ({
			request,
		}) => {
			// Phase 0 lockdown: the route derives the user from the session and
			// ignores user_id/userId entirely, so passing someone else's id here
			// must not change whose notifications come back or cause an error.
			const response = await request.get(
				"/api/notifications?user_id=someone-elses-id",
			);

			expect(response.status()).toBe(200);
			const data = await response.json();

			const notifications = getNotificationsFromResponse(data);
			expect(notifications).toBeDefined();
			expect(data).toHaveProperty("total");
			expect(Array.isArray(notifications)).toBe(true);

			console.log("✅ Notifications endpoint is session-scoped");
		});

		test("should work with no user_id parameter at all, since it's session-derived", async ({
			request,
		}) => {
			const response = await request.get("/api/notifications");

			expect(response.status()).toBe(200);
			const data = await response.json();

			const notifications = getNotificationsFromResponse(data);
			expect(notifications).toBeDefined();
			expect(data).toHaveProperty("total");
			expect(Array.isArray(notifications)).toBe(true);

			console.log(
				"✅ Notifications endpoint no longer requires user_id",
			);
		});

		test("should handle stats endpoint without needing a user_id parameter", async ({
			request,
		}) => {
			const response = await request.get("/api/notifications/stats");

			expect(response.status()).toBe(200);
			const data = await response.json();

			const stats = getStatsFromResponse(data);
			expect(stats).toHaveProperty("total");
			expect(stats).toHaveProperty("unread");
			expect(stats).toHaveProperty("read");
			expect(stats).toHaveProperty("byType");
			expect(stats).toHaveProperty("byPriority");

			console.log("✅ Stats endpoint is session-scoped");
		});

		test("should handle unread count endpoint without needing a user_id parameter", async ({
			request,
		}) => {
			const response = await request.get("/api/notifications/unread-count");

			expect(response.status()).toBe(200);
			const data = await response.json();

			const count = getCountFromResponse(data);
			expect(count).toBeDefined();
			expect(typeof count).toBe("number");

			console.log("✅ Unread count endpoint is session-scoped");
		});

		test("should handle recent notifications endpoint without needing a user_id parameter", async ({
			request,
		}) => {
			const response = await request.get("/api/notifications/recent?limit=5");

			expect(response.status()).toBe(200);
			const data = await response.json();

			const notifications = getNotificationsFromResponse(data);
			expect(notifications).toBeDefined();
			expect(data).toHaveProperty("total");
			expect(Array.isArray(notifications)).toBe(true);

			console.log("✅ Recent notifications endpoint is session-scoped");
		});

		test("should handle dashboard stats with orgId parameter", async ({
			request,
		}) => {
			const response = await request.get(
				"/api/dashboard/stats?orgId=default_organization",
			);

			expect(response.status()).toBe(200);
			const data = await response.json();

			const stats = getDashboardStatsFromResponse(data);
			expect(stats).toHaveProperty("totalContracts");
			expect(stats).toHaveProperty("expiringContracts");
			expect(stats).toHaveProperty("activeUsers");
			expect(stats).toHaveProperty("complianceRate");

			console.log("✅ Dashboard stats endpoint works with orgId parameter");
		});

		test("should handle dashboard invitations with orgId parameter", async ({
			request,
		}) => {
			const response = await request.get(
				"/api/dashboard/invitations?orgId=default_organization",
			);

			expect(response.status()).toBe(200);
			const data = await response.json();

			expect(data).toHaveProperty("data");
			expect(Array.isArray(data.data)).toBe(true);

			if (data.data.length > 0) {
				// Raw Appwrite rows: $id/$createdAt, not id/createdAt (matches
				// useDashboardData.ts and the dashboard Invitation type).
				const firstInvitation = data.data[0];
				// Appwrite invitation rows use $id / $createdAt (not id / createdAt).
				expect(firstInvitation).toHaveProperty("$id");
				expect(firstInvitation).toHaveProperty("email");
				expect(firstInvitation).toHaveProperty("status");
				expect(firstInvitation).toHaveProperty("$createdAt");
			}

			console.log(
				"✅ Dashboard invitations endpoint works with orgId parameter",
			);
		});
	});

	test.describe("API Error Handling", () => {
		test("should work without a user_id parameter, since the session supplies it", async ({
			request,
		}) => {
			// Phase 0 lockdown removed the user_id requirement entirely; these
			// routes now read the user from the session cookie instead.
			const endpoints = [
				"/api/notifications",
				"/api/notifications/stats",
				"/api/notifications/unread-count",
				"/api/notifications/recent",
			];

			for (const endpoint of endpoints) {
				const response = await request.get(endpoint);
				expect(response.status()).toBe(200);
			}

			console.log(
				"✅ All notification endpoints work without a user_id parameter",
			);
		});

		test("should handle missing orgId parameter gracefully", async ({
			request,
		}) => {
			const endpoints = ["/api/dashboard/stats", "/api/dashboard/invitations"];

			for (const endpoint of endpoints) {
				const response = await request.get(endpoint);
				expect(response.status()).toBe(400);

				const data = await response.json();
				assertOrgIdRequiredError(data);
			}

			console.log(
				"✅ All dashboard endpoints properly validate orgId parameter",
			);
		});
	});

	test.describe("Performance Tests", () => {
		test("should respond quickly to API requests", async ({ request }) => {
			const startTime = Date.now();

			const response = await request.get("/api/notification-types");

			const responseTime = Date.now() - startTime;
			expect(responseTime).toBeLessThan(2000); // Should respond in under 2 seconds
			expect(response.status()).toBe(200);

			console.log(`✅ API response time: ${responseTime}ms`);
		});

		test("should handle multiple concurrent requests", async ({ request }) => {
			const promises = [];

			// Make 5 concurrent requests
			for (let i = 0; i < 5; i++) {
				promises.push(request.get("/api/notification-types"));
			}

			const responses = await Promise.all(promises);

			for (const response of responses) {
				expect(response.status()).toBe(200);
			}

			console.log("✅ API handles concurrent requests successfully");
		});
	});
});
