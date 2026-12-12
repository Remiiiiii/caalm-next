import { describe, expect, it } from "vitest";
import { thresholdsNewlyCrossed } from "./ai-usage-threshold.service";

describe("thresholdsNewlyCrossed", () => {
	it("returns 50 when usage crosses half the limit for the first time", () => {
		expect(thresholdsNewlyCrossed(49, 50, 100)).toEqual([50]);
	});

	it("returns nothing when still below every threshold", () => {
		expect(thresholdsNewlyCrossed(10, 11, 100)).toEqual([]);
	});

	it("returns nothing when a threshold was already crossed before this call", () => {
		expect(thresholdsNewlyCrossed(60, 61, 100)).toEqual([]);
	});

	it("returns every threshold a single jump crosses at once", () => {
		expect(thresholdsNewlyCrossed(10, 100, 100)).toEqual([50, 75, 100]);
	});

	it("returns 100 exactly at the limit", () => {
		expect(thresholdsNewlyCrossed(99, 100, 100)).toEqual([100]);
	});

	it("rounds the required count up for limits that don't divide evenly", () => {
		// 50% of 3 = 1.5 -> requires 2 extractions used to count as crossed
		expect(thresholdsNewlyCrossed(1, 2, 3)).toEqual([50]);
		expect(thresholdsNewlyCrossed(0, 1, 3)).toEqual([]);
	});

	it("never fires for an unlimited (Infinity) plan", () => {
		expect(thresholdsNewlyCrossed(0, 1000, Number.POSITIVE_INFINITY)).toEqual(
			[],
		);
	});

	it("never fires for a zero or invalid limit", () => {
		expect(thresholdsNewlyCrossed(0, 1, 0)).toEqual([]);
		expect(thresholdsNewlyCrossed(0, 1, Number.NaN)).toEqual([]);
	});
});
