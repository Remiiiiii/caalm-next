/**
 * Pure snap math for the live-call participant strip (`RosterStrip`).
 *
 * A "snap point" is the scrollLeft at which a chip sits flush with the
 * strip's left edge. Every resting position of the strip should be one of them.
 */

/** Within this many px, two scroll offsets count as the same position. */
export const ROSTER_SNAP_EPSILON = 1;

/** Index of the snap point closest to `x`. Returns 0 for an empty list. */
export function nearestSnapIndex(points: number[], x: number): number {
	let best = 0;
	for (let i = 1; i < points.length; i++) {
		if (Math.abs(points[i] - x) < Math.abs(points[best] - x)) best = i;
	}
	return best;
}

/**
 * Extra px to add after the last chip so the strip's furthest scroll position
 * is itself a snap point. Without it, scrolling to the end would leave the
 * leftmost visible chip cut in half. Returns 0 when the strip doesn't overflow.
 */
export function rosterEndPadding(points: number[], maxScroll: number): number {
	if (maxScroll <= ROSTER_SNAP_EPSILON || points.length === 0) return 0;
	const target =
		points.find((p) => p >= maxScroll - ROSTER_SNAP_EPSILON) ??
		points[points.length - 1];
	return Math.max(0, Math.ceil(target - maxScroll));
}

/** True when `x` is (within epsilon) a resting position the strip may stop at. */
export function isOnSnapPoint(
	points: number[],
	x: number,
	maxScroll: number,
): boolean {
	return points.some(
		(p) => Math.abs(Math.min(p, maxScroll) - x) <= ROSTER_SNAP_EPSILON,
	);
}

/** scrollLeft to move to for snap index `i`, clamped to the track. */
export function snapTarget(
	points: number[],
	i: number,
	maxScroll: number,
): number {
	if (points.length === 0) return 0;
	const idx = Math.max(0, Math.min(points.length - 1, i));
	return Math.max(0, Math.min(points[idx], maxScroll));
}

/**
 * Where a click-drag should settle on release: the nearest chip, but once the
 * pointer has moved a fifth of a chip, favor the chip in the drag direction.
 */
export function dragReleaseIndex(
	points: number[],
	x: number,
	startScroll: number,
): number {
	if (points.length === 0) return 0;
	let i = nearestSnapIndex(points, x);
	const step = points.length > 1 ? points[1] - points[0] : 1;
	if (Math.abs(x - startScroll) > step * 0.2) {
		const dir = x > startScroll ? 1 : -1;
		if ((points[i] - x) * dir < 0) i += dir;
	}
	return Math.max(0, Math.min(points.length - 1, i));
}

export type RosterEdgeState = {
	overflows: boolean;
	atStart: boolean;
	atEnd: boolean;
};

/** Which edges still hide chips; drives the fades and chevrons. */
export function rosterEdgeState(
	scrollLeft: number,
	maxScroll: number,
): RosterEdgeState {
	const overflows = maxScroll > ROSTER_SNAP_EPSILON;
	return {
		overflows,
		atStart: scrollLeft <= ROSTER_SNAP_EPSILON,
		atEnd: !overflows || scrollLeft >= maxScroll - ROSTER_SNAP_EPSILON,
	};
}
