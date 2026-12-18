const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * Validates a PATCH/bulk snoozeUntil value (spec §7.3): must be a future ISO
 * date within one year, or null to clear the snooze.
 * Returns the validated value, or undefined if invalid.
 */
export function validateSnoozeUntil(value: unknown): string | null | undefined {
	if (value === null) return null;
	if (typeof value !== "string") return undefined;
	const time = new Date(value).getTime();
	if (Number.isNaN(time)) return undefined;
	const now = Date.now();
	if (time <= now || time > now + ONE_YEAR_MS) return undefined;
	return value;
}
