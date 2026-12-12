import { describe, expect, it, vi } from "vitest";
import type { Organization } from "@/lib/rbac/organizations";
import {
	buildTrialExpiryWarningContent,
	isTrialExpiringInSevenDays,
	processTrialExpiryWarnings,
} from "./trial-expiry-notification.service";

function orgWithTrialEnd(
	daysFromNow: number,
	billingStatus: Organization["billingStatus"] = "trialing",
	id = "org_1",
): Organization {
	const end = new Date();
	end.setHours(0, 0, 0, 0);
	end.setDate(end.getDate() + daysFromNow);
	return {
		$id: id,
		name: "Acme Co",
		subscriptionTier: "starter",
		status: "trial",
		settings: { maxUsers: 10, maxDepartments: 3, features: [] },
		billingStatus,
		currentPeriodEnd: end.toISOString(),
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		createdBy: "user_1",
	};
}

describe("isTrialExpiringInSevenDays", () => {
	it("is true for a trialing org with exactly 7 days left", () => {
		expect(isTrialExpiringInSevenDays(orgWithTrialEnd(7))).toBe(true);
	});

	it("is false for 6 or 8 days left", () => {
		expect(isTrialExpiringInSevenDays(orgWithTrialEnd(6))).toBe(false);
		expect(isTrialExpiringInSevenDays(orgWithTrialEnd(8))).toBe(false);
	});

	it("is false once the org has converted to active billing", () => {
		expect(isTrialExpiringInSevenDays(orgWithTrialEnd(7, "active"))).toBe(
			false,
		);
	});

	it("is false for a canceled or non-trialing org", () => {
		expect(isTrialExpiringInSevenDays(orgWithTrialEnd(7, "canceled"))).toBe(
			false,
		);
		expect(isTrialExpiringInSevenDays(orgWithTrialEnd(7, "none"))).toBe(
			false,
		);
	});

	it("is false when currentPeriodEnd is missing", () => {
		const org = orgWithTrialEnd(7);
		org.currentPeriodEnd = undefined;
		expect(isTrialExpiringInSevenDays(org)).toBe(false);
	});
});

describe("buildTrialExpiryWarningContent", () => {
	it("sets dueAt to the trial end and includes calendar-ready metadata", () => {
		const org = orgWithTrialEnd(7);
		const content = buildTrialExpiryWarningContent(org);

		expect(content.dueAt).toBe(org.currentPeriodEnd);
		expect(content.title).toBe("Your trial ends in 7 days");
		expect(content.metadata).toMatchObject({
			organizationId: org.$id,
			organizationName: "Acme Co",
			thresholdDays: 7,
			daysRemaining: 7,
			trialEndsAt: org.currentPeriodEnd,
		});
		expect(content.message).toContain("7 days left");
		expect(content.message).toContain("Choose a plan");
	});
});

describe("processTrialExpiryWarnings recipients", () => {
	it("sends only to listed org/super admin recipients", async () => {
		const org = orgWithTrialEnd(7);
		const sendWarning = vi.fn(async () => undefined);
		const listRecipients = vi.fn(async () => [
			{ userId: "admin_1" },
			{ userId: "super_1" },
		]);

		const stats = await processTrialExpiryWarnings({
			ensureTypes: async () => undefined,
			listOrgs: async () => [org],
			loadSentKeys: async () => new Set(),
			listRecipients,
			sendWarning,
		});

		expect(listRecipients).toHaveBeenCalledWith(org.$id);
		expect(sendWarning).toHaveBeenCalledWith(org, [
			{ userId: "admin_1" },
			{ userId: "super_1" },
		]);
		expect(stats).toEqual({
			scanned: 1,
			eligible: 1,
			sent: 1,
			skipped: 0,
		});
	});

	it("skips when no org or super admins exist for the org", async () => {
		const org = orgWithTrialEnd(7);
		const sendWarning = vi.fn(async () => undefined);

		const stats = await processTrialExpiryWarnings({
			ensureTypes: async () => undefined,
			listOrgs: async () => [org],
			loadSentKeys: async () => new Set(),
			listRecipients: async () => [],
			sendWarning,
		});

		expect(sendWarning).not.toHaveBeenCalled();
		expect(stats.skipped).toBe(1);
		expect(stats.sent).toBe(0);
	});

	it("does not fall back to org.createdBy when admins are missing", async () => {
		const org = orgWithTrialEnd(7);
		org.createdBy = "creator_only";
		const sendWarning = vi.fn(async () => undefined);

		await processTrialExpiryWarnings({
			ensureTypes: async () => undefined,
			listOrgs: async () => [org],
			loadSentKeys: async () => new Set(),
			listRecipients: async () => [],
			sendWarning,
		});

		expect(sendWarning).not.toHaveBeenCalled();
	});
});
