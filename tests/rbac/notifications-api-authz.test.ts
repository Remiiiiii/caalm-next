import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ownsNotification } from "@/lib/notifications/session";

function read(path: string): string {
	return readFileSync(join(process.cwd(), path), "utf8");
}

const GUARDED_ROUTES: Array<{ file: string; gate: RegExp }> = [
	{ file: "src/app/api/notifications/route.ts", gate: /getCurrentUser\(/ },
	{
		file: "src/app/api/notifications/[notificationId]/route.ts",
		gate: /getCurrentUser\(/,
	},
	{
		file: "src/app/api/notifications/[notificationId]/read/route.ts",
		gate: /getCurrentUser\(/,
	},
	{
		file: "src/app/api/notifications/[notificationId]/unread/route.ts",
		gate: /getCurrentUser\(/,
	},
	{
		file: "src/app/api/notifications/read-all/route.ts",
		gate: /getCurrentUser\(/,
	},
	{ file: "src/app/api/notifications/recent/route.ts", gate: /getCurrentUser\(/ },
	{ file: "src/app/api/notifications/stats/route.ts", gate: /getCurrentUser\(/ },
	{
		file: "src/app/api/notifications/unread-count/route.ts",
		gate: /getCurrentUser\(/,
	},
	{
		file: "src/app/api/notifications/user/[userId]/route.ts",
		gate: /getCurrentUser\(/,
	},
	{
		file: "src/app/api/notifications/test-sms/route.ts",
		gate: /requirePermission\(/,
	},
	{ file: "src/app/api/notifications/counts/route.ts", gate: /getCurrentUser\(/ },
	{ file: "src/app/api/notifications/bulk/route.ts", gate: /getCurrentUser\(/ },
	{
		file: "src/app/api/notifications/[notificationId]/context/route.ts",
		gate: /getCurrentUser\(/,
	},
];

describe("Notification API session lockdown (Phase 0)", () => {
	it.each(GUARDED_ROUTES)(
		"$file calls its auth gate before touching notification data",
		({ file, gate }) => {
			const source = read(file);
			expect(source).toMatch(gate);
		},
	);

	it("no notification route trusts a userId/user_id query param for GET data access", () => {
		const dataRoutes = [
			"src/app/api/notifications/route.ts",
			"src/app/api/notifications/recent/route.ts",
			"src/app/api/notifications/stats/route.ts",
			"src/app/api/notifications/unread-count/route.ts",
		];
		for (const file of dataRoutes) {
			const source = read(file);
			expect(source).not.toMatch(
				/searchParams\.get\(\s*["']user(Id|_id)["']\s*\)/,
			);
		}
	});

	it("POST /api/notifications is server-to-server only", () => {
		const source = read("src/app/api/notifications/route.ts");
		expect(source).toMatch(/isAuthorizedCron\(request\)/);
	});

	it("DELETE/PATCH/read/unread by id load the notification and check ownership before acting", () => {
		for (const file of [
			"src/app/api/notifications/[notificationId]/route.ts",
			"src/app/api/notifications/[notificationId]/read/route.ts",
			"src/app/api/notifications/[notificationId]/unread/route.ts",
			"src/app/api/notifications/[notificationId]/context/route.ts",
		]) {
			const source = read(file);
			expect(source).toMatch(/ownsNotification\(/);
		}
	});

	it("bulk actions check ownership of every id before writing any of them", () => {
		const source = read("src/app/api/notifications/bulk/route.ts");
		expect(source).toMatch(/ownsNotification\(/);
		// The ownership-check loop must run before the write loops, not after.
		const ownershipCheckAt = source.indexOf("ownsNotification(");
		const firstWriteAt = Math.min(
			...["deleteRow(", "updateRow("]
				.map((token) => source.indexOf(token))
				.filter((i) => i >= 0),
		);
		expect(ownershipCheckAt).toBeGreaterThan(-1);
		expect(ownershipCheckAt).toBeLessThan(firstWriteAt);
	});
});

describe("ownsNotification", () => {
	const session = { profileId: "doc-1", accountId: "acct-1" };

	it("matches on either the doc id or the account id form", () => {
		expect(ownsNotification({ userId: "doc-1" }, session)).toBe(true);
		expect(ownsNotification({ userId: "acct-1" }, session)).toBe(true);
	});

	it("rejects another user's notification", () => {
		expect(ownsNotification({ userId: "someone-else" }, session)).toBe(false);
	});

	it("rejects a missing userId", () => {
		expect(ownsNotification({}, session)).toBe(false);
		expect(ownsNotification({ userId: "" }, session)).toBe(false);
	});
});
