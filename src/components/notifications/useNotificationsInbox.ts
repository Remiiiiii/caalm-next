"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import useSWRInfinite from "swr/infinite";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import type { NotificationGroup } from "@/lib/notifications/groups";
import type { Notification } from "@/types/notifications";

export type NotificationView = "inbox" | "action" | "snoozed" | "done";
export type NotificationSortKey = "newest" | "oldest" | "priority";
export type BulkAction = "read" | "unread" | "done" | "snooze" | "delete";

type ListPage = { items: Notification[]; nextCursor: string | null };
type Counts = {
	inboxUnread: number;
	actionUnread: number;
	snoozedTotal: number;
	groups: Partial<Record<NotificationGroup, number>>;
};

const fetcher = async (url: string) => {
	const res = await fetch(url, { cache: "no-store" });
	if (!res.ok) throw new Error(`Failed to load (${res.status})`);
	return res.json();
};

const PAGE_SIZE = 30;

export function useNotificationsInbox() {
	const { user } = useAuth();
	const userId = user?.$id;
	const { toast } = useToast();

	const [view, setView] = useState<NotificationView>("inbox");
	const [group, setGroup] = useState<NotificationGroup | null>(null);
	const [search, setSearch] = useState("");
	const [sort, setSort] = useState<NotificationSortKey>("newest");
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [bulkBusy, setBulkBusy] = useState(false);

	const listKey = useMemo(() => {
		const params = new URLSearchParams({ view, sort, limit: String(PAGE_SIZE) });
		if (group) params.set("group", group);
		if (search.trim()) params.set("q", search.trim());
		return params.toString();
	}, [view, group, search, sort]);

	const {
		data: pages,
		size,
		setSize,
		isLoading,
		isValidating,
		mutate: mutateList,
	} = useSWRInfinite<ListPage>(
		(pageIndex, previousPage) => {
			if (!userId) return null;
			if (previousPage && !previousPage.nextCursor) return null;
			const cursor =
				pageIndex === 0 ? "" : `&cursor=${encodeURIComponent(previousPage!.nextCursor!)}`;
			return `/api/notifications?${listKey}${cursor}`;
		},
		async (url: string) => {
			const res = await fetch(url, { cache: "no-store" });
			if (!res.ok) throw new Error(`Failed to load (${res.status})`);
			return res.json();
		},
		{ revalidateFirstPage: false },
	);

	const items = useMemo(() => (pages || []).flatMap((p) => p.items), [pages]);
	const hasMore = pages ? Boolean(pages[pages.length - 1]?.nextCursor) : false;

	const { data: countsData, mutate: mutateCounts } = useSWR<{
		success: boolean;
		data: Counts;
	}>(userId ? `/api/notifications/counts?view=${view}` : null, fetcher, {
		refreshInterval: 30000,
	});

	// SSE: another tab's write (or a snooze ending) should refresh this view.
	useEffect(() => {
		if (!userId) return;
		const source = new EventSource("/api/notifications/sse");
		const onMessage = () => {
			void mutateList();
			void mutateCounts();
		};
		source.onmessage = onMessage;
		source.onerror = () => {
			/* best-effort; SWR's refreshInterval on counts covers the gap */
		};
		return () => source.close();
	}, [userId, mutateList, mutateCounts]);

	const refresh = useCallback(() => {
		void mutateList();
		void mutateCounts();
	}, [mutateList, mutateCounts]);

	const loadMore = useCallback(() => {
		if (hasMore && !isValidating) void setSize(size + 1);
	}, [hasMore, isValidating, setSize, size]);

	const patchOne = useCallback(
		async (
			id: string,
			patch: { read?: boolean; done?: boolean; snoozeUntil?: string | null },
			successMessage?: string,
		) => {
			void mutateList(
				(current) =>
					current?.map((page) => ({
						...page,
						items: page.items.map((n) =>
							n.$id === id
								? {
										...n,
										...(patch.read !== undefined ? { read: patch.read } : {}),
										...(patch.done !== undefined
											? { doneAt: patch.done ? new Date().toISOString() : null }
											: {}),
										...(patch.snoozeUntil !== undefined
											? { snoozedUntil: patch.snoozeUntil }
											: {}),
									}
								: n,
						),
					})),
				{ revalidate: false },
			);
			try {
				const res = await fetch(`/api/notifications/${id}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(patch),
				});
				if (!res.ok) throw new Error("request failed");
				if (successMessage) toast({ title: successMessage });
				refresh();
			} catch {
				toast({
					title: "Couldn't update that notification. Please try again.",
					variant: "destructive",
				});
				refresh();
			}
		},
		[mutateList, refresh, toast],
	);

	const bulkAction = useCallback(
		async (ids: string[], action: BulkAction, snoozeUntil?: string | null) => {
			if (ids.length === 0) return;
			setBulkBusy(true);
			try {
				const res = await fetch("/api/notifications/bulk", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ ids, action, snoozeUntil }),
				});
				if (!res.ok) throw new Error("request failed");
				setSelectedIds([]);
				refresh();
			} catch {
				toast({
					title: "Couldn't apply that to the selected notifications. Please try again.",
					variant: "destructive",
				});
			} finally {
				setBulkBusy(false);
			}
		},
		[refresh, toast],
	);

	// Selecting a row marks it read after it's stayed selected for 1s (spec §4.3).
	useEffect(() => {
		if (!selectedId) return;
		const current = items.find((n) => n.$id === selectedId);
		if (!current || current.read) return;
		const timer = setTimeout(() => {
			void patchOne(selectedId, { read: true });
		}, 1000);
		return () => clearTimeout(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [selectedId]);

	return {
		view,
		setView,
		group,
		setGroup,
		search,
		setSearch,
		sort,
		setSort,
		items,
		hasMore,
		loadMore,
		isLoading,
		counts: countsData?.data,
		selectedId,
		setSelectedId,
		selectedIds,
		setSelectedIds,
		patchOne,
		bulkAction,
		bulkBusy,
		refresh,
	};
}

export function invalidateNotificationsInboxCaches() {
	void globalMutate(
		(key) => typeof key === "string" && key.startsWith("/api/notifications"),
	);
}
