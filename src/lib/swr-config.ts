/**
 * Global SWR configuration for optimal performance
 */

import type { SWRConfiguration } from "swr";

type FetcherError = Error & {
	status?: number;
	details?: unknown;
	isTimeout?: boolean;
	isNetworkError?: boolean;
	isAborted?: boolean;
};

function createFetcherError(
	message: string,
	status?: number,
	extras?: Partial<FetcherError>,
): FetcherError {
	const error = new Error(message) as FetcherError;
	if (typeof status === "number") error.status = status;
	if (extras) Object.assign(error, extras);
	return error;
}

/**
 * Default SWR fetcher with error handling.
 * Roadmap overview builds GitHub sync + check gates and often exceeds 30s.
 */
export function createFetcher(timeoutMs = 30_000) {
	return async (url: string) => {
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

		try {
			const res = await fetch(url, {
				credentials: "same-origin",
				signal: controller.signal,
			});

			clearTimeout(timeoutId);

			if (!res.ok) {
				let errorMessage = res.statusText || "Request failed";
				let errorDetails: unknown = null;

				try {
					const errorText = await res.text();
					if (errorText) {
						try {
							const errorData = JSON.parse(errorText) as {
								error?: string;
								message?: string;
							};
							errorMessage =
								errorData.error ||
								errorData.message ||
								(typeof errorData === "string" ? errorData : errorMessage);
							errorDetails = errorData;
						} catch {
							errorMessage = errorText || errorMessage;
							errorDetails = { raw: errorText };
						}
					}
				} catch {
					// keep status text
				}

				throw createFetcherError(errorMessage, res.status, {
					details: errorDetails,
				});
			}

			// Empty body (204 / empty 200) → null
			const text = await res.text();
			if (!text) return null;
			return JSON.parse(text);
		} catch (fetchError: unknown) {
			clearTimeout(timeoutId);

			const err = fetchError as FetcherError;

			// Already normalized
			if (err instanceof Error && typeof err.status === "number") {
				throw err;
			}

			if (err instanceof Error && err.name === "AbortError") {
				// Distinguish our timeout from browser/SWR aborts via message when possible.
				throw createFetcherError(
					"Request timeout - the server took too long to respond",
					408,
					{ isTimeout: true, isAborted: true },
				);
			}

			if (
				err instanceof TypeError &&
				typeof err.message === "string" &&
				err.message.toLowerCase().includes("fetch")
			) {
				throw createFetcherError(
					"Network error - please check your connection",
					0,
					{
						isNetworkError: true,
					},
				);
			}

			throw createFetcherError(
				err instanceof Error ? err.message : "Unexpected fetch error",
				500,
			);
		}
	};
}

/** Default 30s timeout for ordinary SWR keys. */
export const fetcher = createFetcher(30_000);

/**
 * Roadmap overview: GitHub sync + merge-check fan-out often exceeds 30s on
 * Todo (static 20 + dynamic 21+). Aborting early left the board stuck at 20.
 */
export const roadmapOverviewFetcher = createFetcher(90_000);

/**
 * SWR key generators for consistent caching
 */
export const swrKeys = {
	currentUser: () => "/api/user/current",
	users: (orgId: string | null | undefined) =>
		orgId ? `/api/users?orgId=${encodeURIComponent(orgId)}` : null,
	calendarEvents: (year: number, month: number) =>
		`/api/calendar/events?year=${year}&month=${month}`,
	managerContracts: (userId: string) => `/api/contracts/manager/${userId}`,
	allContracts: () => "/api/contracts/all",
	recentActivities: (limit: number = 15) =>
		`/api/recent-activities?limit=${limit}`,
	adminStats: () => "/api/admin/stats",
};

/**
 * Global SWR configuration
 */
export const swrConfig: SWRConfiguration = {
	fetcher,
	revalidateOnFocus: false,
	revalidateOnReconnect: true,
	dedupingInterval: 10000,
	focusThrottleInterval: 30000,
	errorRetryCount: 2,
	errorRetryInterval: 5000,
	shouldRetryOnError: (error: unknown) => {
		const status = (error as FetcherError)?.status;
		// Don't retry client / auth errors
		if (typeof status === "number" && status >= 400 && status < 500) {
			return false;
		}
		// Don't retry aborts/timeouts aggressively
		if ((error as FetcherError)?.isAborted) {
			return false;
		}
		return true;
	},
	onError: (error, key) => {
		const fetcherError = error as FetcherError;
		const status = fetcherError?.status;
		const message =
			error instanceof Error
				? error.message
				: typeof error === "string"
					? error
					: "Unknown error";

		const keyText = typeof key === "string" ? key : JSON.stringify(key ?? "");

		// Expected failures — do not log. Next.js treats console.error as a
		// blocking overlay, which makes a 404/timeout look like a crash.
		if (typeof status === "number" && status >= 400 && status < 500) {
			return;
		}
		if (
			status === 0 ||
			fetcherError?.isAborted ||
			fetcherError?.isTimeout ||
			fetcherError?.isNetworkError ||
			// Custom SWR fetchers throw raw TypeError instead of createFetcher's tagged error
			(error instanceof TypeError && message.toLowerCase().includes("fetch"))
		) {
			return;
		}
		if (keyText.includes("/api/notifications/unread-count")) {
			return;
		}
		if (keyText.includes("/api/billing/subscription")) {
			return;
		}

		// warn, not error: console.error pops the Next.js overlay in dev
		console.warn(
			`[SWR] ${keyText} → ${message}`,
			typeof status === "number" ? `(${status})` : "",
		);
	},
};

/**
 * SWR configuration for real-time data (short refresh interval)
 */
export const realTimeConfig: SWRConfiguration = {
	...swrConfig,
	refreshInterval: 30000,
	revalidateOnFocus: true,
};

/**
 * SWR configuration for static data (long refresh interval)
 */
export const staticConfig: SWRConfiguration = {
	...swrConfig,
	revalidateOnFocus: false,
	revalidateOnReconnect: false,
	dedupingInterval: 60000,
};

/**
 * SWR configuration for frequently changing data
 */
export const frequentConfig: SWRConfiguration = {
	...swrConfig,
	refreshInterval: 5000,
	dedupingInterval: 1000,
};
