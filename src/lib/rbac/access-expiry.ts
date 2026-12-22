/**
 * Temporary (just-in-time) access: pure helpers for role and group expiry.
 * An assignment with no expiresAt is permanent. One with a past expiresAt
 * grants nothing, even before the cleanup job deletes the row.
 */

/** Longest temporary grant an admin can set from the UI or API. */
export const MAX_TEMPORARY_ACCESS_DAYS = 365;

const DAY_MS = 24 * 60 * 60 * 1000;

function toTime(value: string | Date | null | undefined): number | null {
	if (value === null || value === undefined || value === "") return null;
	const time = value instanceof Date ? value.getTime() : Date.parse(value);
	return Number.isFinite(time) ? time : null;
}

/** True while the assignment still grants access. */
export function isAssignmentActive(
	expiresAt: string | Date | null | undefined,
	now: Date = new Date(),
): boolean {
	const time = toTime(expiresAt);
	if (time === null) {
		// Unparseable non-empty values fail closed so a typo never grants forever.
		return expiresAt === null || expiresAt === undefined || expiresAt === "";
	}
	return time > now.getTime();
}

export type ExpiresAtParseResult =
	| { ok: true; value: string | null }
	| { ok: false; error: string };

/**
 * Validate an expiry from a request body. null, undefined, or "" mean
 * permanent access. Anything else must be a future date within the limit.
 */
export function parseExpiresAtInput(
	raw: unknown,
	now: Date = new Date(),
): ExpiresAtParseResult {
	if (raw === null || raw === undefined || raw === "") {
		return { ok: true, value: null };
	}
	if (typeof raw !== "string" && !(raw instanceof Date)) {
		return { ok: false, error: "Choose a valid end date for this access." };
	}
	const time = toTime(raw);
	if (time === null) {
		return { ok: false, error: "Choose a valid end date for this access." };
	}
	if (time <= now.getTime()) {
		return { ok: false, error: "The end date must be in the future." };
	}
	if (time - now.getTime() > MAX_TEMPORARY_ACCESS_DAYS * DAY_MS) {
		return {
			ok: false,
			error: `Temporary access can last at most ${MAX_TEMPORARY_ACCESS_DAYS} days.`,
		};
	}
	return { ok: true, value: new Date(time).toISOString() };
}

/**
 * Seconds until the first future expiry in the list, or null when nothing
 * expires. Used to keep permission caches from outliving temporary access.
 */
export function secondsUntilEarliestExpiry(
	expiries: Iterable<string | null | undefined>,
	now: Date = new Date(),
): number | null {
	let earliest: number | null = null;
	for (const value of expiries) {
		const time = toTime(value);
		if (time === null || time <= now.getTime()) continue;
		if (earliest === null || time < earliest) earliest = time;
	}
	if (earliest === null) return null;
	return Math.max(1, Math.ceil((earliest - now.getTime()) / 1000));
}

/** The later of two expiries, where null (permanent) beats any date. */
export function laterExpiry(
	a: string | null | undefined,
	b: string | null | undefined,
): string | null {
	const ta = toTime(a);
	const tb = toTime(b);
	if (ta === null || tb === null) return null;
	return ta >= tb ? (a as string) : (b as string);
}
