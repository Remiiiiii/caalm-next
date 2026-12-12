/**
 * Pick the date the notification detail calendar should highlight.
 * Prefer the stored dueAt column, then common metadata keys, then a date
 * spelled out in the message (legacy trial notices only stamped the date in copy).
 */

function parseMetadata(
	raw?: string | Record<string, unknown> | null,
): Record<string, unknown> | null {
	if (!raw) return null;
	if (typeof raw === "object" && !Array.isArray(raw)) return raw;
	if (typeof raw !== "string") return null;
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return null;
		}
		return parsed as Record<string, unknown>;
	} catch {
		return null;
	}
}

function asValidIso(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	const ms = new Date(trimmed).getTime();
	if (Number.isNaN(ms)) return null;
	return trimmed;
}

/** "… ends on December 17, 2026" or "… ends on Friday, December 17, 2026". */
function dateFromEndsOnCopy(text?: string | null): string | null {
	if (!text) return null;
	const match = text.match(
		/\bends on\s+((?:[A-Za-z]+,\s+)?[A-Za-z]+\s+\d{1,2},\s+\d{4})/i,
	);
	if (!match?.[1]) return null;
	const parsed = new Date(match[1]);
	if (Number.isNaN(parsed.getTime())) return null;
	return parsed.toISOString();
}

export function resolveCalendarDueAt(input: {
	dueAt?: string | null;
	metadata?: string | Record<string, unknown> | null;
	message?: string | null;
	title?: string | null;
}): string | null {
	const fromColumn = asValidIso(input.dueAt);
	if (fromColumn) return fromColumn;

	const meta = parseMetadata(input.metadata);
	if (meta) {
		for (const key of [
			"trialEndsAt",
			"dueAt",
			"expiryDate",
			"dueDate",
			"endDate",
		] as const) {
			const fromMeta = asValidIso(meta[key]);
			if (fromMeta) return fromMeta;
		}
	}

	return (
		dateFromEndsOnCopy(input.message) || dateFromEndsOnCopy(input.title)
	);
}
