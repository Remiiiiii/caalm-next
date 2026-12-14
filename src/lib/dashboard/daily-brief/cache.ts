import CacheManager from "@/lib/services/cache-manager";
import * as cache from "@/lib/services/redis-cache";
import { getOrganizationTimezone } from "@/lib/timezone/org";
import { type GenerateDailyBriefDeps, generateDailyBrief } from "./generate";
import { localDateKey, secondsUntilNextLocalMidnight } from "./time";
import type {
	DailyBrief,
	DailyBriefHistoryEntry,
	DailyBriefPriority,
} from "./types";

/**
 * Bump this whenever DailyBrief or DailyBriefHistoryEntry's shape changes.
 * Without it, a brief cached under the old shape (e.g. missing `stats`
 * after that field was added) keeps being served as-is until its TTL
 * expires, and the UI crashes reading a field that was never there.
 */
const SCHEMA_VERSION = "v2";

function cacheKey(orgId: string, division: string): string {
	return `dashboard:daily-brief:${SCHEMA_VERSION}:${orgId}:${division}`;
}

function historyKey(orgId: string, division: string): string {
	return `dashboard:daily-brief:history:${SCHEMA_VERSION}:${orgId}:${division}`;
}

/** Keep two weeks of "Morning briefs" history — plenty for the dropdown list. */
const HISTORY_MAX_ENTRIES = 14;
/** Outlives the per-day brief cache; it's an append-only log, not a same-day cache. */
const HISTORY_TTL_SECONDS = 60 * 60 * 24 * 45;

/** Idempotent — a day already at the front of the list is left alone. */
async function appendDailyBriefHistory(
	orgId: string,
	division: string,
	entry: DailyBriefHistoryEntry,
): Promise<void> {
	const key = historyKey(orgId, division);
	const existing = (await cache.get<DailyBriefHistoryEntry[]>(key)) ?? [];
	if (existing[0]?.date === entry.date) return;
	const next = [entry, ...existing].slice(0, HISTORY_MAX_ENTRIES);
	await cache.set(key, next, HISTORY_TTL_SECONDS);
}

/** Most recent first, today included once at least one brief has been generated today. */
export async function getDailyBriefHistory(
	orgId: string,
	division: string,
): Promise<DailyBriefHistoryEntry[]> {
	const key = historyKey(orgId, division);
	return (await cache.get<DailyBriefHistoryEntry[]>(key)) ?? [];
}

export interface DailyBriefCacheDeps extends GenerateDailyBriefDeps {
	now?: Date;
}

/**
 * The once-per-day cache: generated lazily on first read of the calendar
 * day (in the org's own timezone), then reused for every page load until
 * local midnight, per the "generated once per day, not recomputed per
 * request" requirement. No cron needed — same lazy-cache shape as
 * /api/dashboard/department. Also records today's summary into the
 * "Morning briefs" history log the first time it's generated each day.
 */
export async function getOrGenerateDailyBrief(
	orgId: string,
	division: string,
	deps: DailyBriefCacheDeps = {},
): Promise<DailyBrief> {
	const now = deps.now ?? new Date();
	const timeZone = await getOrganizationTimezone(orgId);
	const ttl = secondsUntilNextLocalMidnight(now, timeZone);
	const key = cacheKey(orgId, division);

	return CacheManager.withCache(
		"dashboard/daily-brief",
		key,
		async () => {
			const brief = await generateDailyBrief(division, orgId, deps);
			await appendDailyBriefHistory(orgId, division, {
				date: localDateKey(now, timeZone),
				summary: brief.summary,
				complianceScore: brief.stats.complianceScore,
			});
			const history = await getDailyBriefHistory(orgId, division);
			return { ...brief, history };
		},
		ttl,
	);
}

/** Reads today's cached brief without generating one. Null if nothing is cached yet. */
export async function getCachedDailyBrief(
	orgId: string,
	division: string,
): Promise<DailyBrief | null> {
	return cache.get<DailyBrief>(cacheKey(orgId, division));
}

/**
 * Patches one priority in the cached brief in place, so an approve/resolve
 * action updates the Daily Brief immediately instead of waiting for the next
 * day's regeneration. Returns null when there's no cached brief yet for
 * today (the caller should treat that as "nothing to update").
 */
export async function patchCachedDailyBriefItem(
	orgId: string,
	division: string,
	itemId: string,
	patch: Partial<DailyBriefPriority>,
	now: Date = new Date(),
): Promise<DailyBrief | null> {
	const key = cacheKey(orgId, division);
	const current = await cache.get<DailyBrief>(key);
	if (!current) return null;

	let matched = false;
	const priorities = current.priorities.map((p) => {
		if (p.id !== itemId) return p;
		matched = true;
		return { ...p, ...patch };
	});
	if (!matched) return null;

	const updated: DailyBrief = { ...current, priorities };
	const timeZone = await getOrganizationTimezone(orgId);
	const ttl = secondsUntilNextLocalMidnight(now, timeZone);
	await cache.set(key, updated, ttl);
	return updated;
}

export { cacheKey as dailyBriefCacheKey };
