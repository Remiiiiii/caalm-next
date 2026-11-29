import { describe, expect, it } from "vitest";
import {
	dragReleaseIndex,
	isOnSnapPoint,
	nearestSnapIndex,
	rosterEdgeState,
	rosterEndPadding,
	snapTarget,
} from "./roster-scroll";

// Seven 96px chips with an 8px gap → a snap point every 104px.
const points = [0, 104, 208, 312, 416, 520, 624];

describe("nearestSnapIndex", () => {
	it("picks the closest chip", () => {
		expect(nearestSnapIndex(points, 0)).toBe(0);
		expect(nearestSnapIndex(points, 50)).toBe(0);
		expect(nearestSnapIndex(points, 60)).toBe(1);
		expect(nearestSnapIndex(points, 700)).toBe(6);
	});
	it("returns 0 for no chips", () => {
		expect(nearestSnapIndex([], 40)).toBe(0);
	});
});

describe("rosterEndPadding", () => {
	it("pads the track so the last stop is a chip edge", () => {
		// Track ends 30px past a chip edge → needs 74px to reach the next one.
		expect(rosterEndPadding(points, 342)).toBe(74);
	});
	it("adds nothing when the end already lines up", () => {
		expect(rosterEndPadding(points, 416)).toBe(0);
	});
	it("adds nothing when the strip doesn't overflow", () => {
		expect(rosterEndPadding(points, 0)).toBe(0);
		expect(rosterEndPadding([], 300)).toBe(0);
	});
});

describe("isOnSnapPoint", () => {
	it("accepts chip edges and rejects mid-chip offsets", () => {
		expect(isOnSnapPoint(points, 208, 624)).toBe(true);
		expect(isOnSnapPoint(points, 208.6, 624)).toBe(true);
		expect(isOnSnapPoint(points, 250, 624)).toBe(false);
	});
	it("treats the clamped end of the track as a resting position", () => {
		expect(isOnSnapPoint(points, 500, 500)).toBe(true);
	});
});

describe("snapTarget", () => {
	it("clamps the index and the offset", () => {
		expect(snapTarget(points, -1, 624)).toBe(0);
		expect(snapTarget(points, 99, 624)).toBe(624);
		expect(snapTarget(points, 6, 520)).toBe(520);
		expect(snapTarget([], 2, 300)).toBe(0);
	});
});

describe("dragReleaseIndex", () => {
	it("settles on the nearest chip after a tiny drag", () => {
		expect(dragReleaseIndex(points, 110, 104)).toBe(1);
	});
	it("follows the drag direction past a fifth of a chip", () => {
		// Dragged right from chip 1 to 140: nearest is 1, but direction wins.
		expect(dragReleaseIndex(points, 140, 104)).toBe(2);
		// Dragged left from chip 3 to 280: nearest is 3, direction wins.
		expect(dragReleaseIndex(points, 280, 312)).toBe(2);
	});
	it("never leaves the track", () => {
		expect(dragReleaseIndex(points, 640, 600)).toBe(6);
		expect(dragReleaseIndex(points, 0, 40)).toBe(0);
	});
});

describe("rosterEdgeState", () => {
	it("at rest: overflowing, at start, not at end", () => {
		expect(rosterEdgeState(0, 400)).toEqual({
			overflows: true,
			atStart: true,
			atEnd: false,
		});
	});
	it("scrolled to the end", () => {
		expect(rosterEdgeState(400, 400)).toMatchObject({
			atStart: false,
			atEnd: true,
		});
	});
	it("no overflow counts as both ends", () => {
		expect(rosterEdgeState(0, 0)).toEqual({
			overflows: false,
			atStart: true,
			atEnd: true,
		});
	});
});
