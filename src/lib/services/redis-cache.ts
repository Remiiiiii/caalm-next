/**
 * Redis cache service for Next.js application
 * Supports both Vercel KV and ioredis for flexibility
 */

import "server-only";

import { kv } from "@vercel/kv";
import type Redis from "ioredis";
import redis from "../redis-client";
import { recordCacheHit, recordCacheMiss } from "./cache-metrics";

// Check if Redis is available
const isRedisAvailable = !!(
	process.env.KV_REST_API_URL || process.env.REDIS_URL
);

// Prefer Layerbase (REDIS_URL / ioredis) over Vercel KV. When both env vars
// are set, KV was winning and kept hitting an exhausted Upstash request quota.
const useStandardRedis = !!process.env.REDIS_URL;
const useVercelKV = !!process.env.KV_REST_API_URL && !useStandardRedis;

/**
 * Redis cache interface
 */
interface CacheService {
	get<T>(key: string): Promise<T | null>;
	set(key: string, value: any, ttl?: number): Promise<void>;
	del(key: string): Promise<void>;
	exists(key: string): Promise<boolean>;
	clear(pattern: string): Promise<void>;
}

/**
 * In-memory cache fallback for development
 */
class InMemoryCache implements CacheService {
	private cache: Map<string, { value: any; expiry: number }> = new Map();

	async get<T>(key: string): Promise<T | null> {
		const item = this.cache.get(key);
		if (!item) return null;

		// Check if expired
		if (Date.now() > item.expiry) {
			this.cache.delete(key);
			return null;
		}

		return item.value as T;
	}

	async set(key: string, value: any, ttl: number = 300): Promise<void> {
		const expiry = Date.now() + ttl * 1000;
		this.cache.set(key, { value, expiry });
	}

	async del(key: string): Promise<void> {
		this.cache.delete(key);
	}

	async exists(key: string): Promise<boolean> {
		return this.cache.has(key);
	}

	async clear(pattern: string): Promise<void> {
		const regex = new RegExp(pattern);
		for (const key of this.cache.keys()) {
			if (regex.test(key)) {
				this.cache.delete(key);
			}
		}
	}
}

/**
 * Vercel KV implementation
 */
class VercelKVCache implements CacheService {
	async get<T>(key: string): Promise<T | null> {
		try {
			const value = await kv.get<T>(key);
			return value;
		} catch (error) {
			console.error("Redis GET error:", error);
			return null;
		}
	}

	async set(key: string, value: any, ttl: number = 300): Promise<void> {
		try {
			await kv.set(key, value, { ex: ttl });
		} catch (error) {
			console.error("Redis SET error:", error);
		}
	}

	async del(key: string): Promise<void> {
		try {
			await kv.del(key);
		} catch (error) {
			console.error("Redis DEL error:", error);
		}
	}

	async exists(key: string): Promise<boolean> {
		try {
			const result = await kv.exists(key);
			return result === 1;
		} catch (error) {
			console.error("Redis EXISTS error:", error);
			return false;
		}
	}

	async clear(_pattern: string): Promise<void> {
		try {
			// Vercel KV doesn't support pattern deletion directly
			// This would require scanning all keys, which is not efficient
			// Consider using a namespace pattern instead
			console.warn("Pattern deletion not fully supported in Vercel KV");
		} catch (error) {
			console.error("Redis CLEAR error:", error);
		}
	}
}

/**
 * Turn a clear() pattern into a Redis SCAN glob. "^prefix..." regexes scan by
 * their literal prefix and return the regex for exact filtering; anything
 * else is treated as a glob already.
 */
export function toRedisScan(pattern: string): {
	glob: string;
	regex: RegExp | null;
} {
	if (!pattern.startsWith("^")) return { glob: pattern, regex: null };
	let prefix = "";
	for (let i = 1; i < pattern.length; i++) {
		const ch = pattern[i];
		if (ch === "\\" && i + 1 < pattern.length) {
			prefix += pattern[++i];
			continue;
		}
		if (".*+?()[]{}|$".includes(ch)) break;
		prefix += ch;
	}
	const escaped = prefix.replace(/[*?[\]\\]/g, (c) => `\\${c}`);
	return { glob: `${escaped}*`, regex: new RegExp(pattern) };
}

/**
 * Standard Redis implementation using ioredis
 * Uses shared Layerbase Redis client
 */
