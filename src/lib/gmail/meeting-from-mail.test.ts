import { describe, expect, it } from "vitest";
import {
	formatMeetingClock,
	formatMeetingComposeRange,
} from "./meeting-from-mail";

describe("formatMeetingClock", () => {
	it("formats noon and midnight", () => {
		expect(formatMeetingClock("00:00")).toBe("12:00 AM");
		expect(formatMeetingClock("12:00")).toBe("12:00 PM");
	});

	it("formats afternoon half-hours", () => {
		expect(formatMeetingClock("14:30")).toBe("2:30 PM");
	});
});

describe("formatMeetingComposeRange", () => {
	it("uses weekday + mm/dd/yyyy + 12h range", () => {
		// 2026-03-17 is a Tuesday
		expect(
			formatMeetingComposeRange({
				startDate: "2026-03-17",
				startTime: "14:00",
				endTime: "14:30",
			}),
		).toBe("Tue 03/17/2026 2:00 PM - 2:30 PM");
	});
});
