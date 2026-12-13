/**
 * Pure counting logic for the Ask CAALM Feedback dashboard. No database
 * access here on purpose — see functionality-spec.md §6 and §8. Every rule
 * below (dedup, previous-period math, reason shares, weekly gaps) mirrors
 * that spec so it can be unit-tested without Appwrite.
 */

export const FEEDBACK_REASONS = [
	{ label: "Wrong info", value: "wrong_info" },
	{ label: "Incomplete", value: "incomplete" },
	{ label: "Confusing", value: "confusing" },
	{ label: "Off-topic", value: "off_topic" },
	{ label: "Other", value: "other" },
] as const;

export type FeedbackReasonValue = (typeof FEEDBACK_REASONS)[number]["value"];

function reasonLabel(value: string): string {
	return FEEDBACK_REASONS.find((r) => r.value === value)?.label ?? value;
}

/** One audit-log row, already org/date filtered, before dedup. */
export interface RawFeedbackRow {
	userId: string;
	userName: string;
	userEmail: string;
	createdAt: string;
	rating: "up" | "down" | null;
	reasons: string[];
	comment: string;
	conversationId?: string;
	messageId?: string;
}

export interface FeedbackRating {
	userId: string;
	userName: string;
	userEmail: string;
	createdAt: string;
	rating: "up" | "down";
	reasons: string[];
	comment: string;
	conversationId?: string;
	messageId?: string;
}

/** P4: a row with no parsed rating can't be counted. Drop it. */
export function keepReadableRows(rows: RawFeedbackRow[]): FeedbackRating[] {
	return rows.filter(
		(r): r is RawFeedbackRow & { rating: "up" | "down" } => r.rating !== null,
	) as FeedbackRating[];
}

/**
 * P2 / §6 rule 3: one rating per (userId, messageId), newest wins. Rows with
 * no messageId aren't grouped — each counts on its own.
 */
export function dedupeLatestPerAnswer(
	rows: FeedbackRating[],
): FeedbackRating[] {
	const sorted = [...rows].sort((a, b) =>
		b.createdAt.localeCompare(a.createdAt),
	);
	const seen = new Set<string>();
	const kept: FeedbackRating[] = [];
	for (const row of sorted) {
		if (!row.messageId) {
			kept.push(row);
			continue;
		}
		const key = `${row.userId}:${row.messageId}`;
		if (seen.has(key)) continue;
		seen.add(key);
		kept.push(row);
	}
	return kept;
}

/** Runs keepReadableRows then dedupeLatestPerAnswer, in that order. */
export function toCountedRatings(rows: RawFeedbackRow[]): FeedbackRating[] {
	return dedupeLatestPerAnswer(keepReadableRows(rows));
}

export interface ReasonShare {
	value: string;
	label: string;
	count: number;
	share: number;
}

export function computeReasonShares(ratings: FeedbackRating[]): ReasonShare[] {
	const down = ratings.filter((r) => r.rating === "down");
	const counts = new Map<string, number>();
	for (const r of down) {
		for (const reason of r.reasons) {
			counts.set(reason, (counts.get(reason) ?? 0) + 1);
		}
	}
	const total = down.length;
	return Array.from(counts.entries())
		.map(([value, count]) => ({
			value,
			label: reasonLabel(value),
			count,
			share: total > 0 ? count / total : 0,
		}))
		.sort((a, b) => b.count - a.count);
}

export interface FeedbackChange {
	kind: "percent" | "points" | "new";
	value: number | null;
}

function percentChange(current: number, previous: number): FeedbackChange {
	if (previous === 0) return { kind: "new", value: null };
	return { kind: "percent", value: ((current - previous) / previous) * 100 };
}

export interface FeedbackSummary {
	answersRated: number;
	answersRatedChange: FeedbackChange;
	helpfulRate: number | null;
	helpfulRateChange: FeedbackChange;
	thumbsDown: number;
	topDownReason: ReasonShare | null;
	commentsCount: number;
	commentsSharePct: number;
	reasonShares: ReasonShare[];
}

