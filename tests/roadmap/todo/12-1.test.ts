import { afterEach, describe, expect, it, vi } from "vitest";
import {
	getInactivityNudgeFeatureHighlight,
	isUserInactive,
	processInactivityNudges,
} from "@/lib/users/inactivity-nudge.service";

function userWithLastActive(daysAgo: number, id = "user_1") {
	const date = new Date();
	date.setHours(0, 0, 0, 0);
	date.setDate(date.getDate() - daysAgo);
	return { $id: id, lastActiveAt: date.toISOString() };
}

describe("isUserInactive", () => {
	it("is false just under the threshold", () => {
		expect(isUserInactive(userWithLastActive(13), 14)).toBe(false);
	});

	it("is true exactly at the threshold", () => {
		expect(isUserInactive(userWithLastActive(14), 14)).toBe(true);
	});

	it("is true just over the threshold", () => {
		expect(isUserInactive(userWithLastActive(15), 14)).toBe(true);
	});

	it("is false when lastActiveAt is missing", () => {
		expect(isUserInactive({ $id: "user_1" }, 14)).toBe(false);
	});
});

describe("processInactivityNudges", () => {
	it("sends one nudge per eligible inactive user", async () => {
		const user = userWithLastActive(14);
		const sendNudge = vi.fn(async () => undefined);

		const stats = await processInactivityNudges({
			ensureTypes: async () => undefined,
			listUsers: async () => [user],
			hasAlreadySent: async () => false,
			sendNudge,
		});

		expect(sendNudge).toHaveBeenCalledWith(user, 14);
		expect(stats).toEqual({ scanned: 1, eligible: 1, sent: 1, skipped: 0 });
	});

	it("does not re-send to a user whose nudge was already sent (not once per day)", async () => {
		const user = userWithLastActive(20);
		const sendNudge = vi.fn(async () => undefined);
		const hasAlreadySent = vi.fn(async () => true);

		const stats = await processInactivityNudges({
			ensureTypes: async () => undefined,
			listUsers: async () => [user],
			hasAlreadySent,
			sendNudge,
		});

		expect(hasAlreadySent).toHaveBeenCalledWith(user.$id);
		expect(sendNudge).not.toHaveBeenCalled();
		expect(stats).toEqual({ scanned: 1, eligible: 1, sent: 0, skipped: 1 });
	});

	it("skips active users without calling sendNudge", async () => {
		const user = userWithLastActive(2);
		const sendNudge = vi.fn(async () => undefined);

		const stats = await processInactivityNudges({
			ensureTypes: async () => undefined,
			listUsers: async () => [user],
			hasAlreadySent: async () => false,
			sendNudge,
		});

		expect(sendNudge).not.toHaveBeenCalled();
		expect(stats).toEqual({ scanned: 1, eligible: 0, sent: 0, skipped: 0 });
	});

	it("checks each eligible user independently against an unbounded dedup store", async () => {
		const userA = userWithLastActive(30, "user_a");
		const userB = userWithLastActive(30, "user_b");
		const sentUserIds = new Set(["user_a"]);
		const sendNudge = vi.fn(async () => undefined);

		const stats = await processInactivityNudges({
			ensureTypes: async () => undefined,
			listUsers: async () => [userA, userB],
			hasAlreadySent: async (userId) => sentUserIds.has(userId),
			sendNudge,
		});

		expect(sendNudge).toHaveBeenCalledTimes(1);
		expect(sendNudge).toHaveBeenCalledWith(userB, 14);
		expect(stats).toEqual({ scanned: 2, eligible: 2, sent: 1, skipped: 1 });
	});
});

describe("getInactivityNudgeFeatureHighlight", () => {
	const ENV_KEYS = [
		"INACTIVITY_NUDGE_FEATURE",
		"INACTIVITY_NUDGE_FEATURE_BENEFIT",
		"INACTIVITY_NUDGE_FEATURE_CTA_LABEL",
		"INACTIVITY_NUDGE_FEATURE_CTA_URL",
	] as const;

	afterEach(() => {
		for (const key of ENV_KEYS) delete process.env[key];
	});

	it("is null when no highlight env vars are set", () => {
		expect(getInactivityNudgeFeatureHighlight()).toBeNull();
	});

	it("is null when only some highlight env vars are set", () => {
		process.env.INACTIVITY_NUDGE_FEATURE = "AI document review";
		expect(getInactivityNudgeFeatureHighlight()).toBeNull();
	});

	it("returns the highlight once all four env vars are set", () => {
		process.env.INACTIVITY_NUDGE_FEATURE = "AI document review";
		process.env.INACTIVITY_NUDGE_FEATURE_BENEFIT = "contract review";
		process.env.INACTIVITY_NUDGE_FEATURE_CTA_LABEL = "See What's New";
		process.env.INACTIVITY_NUDGE_FEATURE_CTA_URL = "/dashboard/whats-new";

		expect(getInactivityNudgeFeatureHighlight()).toEqual({
			feature: "AI document review",
			benefit: "contract review",
			ctaLabel: "See What's New",
			ctaUrl: "/dashboard/whats-new",
		});
	});
});
