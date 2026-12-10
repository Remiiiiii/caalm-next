import { describe, expect, it } from "vitest";
import type { Organization } from "@/lib/rbac/organizations";
import { isTrialExpiringInSevenDays } from "./trial-expiry-notification.service";

function orgWithTrialEnd(
	daysFromNow: number,
	billingStatus: Organization["billingStatus"] = "trialing",
): Organization {
	const end = new Date();
	end.setHours(0, 0, 0, 0);
	end.setDate(end.getDate() + daysFromNow);
	return {
		$id: "org_1",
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