class StandardRedisCache implements CacheService {
	private client: Redis;

	constructor() {
		// Use shared Layerbase Redis client
		this.client = redis;
	}

	async get<T>(key: string): Promise<T | null> {
		try {
			const value = await this.client.get(key);
			if (value === null) return null;
			return JSON.parse(value) as T;
		} catch (error) {
			console.error("Redis GET error:", error);
			return null;
		}
	}

	async set(key: string, value: any, ttl: number = 300): Promise<void> {
		try {
			const serialized = JSON.stringify(value);
			await this.client.setex(key, ttl, serialized);
		} catch (error) {
			console.error("Redis SET error:", error);
		}
	}

	async del(key: string): Promise<void> {
		try {
			await this.client.del(key);
		} catch (error) {
			console.error("Redis DEL error:", error);
		}
	}

	async exists(key: string): Promise<boolean> {
		try {
			const result = await this.client.exists(key);
			return result === 1;
		} catch (error) {
			console.error("Redis EXISTS error:", error);
			return false;
		}
	}

	async clear(pattern: string): Promise<void> {
		try {
			// Callers pass "^prefix" regexes (shared with the in-memory cache) or
			// Redis globs. SCAN only understands globs, so regexes scan by their
			// literal prefix and are then filtered here.
			const { glob, regex } = toRedisScan(pattern);
			const stream = this.client.scanStream({ match: glob, count: 100 });
			const keys: string[] = [];
			await new Promise<void>((resolve, reject) => {
				stream.on("data", (batch: string[]) => {
					for (const key of batch) {
						if (!regex || regex.test(key)) keys.push(key);
					}
				});
				stream.on("end", () => resolve());
				stream.on("error", reject);
			});
			for (let i = 0; i < keys.length; i += 100) {
				const pipeline = this.client.pipeline();
				for (const key of keys.slice(i, i + 100)) pipeline.del(key);
				await pipeline.exec();
			}
		} catch (error) {
			console.error("Redis CLEAR error:", error);
		}
	}

	async disconnect(): Promise<void> {
		await this.client.quit();
	}
}

/**
 * Create cache service instance
 */
function createCacheService(): CacheService {
	if (isRedisAvailable) {
		if (useStandardRedis) {
			console.log("Using Layerbase Redis (ioredis) for caching");
			return new StandardRedisCache();
		}
		if (useVercelKV) {
			console.log("Using Vercel KV for Redis caching");
			return new VercelKVCache();
		}
	}

	// Fallback to in-memory cache for development
	if (process.env.NODE_ENV === "development") {
		console.warn(
			"Using in-memory cache fallback. Consider setting up Redis for production.",
		);
		return new InMemoryCache();
	}

	// Production without Redis - return a no-op cache
	console.error(
		"Redis not available in production. Using no-op cache. Please configure KV_REST_API_URL or REDIS_URL.",
	);
	return new InMemoryCache();
}

/**
 * Global cache instance
 */
const cacheService = createCacheService();

const CACHE_OP_TIMEOUT_MS = 2500;
const L1_TTL_MS = 10_000;
const L1_MAX_KEYS = 1000;

type L1Entry = { value: unknown; expiry: number };
const l1 = new Map<string, L1Entry>();

function l1Get<T>(
	key: string,
): { hit: true; value: T | null } | { hit: false } {
	const item = l1.get(key);
	if (!item) return { hit: false };
	if (Date.now() > item.expiry) {
		l1.delete(key);
		return { hit: false };
	}
	return { hit: true, value: item.value as T | null };
}

function l1Set(key: string, value: unknown, ttlMs: number = L1_TTL_MS): void {
	if (l1.size >= L1_MAX_KEYS) {
		const oldest = l1.keys().next().value;
		if (oldest) l1.delete(oldest);
	}
	l1.set(key, { value, expiry: Date.now() + ttlMs });
}

function l1Del(key: string): void {
	l1.delete(key);
}

function l1Clear(pattern: string): void {
	const regex = new RegExp(pattern.replace(/\*/g, ".*"));
	for (const key of l1.keys()) {
		if (regex.test(key)) l1.delete(key);
	}
}

