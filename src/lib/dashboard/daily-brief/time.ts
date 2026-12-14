/**
 * Seconds from `now` until the next local midnight in `timeZone`. Used as the
 * daily brief's cache TTL so it's generated once per calendar day (in the
 * org's own timezone) and reused across page loads that day, instead of
 * recomputed per request.
 */
export function secondsUntilNextLocalMidnight(
	now: Date,
	timeZone: string,
): number {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	}).formatToParts(now);

	const get = (type: string) =>
		Number(parts.find((p) => p.type === type)?.value ?? "0");

	const hour = get("hour") % 24; // Intl can report 24 for midnight
	const minute = get("minute");
	const second = get("second");

	const secondsSinceLocalMidnight = hour * 3600 + minute * 60 + second;
	const remaining = 86400 - secondsSinceLocalMidnight;

	// Clamp defensively: never return 0 (would disable caching) or more than a day.
	return Math.min(86400, Math.max(60, remaining));
}

/** `now`'s calendar date in `timeZone`, as "YYYY-MM-DD" — the history key for one day's brief. */
export function localDateKey(now: Date, timeZone: string): string {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(now);
	const get = (type: string) =>
		parts.find((p) => p.type === type)?.value ?? "00";
	return `${get("year")}-${get("month")}-${get("day")}`;
}
