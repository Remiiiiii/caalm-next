import { describe, expect, it } from "vitest";
import { resolveCalendarDueAt } from "@/lib/notifications/calendarDueAt";

describe("resolveCalendarDueAt", () => {
	it("prefers the dueAt column", () => {
		expect(
			resolveCalendarDueAt({
				dueAt: "2026-12-17T00:00:00.000Z",
				message: "ends on January 1, 2027",
			}),
		).toBe("2026-12-17T00:00:00.000Z");
	});

	it("reads trialEndsAt from metadata when dueAt is missing", () => {
		expect(
			resolveCalendarDueAt({
				metadata: JSON.stringify({
					trialEndsAt: "2026-12-17T12:00:00.000Z",
				}),
			}),
		).toBe("2026-12-17T12:00:00.000Z");
	});

	it("parses legacy trial copy that only named the end date in the message", () => {
		const iso = resolveCalendarDueAt({
			message:
				"Test Organization's trial ends on December 17, 2026. Choose a plan to keep access without interruption.",
			metadata: JSON.stringify({
				organizationId: "default_organization",
				thresholdDays: 7,
			}),
		});
		expect(iso).toBeTruthy();
		expect(new Date(iso!).getFullYear()).toBe(2026);
		expect(new Date(iso!).getMonth()).toBe(11);
		expect(new Date(iso!).getDate()).toBe(17);
	});

	it("parses weekday-prefixed end dates", () => {
		const iso = resolveCalendarDueAt({
			message:
				"Acme's trial ends on Wednesday, December 17, 2026 (7 days left).",
		});
		expect(iso).toBeTruthy();
		expect(new Date(iso!).getDate()).toBe(17);
	});

	it("returns null when nothing usable is present", () => {
		expect(
			resolveCalendarDueAt({
				message: "Something happened in the app.",
				metadata: JSON.stringify({ organizationId: "x" }),
			}),
		).toBeNull();
	});
});
