import CacheManager from "@/lib/services/cache-manager";
import * as cache from "@/lib/services/redis-cache";
import { getOrganizationTimezone } from "@/lib/timezone/org";
import { type GenerateDailyBriefDeps, generateDailyBrief } from "./generate";
import { secondsUntilNextLocalMidnight } from "./time";
import type { DailyBrief, DailyBriefPriority } from "./types";

function cacheKey(orgId: string, division: string): string {
	return `dashboard:daily-brief:${orgId}:${division}`;
}

export interface DailyBriefCacheDeps extends GenerateDailyBriefDeps {
	now?: Date;
}

/**
 * The once-per-day cache: generated lazily on first read of the calendar
 * day (in the org's own timezone), then reused for every page load until
 * local midnight, per the "generated once per day, not recomputed per
 * request" requirement. No cron needed — same lazy-cache shape as
 * /api/dashboard/department.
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
		() => generateDailyBrief(division, deps),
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
