import { useCallback } from "react";
import useSWR from "swr";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useClientCachedFallback } from "@/hooks/useClientCachedFallback";
import type { DailyBrief } from "@/lib/dashboard/daily-brief/types";
import { fetcher } from "@/lib/swr-config";
import { setCachedData } from "@/lib/utils/client-cache";

interface DailyBriefResponse {
	success: boolean;
	data: DailyBrief;
}

export function useDailyBrief(division?: string) {
	const { user } = useAuth();
	const { orgId } = useOrganization();
	const effectiveOrgId = orgId || "default_organization";

	const resolvedDivision =
		division || (user as { division?: string } | null)?.division || "";

	const url =
		user?.$id && resolvedDivision
			? `/api/dashboard/daily-brief?orgId=${effectiveOrgId}&division=${encodeURIComponent(resolvedDivision)}`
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

	const resolveItem = useCallback(
		async (itemId: string) => {
			if (!resolvedDivision || !data) return;

			const optimistic: DailyBriefResponse = {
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
			};

			try {
				await mutate(
					(async () => {
						const response = await fetch(
							`/api/dashboard/daily-brief/items/${encodeURIComponent(itemId)}?orgId=${effectiveOrgId}`,
							{
								method: "PATCH",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({ division: resolvedDivision }),
							},
						);
						if (!response.ok) {
							throw new Error("Failed to resolve briefing item");
						}
						return (await response.json()) as DailyBriefResponse;
					})(),
					{
						optimisticData: optimistic,
						rollbackOnError: true,
						revalidate: false,
					},
				);
			} catch (error) {
				console.error("[useDailyBrief] resolveItem failed:", error);
			}
		},
		[data, mutate, resolvedDivision, effectiveOrgId],
	);

	return {
		data: data?.data ?? null,
		error,
		isLoading: Boolean(url) && isLoading && !data,
		refresh: mutate,
		resolveItem,
		division: resolvedDivision,
	};
}
