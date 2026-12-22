import { describe, expect, it } from "vitest";
import {
	determineNextEmailTouch,
	processInactivityEmailCampaign,
} from "@/lib/users/inactivity-email-campaign.service";
import {
	createResubscribeToken,
	verifyResubscribeToken,
} from "@/lib/users/inactivity-email-token";

const THRESHOLDS = { thresholdDays: 14, touch2GapDays: 7, touch3GapDays: 7 };

function userWithLastActive(daysAgo: number, id = "user_1") {
	const date = new Date();
	date.setHours(0, 0, 0, 0);
	date.setDate(date.getDate() - daysAgo);
	return { $id: id, lastActiveAt: date.toISOString() };
}

const NONE_SENT = { 1: false, 2: false, 3: false };

describe("determineNextEmailTouch", () => {
	it("is null before the touch-1 threshold", () => {
		expect(
			determineNextEmailTouch(userWithLastActive(13), NONE_SENT, THRESHOLDS),
		).toBeNull();
	});

	it("fires touch 1 at the threshold when nothing has been sent", () => {
		expect(
			determineNextEmailTouch(userWithLastActive(14), NONE_SENT, THRESHOLDS),
		).toBe(1);
	});

	it("does not fire touch 2 before touch 1 was sent, even past the touch-2 cutoff", () => {
		expect(
			determineNextEmailTouch(userWithLastActive(21), NONE_SENT, THRESHOLDS),
		).toBe(1);
	});

	it("fires touch 2 once touch 1 is sent and the touch-2 cutoff is reached", () => {
		const sent = { 1: true, 2: false, 3: false };
		expect(
			determineNextEmailTouch(userWithLastActive(21), sent, THRESHOLDS),
		).toBe(2);
	});

	it("does not fire touch 2 early even if touch 1 was sent", () => {
		const sent = { 1: true, 2: false, 3: false };
		expect(
			determineNextEmailTouch(userWithLastActive(20), sent, THRESHOLDS),
		).toBeNull();
	});

	it("fires touch 3 once touches 1 and 2 are sent and the touch-3 cutoff is reached", () => {
		const sent = { 1: true, 2: true, 3: false };
		expect(
			determineNextEmailTouch(userWithLastActive(28), sent, THRESHOLDS),
		).toBe(3);
	});

	it("is null once all three touches have been sent (no touch 4)", () => {
		const sent = { 1: true, 2: true, 3: true };
		expect(
			determineNextEmailTouch(userWithLastActive(60), sent, THRESHOLDS),
		).toBeNull();
	});

	it("is null for an opted-out user regardless of inactivity", () => {
		const user = { ...userWithLastActive(60), inactivityEmailOptedOut: true };
		const sent = { 1: true, 2: true, 3: false };
		expect(determineNextEmailTouch(user, sent, THRESHOLDS)).toBeNull();
	});
});

describe("processInactivityEmailCampaign dedup", () => {
	it("sends touch 1 once and does not re-send it on a later run", async () => {
		const user = userWithLastActive(14);
		const sentLog = new Set<string>();
		const sendTouch = async (
			u: { $id: string },
			touch: 1 | 2 | 3,
		): Promise<void> => {
			sentLog.add(`${u.$id}:${touch}`);
		};

		const firstRun = await processInactivityEmailCampaign({
			ensureTypes: async () => undefined,
			listUsers: async () => [user],
			hasAlreadySent: async (userId, touch) =>
				sentLog.has(`${userId}:${touch}`),
			sendTouch,
		});
		expect(firstRun.sent).toEqual({ 1: 1, 2: 0, 3: 0 });

		const secondRun = await processInactivityEmailCampaign({
			ensureTypes: async () => undefined,
			listUsers: async () => [user],
			hasAlreadySent: async (userId, touch) =>
				sentLog.has(`${userId}:${touch}`),
			sendTouch,
		});
		expect(secondRun.sent).toEqual({ 1: 0, 2: 0, 3: 0 });
	});

	it("does not let touch 1's dedup block touch 2 from firing later", async () => {
		const sentLog = new Set<string>(["user_1:1"]);
		const sendTouch = async (
			u: { $id: string },
			touch: 1 | 2 | 3,
		): Promise<void> => {
			sentLog.add(`${u.$id}:${touch}`);
		};

		const stats = await processInactivityEmailCampaign({
			ensureTypes: async () => undefined,
			listUsers: async () => [userWithLastActive(21)],
			hasAlreadySent: async (userId, touch) =>
				sentLog.has(`${userId}:${touch}`),
			sendTouch,
		});

		expect(stats.sent).toEqual({ 1: 0, 2: 1, 3: 0 });
	});

	it("checks each user's dedup independently per touch", async () => {
		const sentLog = new Set<string>(["user_a:1"]);
		const sendTouch = async (
			u: { $id: string },
			touch: 1 | 2 | 3,
		): Promise<void> => {
			sentLog.add(`${u.$id}:${touch}`);
		};

		const stats = await processInactivityEmailCampaign({
			ensureTypes: async () => undefined,
			listUsers: async () => [
				userWithLastActive(14, "user_a"),
				userWithLastActive(14, "user_b"),
			],
			hasAlreadySent: async (userId, touch) =>
				sentLog.has(`${userId}:${touch}`),
			sendTouch,
		});

		// user_a already has touch 1 (so none due); user_b is due for touch 1.
		expect(stats.sent).toEqual({ 1: 1, 2: 0, 3: 0 });
	});
});

describe("resubscribe token flow", () => {
	it("round-trips a freshly created token", () => {
		const token = createResubscribeToken("user_1");
		const result = verifyResubscribeToken(token);
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.parsed.userId).toBe("user_1");
	});

	it("rejects a tampered token", () => {
		const token = createResubscribeToken("user_1");
		const tampered = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
		expect(verifyResubscribeToken(tampered)).toEqual({
			ok: false,
			reason: "invalid",
		});
	});

	it("rejects a malformed token", () => {
		expect(verifyResubscribeToken("not-a-real-token")).toEqual({
			ok: false,
			reason: "invalid",
		});
	});

	it("rejects an expired token", () => {
		const nowSeconds = Math.floor(Date.now() / 1000);
		const token = createResubscribeToken("user_1", {
			expiresAt: nowSeconds - 1,
		});
		expect(verifyResubscribeToken(token, { nowSeconds })).toEqual({
			ok: false,
			reason: "expired",
		});
	});
});
