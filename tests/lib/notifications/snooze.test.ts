import { describe, expect, it } from "vitest";
import { validateSnoozeUntil } from "@/lib/notifications/snooze";

describe("validateSnoozeUntil", () => {
	it("accepts null to clear a snooze", () => {
		expect(validateSnoozeUntil(null)).toBeNull();
	});

	it("accepts a future ISO date within one year", () => {
		const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
		expect(validateSnoozeUntil(tomorrow)).toBe(tomorrow);
	});

	it("rejects a past date", () => {
		const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
		expect(validateSnoozeUntil(yesterday)).toBeUndefined();
	});

	it("rejects a date more than one year out", () => {
		const tooFar = new Date(
			Date.now() + 400 * 24 * 60 * 60 * 1000,
		).toISOString();
		expect(validateSnoozeUntil(tooFar)).toBeUndefined();
	});

	it("rejects non-date and non-string values", () => {
		expect(validateSnoozeUntil("not-a-date")).toBeUndefined();
		expect(validateSnoozeUntil(123)).toBeUndefined();
		expect(validateSnoozeUntil(undefined)).toBeUndefined();
	});
});