/** §6: every tile's number, from the already-deduped current + previous period. */
export function computeFeedbackSummary(
	current: FeedbackRating[],
	previous: FeedbackRating[],
): FeedbackSummary {
	const up = current.filter((r) => r.rating === "up").length;
	const down = current.filter((r) => r.rating === "down").length;
	const helpfulRate = current.length > 0 ? (up / current.length) * 100 : null;

	const prevUp = previous.filter((r) => r.rating === "up").length;
	const prevDown = previous.filter((r) => r.rating === "down").length;
	const prevHelpfulRate =
		previous.length > 0 ? (prevUp / previous.length) * 100 : null;

	const reasonShares = computeReasonShares(current);
	const commentsCount = current.filter(
		(r) => r.comment.trim().length > 0,
	).length;

	const helpfulRateChange: FeedbackChange =
		previous.length === 0
			? { kind: "new", value: null }
			: {
					kind: "points",
					value: (helpfulRate ?? 0) - (prevHelpfulRate ?? 0),
				};

	return {
		answersRated: current.length,
		answersRatedChange: percentChange(current.length, previous.length),
		helpfulRate,
		helpfulRateChange,
		thumbsDown: down,
		topDownReason: reasonShares[0] ?? null,
		commentsCount,
		commentsSharePct:
			current.length > 0 ? (commentsCount / current.length) * 100 : 0,
		reasonShares,
	};
}

export interface WeeklyHelpfulPoint {
	weekStart: string;
	helpfulRate: number | null;
}

/** Monday-start calendar week key, in the given IANA time zone (UTC if omitted). */
function weekStartKey(iso: string, timeZone: string): string {
	const d = new Date(new Date(iso).toLocaleString("en-US", { timeZone }));
	const day = d.getDay();
	const diffToMonday = (day + 6) % 7;
	d.setDate(d.getDate() - diffToMonday);
	d.setHours(0, 0, 0, 0);
	return d.toISOString().slice(0, 10);
}

/** §6: helpful rate per calendar week for the last N weeks. A quiet week is a gap, not 0%. */
export function computeWeeklyHelpfulRate(
	ratings: FeedbackRating[],
	weeks = 12,
	timeZone = "UTC",
): WeeklyHelpfulPoint[] {
	const buckets = new Map<string, { up: number; total: number }>();
	for (const r of ratings) {
		const key = weekStartKey(r.createdAt, timeZone);
		const bucket = buckets.get(key) ?? { up: 0, total: 0 };
		bucket.total += 1;
		if (r.rating === "up") bucket.up += 1;
		buckets.set(key, bucket);
	}

	const now = new Date();
	const points: WeeklyHelpfulPoint[] = [];
	for (let i = weeks - 1; i >= 0; i--) {
		const d = new Date(now);
		d.setDate(d.getDate() - i * 7);
		const key = weekStartKey(d.toISOString(), timeZone);
		const bucket = buckets.get(key);
		points.push({
			weekStart: key,
			helpfulRate:
				bucket && bucket.total > 0 ? (bucket.up / bucket.total) * 100 : null,
		});
	}
	return points;
}

/** §7.4: guard against a cell opening a formula in Excel/Sheets. */
export function sanitizeCsvCell(value: string): string {
	if (/^[=+\-@]/.test(value)) return `'${value}`;
	return value;
}

export function buildFeedbackCsvRow(r: FeedbackRating): string[] {
	return [
		sanitizeCsvCell(r.createdAt),
		sanitizeCsvCell(r.userName),
		sanitizeCsvCell(r.userEmail),
		sanitizeCsvCell(r.rating),
		sanitizeCsvCell(r.reasons.map(reasonLabel).join(";")),
		sanitizeCsvCell(r.comment),
		sanitizeCsvCell(r.conversationId ?? ""),
		sanitizeCsvCell(r.messageId ?? ""),
	];
}
