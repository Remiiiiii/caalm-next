import { describe, expect, it } from "vitest";
import { snoozePresetOptions } from "@/lib/notifications/snoozePresets";

const TZ = "America/New_York";

describe("snoozePresetOptions", () => {
	it("always offers later today, tomorrow and next week in the future", () => {
		const now = new Date("2026-06-15T15:00:00Z"); // Monday
		const options = snoozePresetOptions(now, TZ);
		const keys = options.map((o) => o.key);
		expect(keys).toEqual(["later_today", "tomorrow", "next_week"]);
		for (const option of options) {
			expect(option.date.getTime()).toBeGreaterThan(now.getTime());
		}
	});

	it("only offers the day-before-due preset when due more than 2 days out", () => {
		const now = new Date("2026-06-15T15:00:00Z");
		const soonDue = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
		const farDue = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);

		expect(
			snoozePresetOptions(now, TZ, soonDue).some(
				(o) => o.key === "day_before_due",
			),
		).toBe(false);
		expect(
			snoozePresetOptions(now, TZ, farDue).some(
				(o) => o.key === "day_before_due",
			),
		).toBe(true);
	});

	it("never offers a preset that would land in the past", () => {
		// Late in the day so "later today" (+3h) would roll past midnight —
		// still must stay in the future, never crash or return a past date.
		const lateNight = new Date("2026-06-15T23:30:00-04:00");
		const options = snoozePresetOptions(lateNight, TZ);
		for (const option of options) {
			expect(option.date.getTime()).toBeGreaterThan(lateNight.getTime());
		}
	});
});
