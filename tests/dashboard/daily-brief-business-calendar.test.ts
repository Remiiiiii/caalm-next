import { describe, expect, it } from "vitest";
import {
	briefDayKey,
	formatDateKey,
	isUSBusinessDay,
	listRecentBusinessDayKeys,
	parseDateKey,
} from "@/lib/dashboard/daily-brief/business-calendar";

describe("daily brief business calendar", () => {
	it("treats Saturday as the previous Friday brief day", () => {
		const saturday = parseDateKey("2025-12-13");
		expect(saturday.getDay()).toBe(6);
		expect(briefDayKey(saturday, "America/New_York")).toBe("2025-12-12");
	});

	it("keeps Tuesday on itself when it is a business day", () => {
		const tuesday = parseDateKey("2025-12-16");
		expect(isUSBusinessDay(tuesday)).toBe(true);
		expect(briefDayKey(tuesday, "America/New_York")).toBe("2025-12-16");
	});

	it("lists five recent business days", () => {
		const keys = listRecentBusinessDayKeys("2025-12-16", 5);
		expect(keys).toHaveLength(5);
		for (const key of keys) {
			expect(isUSBusinessDay(parseDateKey(key))).toBe(true);
		}
		expect(keys[0]).toBe(formatDateKey(parseDateKey("2025-12-16")));
	});
});