async function withTimeout<T>(
	promise: Promise<T>,
	fallback: T,
	ms: number = CACHE_OP_TIMEOUT_MS,
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			promise,
			new Promise<T>((_, reject) => {
				timer = setTimeout(() => reject(new Error("cache timeout")), ms);
			}),
		]);
	} catch {
		return fallback;
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/**
 * Get value from cache
 */
export async function get<T>(key: string): Promise<T | null> {
	const local = l1Get<T>(key);
	if (local.hit) {
		return local.value;
	}

	const startTime = Date.now();
	const value = await withTimeout(cacheService.get<T>(key), null);
	const duration = Date.now() - startTime;
	l1Set(key, value);

	if (process.env.NODE_ENV !== "test") {
		if (value) {
			recordCacheHit(key, duration);
		} else {
			recordCacheMiss(key, duration);
		}
	}

	if (process.env.NODE_ENV === "development") {
		if (value) {
			console.log(`Cache HIT: ${key} (${duration}ms)`);
		} else {
			console.log(`Cache MISS: ${key} (${duration}ms)`);
		}
	}

	return value;
}

/**
 * Set value in cache with TTL
 */
export async function set(
	key: string,
	value: any,
	ttl: number = 300,
): Promise<void> {
	l1Set(key, value, Math.min(L1_TTL_MS, ttl * 1000));
	if (process.env.NODE_ENV === "development") {
		const startTime = Date.now();
		await withTimeout(cacheService.set(key, value, ttl), undefined);
		const duration = Date.now() - startTime;
		console.log(`Cache SET: ${key} (TTL: ${ttl}s, ${duration}ms)`);
	} else {
		await withTimeout(cacheService.set(key, value, ttl), undefined);
	}
}

/**
 * Delete key from cache
 */
export async function del(key: string): Promise<void> {
	l1Del(key);
	await withTimeout(cacheService.del(key), undefined);
	if (process.env.NODE_ENV === "development") {
		console.log(`Cache DEL: ${key}`);
	}
}

/**
 * Check if key exists in cache
 */
export async function exists(key: string): Promise<boolean> {
	return await cacheService.exists(key);
}

/**
 * Clear cache entries matching pattern
 */
export async function clear(pattern: string): Promise<void> {
	l1Clear(pattern);
	await cacheService.clear(pattern);
	if (process.env.NODE_ENV === "development") {
		console.log(`Cache CLEAR: ${pattern}`);
	}
}

/** Vercel KV cannot SCAN/delete by pattern; ioredis and in-memory can. */
export function supportsPatternClear(): boolean {
	return !useVercelKV;
}

/**
 * Get or set pattern with automatic caching.
 * If Redis is unavailable (e.g. ENOTFOUND, ECONNRESET), falls back to fetchFn only.
 */
export async function getOrSet<T>(
	key: string,
	fetchFn: () => Promise<T>,
	ttl?: number,
): Promise<T> {
	try {
		const cached = await get<T>(key);
		if (cached !== null) {
			return cached;
		}

		const fresh = await fetchFn();

		try {
			await set(key, fresh, ttl);
		} catch {
			// Cache write failed (e.g. Redis down); return fresh data anyway
		}

		return fresh;
	} catch {
		// Cache read failed or fetchFn threw; fall back to fetch only so the app keeps working
		return fetchFn();
	}
}

/**
 * Cache statistics
 */
export async function getStats(): Promise<{
	available: boolean;
	type: string;
	provider?: string;
}> {
	let provider: string | undefined;
	if (isRedisAvailable) {
		if (useStandardRedis) {
			provider = "layerbase";
		} else if (useVercelKV) {
			provider = "vercel-kv";
		}
	}

	return {
		available: isRedisAvailable,
		type: isRedisAvailable ? "redis" : "memory",
		provider,
	};
}

/**
 * Health check for cache service
 */
export async function healthCheck(): Promise<{
	healthy: boolean;
	latency: number;
	error?: string;
}> {
	const startTime = Date.now();

	try {
		const testKey = "__health_check__";
		await set(testKey, { timestamp: Date.now() }, 10);
		const value = await get(testKey);
		await del(testKey);

		const latency = Date.now() - startTime;

		if (value) {
			return {
				healthy: true,
				latency,
			};
		}

		return {
			healthy: false,
			latency,
			error: "Cache read failed",
		};
	} catch (error) {
		return {
			healthy: false,
			latency: Date.now() - startTime,
			error: error instanceof Error ? error.message : "Unknown error",
		};
	}
}

export default {
	get,
	set,
	del,
	exists,
	clear,
	supportsPatternClear,
	getOrSet,
	getStats,
	healthCheck,
};
