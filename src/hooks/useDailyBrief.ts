import { useCallback } from "react";
import useSWR from "swr";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useClientCachedFallback } from "@/hooks/useClientCachedFallback";
import type {
	DailyBrief,
	DailyBriefActionKind,
} from "@/lib/dashboard/daily-brief/types";
import { fetcher } from "@/lib/swr-config";
import { setCachedData } from "@/lib/utils/client-cache";

interface DailyBriefResponse {
	success: boolean;
	data: DailyBrief;
}

export interface DailyBriefActionResult {
	ok: boolean;
	message?: string;
}

/** Resolves the item right away — worth an optimistic update before the server confirms. */
const RESOLVING_KINDS: DailyBriefActionKind[] = ["approve", "request_changes"];

export function useDailyBrief(division?: string) {
	const { user } = useAuth();
	const { orgId } = useOrganization();
	const effectiveOrgId = orgId || "default_organization";

	const resolvedDivision =
		division || (user as { division?: string } | null)?.division || "";

	// No division is a normal state for org-wide roles (Super Admin,
	// Organization Admin) — the server decides their scope by role and
	// returns it on the brief itself (see `data.division` below), so the
	// fetch only needs the division when the caller actually has one.
	const url = user?.$id
		? `/api/dashboard/daily-brief?orgId=${effectiveOrgId}${
				resolvedDivision
					? `&division=${encodeURIComponent(resolvedDivision)}`
					: ""
			}`
		: null;

	const fallbackData = useClientCachedFallback<DailyBriefResponse>(url);

	const { data, error, isLoading, mutate } = useSWR<DailyBriefResponse>(
		url,
		fetcher,
		{
			// A fresh brief is cheap to re-read (it's cache-backed server-side
			// until local midnight) — poll gently so a resolve from another tab
			// shows up without the user reloading.
			refreshInterval: 120000,
			revalidateOnFocus: false,
			revalidateOnReconnect: true,
			dedupingInterval: 60000,
			fallbackData,
			onSuccess: (payload) => {
				if (url && typeof window !== "undefined") {
					setCachedData(url, payload, 120000);
				}
			},
		},
	);

	const runAction = useCallback(
		async (
			itemId: string,
			kind: DailyBriefActionKind,
		): Promise<DailyBriefActionResult> => {
			if (!data) {
				return { ok: false, message: "The briefing hasn't loaded yet." };
			}
			// Use the brief's own resolved scope, not the client's guess — for
			// org-wide roles that's ORG_WIDE_SCOPE, which resolvedDivision never is.
			const scope = data.data.division;

			const optimistic: DailyBriefResponse | undefined =
				RESOLVING_KINDS.includes(kind)
					? {
							...data,
							data: {
								...data.data,
								priorities: data.data.priorities.map((p) =>
									p.id === itemId
										? {
												...p,
												status: "RESOLVED" as const,
												resolvedAgoLabel: "just now",
												actions: [],
											}
										: p,
								),
							},
						}
					: undefined;

			let actionMessage: string | undefined;
			let actionError: string | undefined;

			try {
				await mutate(
					(async () => {
						const response = await fetch(
							`/api/dashboard/daily-brief/items/${encodeURIComponent(itemId)}/action?orgId=${effectiveOrgId}`,
							{
								method: "POST",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({ division: scope, kind }),
							},
						);
						const payload = await response.json().catch(() => ({}));
						if (!response.ok) {
							actionError =
								typeof payload.error === "string"
									? payload.error
									: "That action could not be completed.";
							throw new Error(actionError);
						}
						actionMessage =
							typeof payload.message === "string" ? payload.message : undefined;
						return payload as DailyBriefResponse;
					})(),
					optimistic
						? {
								optimisticData: optimistic,
								rollbackOnError: true,
								revalidate: false,
							}
						: { revalidate: false },
				);
			} catch (error) {
				console.error("[useDailyBrief] runAction failed:", error);
				return {
					ok: false,
					message: actionError || "That action could not be completed.",
				};
			}

			return { ok: true, message: actionMessage };
		},
		[data, mutate, effectiveOrgId],
	);

	return {
		data: data?.data ?? null,
		error,
		isLoading: Boolean(url) && isLoading && !data,
		refresh: mutate,
		runAction,
		division: resolvedDivision,
	};
}
