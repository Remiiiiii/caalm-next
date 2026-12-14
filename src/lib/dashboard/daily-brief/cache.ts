import CacheManager from "@/lib/services/cache-manager";
import * as cache from "@/lib/services/redis-cache";
import { getOrganizationTimezone } from "@/lib/timezone/org";
import type { DepartmentRecentActivityItem } from "@/lib/dashboard/department-dashboard.types";
import {
	findResolution,
	formatRelativeTime,
} from "./build-priorities";
import { type GenerateDailyBriefDeps, generateDailyBrief } from "./generate";
import { briefDayKey, workCalendarContext } from "./business-calendar";
import { secondsUntilNextLocalMidnight } from "./time";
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
const SCHEMA_VERSION = "v4";

interface IncompleteSnapshot {
	date: string;
	ids: string[];
}

function cacheKey(
	orgId: string,
	division: string,
	dayKey: string,
): string {
	return `dashboard:daily-brief:${SCHEMA_VERSION}:${orgId}:${division}:${dayKey}`;
}

async function activeBriefCacheKey(
	orgId: string,
	division: string,
	now: Date,
): Promise<{ key: string; dayKey: string; timeZone: string }> {
	const timeZone = await getOrganizationTimezone(orgId);
	const dayKey = briefDayKey(now, timeZone);
	return { key: cacheKey(orgId, division, dayKey), dayKey, timeZone };
}

function historyKey(orgId: string, division: string): string {
	return `dashboard:daily-brief:history:${SCHEMA_VERSION}:${orgId}:${division}`;
}

function incompleteKey(orgId: string, division: string): string {
	return `dashboard:daily-brief:incomplete:${SCHEMA_VERSION}:${orgId}:${division}`;
}

async function applyRolloverAndSnapshot(
	brief: DailyBrief,
	orgId: string,
	division: string,
	todayKey: string,
): Promise<DailyBrief> {
	const key = incompleteKey(orgId, division);
	const snapshot = await cache.get<IncompleteSnapshot>(key);
	const rolledIds =
		snapshot && snapshot.date !== todayKey ? new Set(snapshot.ids) : null;

	const priorities = brief.priorities.map((p) => {
		if (p.status !== "OPEN" || !rolledIds?.has(p.id)) return p;
		return { ...p, rolledOverFromDate: snapshot?.date ?? null };
	});

	const openIds = priorities.filter((p) => p.status === "OPEN").map((p) => p.id);
	await cache.set(key, { date: todayKey, ids: openIds }, HISTORY_TTL_SECONDS);

	return {
		...brief,
		priorities,
		workCalendar: brief.workCalendar,
	};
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
	const { key, dayKey, timeZone } = await activeBriefCacheKey(
		orgId,
		division,
		now,
	);
	const ttl = secondsUntilNextLocalMidnight(now, timeZone);

	return CacheManager.withCache(
		"dashboard/daily-brief",
		key,
		async () => {
			const brief = await generateDailyBrief(division, orgId, deps);
			await appendDailyBriefHistory(orgId, division, {
				date: dayKey,
				summary: brief.summary,
				complianceScore: brief.stats.complianceScore,
			});
			const history = await getDailyBriefHistory(orgId, division);
			const withHistory = {
				...brief,
				history,
				workCalendar: workCalendarContext(now, timeZone),
			};
			return applyRolloverAndSnapshot(
				withHistory,
				orgId,
				division,
				dayKey,
			);
		},
		ttl,
	);
}

/** Reads today's cached brief without generating one. Null if nothing is cached yet. */
export async function getCachedDailyBrief(
	orgId: string,
	division: string,
	now: Date = new Date(),
): Promise<DailyBrief | null> {
	const { key, timeZone } = await activeBriefCacheKey(orgId, division, now);
	const stored = await cache.get<DailyBrief>(key);
	if (!stored) return null;
	return {
		...stored,
		workCalendar: workCalendarContext(now, timeZone),
	};
}

/**
 * Patches one priority in the cached brief in place, so an approve/resolve
 * action updates the Daily Brief immediately instead of waiting for the next
 * day's regeneration. Returns null when there's no cached brief yet for
 * today (the caller should treat that as "nothing to update").
 */
/** Marks priorities resolved when recent activity shows a completed decision. */
export async function reconcileCachedDailyBriefFromActivity(
	orgId: string,
	division: string,
	recentActivity: DepartmentRecentActivityItem[],
	now: Date = new Date(),
): Promise<DailyBrief | null> {
	const { key, timeZone } = await activeBriefCacheKey(orgId, division, now);
	const current = await cache.get<DailyBrief>(key);
	if (!current) return null;

	let changed = false;
	const priorities = current.priorities.map((p) => {
		if (p.status === "RESOLVED") return p;
		const resolution = findResolution(p.title, recentActivity);
		if (!resolution) return p;
		changed = true;
		return {
			...p,
			status: "RESOLVED" as const,
			resolvedAt: resolution.resolvedAt,
			resolvedVia: resolution.resolvedVia,
			resolvedAgoLabel: formatRelativeTime(now, resolution.resolvedAt),
			actions: [],
		};
	});
	if (!changed) {
		return {
			...current,
			workCalendar: workCalendarContext(now, timeZone),
		};
	}

	const updated: DailyBrief = {
		...current,
		priorities,
		workCalendar: workCalendarContext(now, timeZone),
	};
	const ttl = secondsUntilNextLocalMidnight(now, timeZone);
	await cache.set(key, updated, ttl);
	return updated;
}

export async function patchCachedDailyBriefItem(
	orgId: string,
	division: string,
	itemId: string,
	patch: Partial<DailyBriefPriority>,
	now: Date = new Date(),
): Promise<DailyBrief | null> {
	const { key, timeZone } = await activeBriefCacheKey(orgId, division, now);
	const current = await cache.get<DailyBrief>(key);
	if (!current) return null;

	let matched = false;
	const priorities = current.priorities.map((p) => {
		if (p.id !== itemId) return p;
		matched = true;
		return { ...p, ...patch };
	});
	if (!matched) return null;

	const updated: DailyBrief = {
		...current,
		priorities,
		workCalendar: workCalendarContext(now, timeZone),
	};
	const ttl = secondsUntilNextLocalMidnight(now, timeZone);
	await cache.set(key, updated, ttl);
	return updated;
}

export { cacheKey as dailyBriefCacheKey };
