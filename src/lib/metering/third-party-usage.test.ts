import { beforeEach, describe, expect, it, vi } from "vitest";

const createRow = vi.fn();

vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({ tablesDB: { createRow } }),
}));

import {
	creditsFor,
	THIRD_PARTY_RATES,
} from "@/lib/metering/third-party-usage";
import { recordThirdPartyUsage } from "@/lib/metering/third-party-usage.server";

describe("creditsFor", () => {
	it("multiplies raw units by the provider's credit rate", () => {
		expect(creditsFor("anthropic", 1000)).toBeCloseTo(3, 5);
		expect(creditsFor("twilio", 1)).toBeCloseTo(7.9, 5);
	});

	it("is zero for a free-tier provider", () => {
		expect(creditsFor("openweather", 500)).toBe(0);
	});

	it("has a rate entry for every provider it declares", () => {
		for (const provider of Object.keys(THIRD_PARTY_RATES)) {
			expect(
				THIRD_PARTY_RATES[provider as keyof typeof THIRD_PARTY_RATES],
			).toBeDefined();
		}
	});
});

describe("recordThirdPartyUsage", () => {
	beforeEach(() => {
		createRow.mockReset();
		createRow.mockResolvedValue({});
	});

	it("persists the event with converted credits", async () => {
		const event = await recordThirdPartyUsage("org_1", "anthropic", 2000, {
			model: "claude-sonnet-5-5",
		});

		expect(event.credits).toBeCloseTo(6, 5);
		expect(createRow).toHaveBeenCalledTimes(1);
		const [{ data }] = createRow.mock.calls[0];
		expect(data).toMatchObject({
			orgId: "org_1",
			provider: "anthropic",
			unitType: "tokens",
			units: 2000,
			credits: 6,
		});
	});

	it("swallows persistence errors and still returns the computed event", async () => {
		createRow.mockRejectedValueOnce(new Error("boom"));

		const event = await recordThirdPartyUsage("org_1", "twilio", 1);

		expect(event.credits).toBeCloseTo(7.9, 5);
	});
});
