"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { DailyBriefPriority } from "@/lib/dashboard/daily-brief/types";

const WATCH_KEY = "caalm:daily-brief:watch";

function readWatchSet(): Set<string> {
	if (typeof window === "undefined") return new Set();
	try {
		const raw = sessionStorage.getItem(WATCH_KEY);
		if (!raw) return new Set();
		const parsed = JSON.parse(raw) as string[];
		return new Set(parsed);
	} catch {
		return new Set();
	}
}

function writeWatchSet(ids: Set<string>) {
	if (typeof window === "undefined") return;
	sessionStorage.setItem(WATCH_KEY, JSON.stringify([...ids]));
}

/**
 * Sequential "Today's priorities": only the earliest open item is active.
 * External page work is tracked in sessionStorage; resolved items unlock the next.
 */
async function reconcileBrief(orgId: string, division: string): Promise<void> {
	try {
		await fetch(
			`/api/dashboard/daily-brief/reconcile?orgId=${encodeURIComponent(orgId)}`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ division }),
			},
		);
	} catch (error) {
		console.error("[CLIENT] useDailyBriefPriorityQueue reconcile:", error);
	}
}

export function useDailyBriefPriorityQueue(
	priorities: DailyBriefPriority[],
	refresh: () => void,
	orgId: string,
	division: string,
) {
	const [watching, setWatching] = useState<Set<string>>(() => readWatchSet());

	const openOrdered = useMemo(
		() =>
			[...priorities]
				.filter((p) => p.status === "OPEN")
				.sort((a, b) => a.n - b.n),
		[priorities],
	);

	const activeId = openOrdered[0]?.id ?? null;

	useEffect(() => {
		const resolvedNow = new Set(
			priorities.filter((p) => p.status === "RESOLVED").map((p) => p.id),
		);
		const watch = readWatchSet();
		let changed = false;
		for (const id of watch) {
			if (resolvedNow.has(id)) {
				watch.delete(id);
				changed = true;
			}
		}
		if (changed) {
			writeWatchSet(watch);
			setWatching(new Set(watch));
			refresh();
		}
	}, [priorities, refresh]);

	useEffect(() => {
		const run = () => {
			if (readWatchSet().size === 0) return;
			void reconcileBrief(orgId, division).then(() => refresh());
		};
		window.addEventListener("focus", run);
		const onContract = () => run();
		window.addEventListener("caalm:daily-brief:contract-updated", onContract);
		return () => {
			window.removeEventListener("focus", run);
			window.removeEventListener(
				"caalm:daily-brief:contract-updated",
				onContract,
			);
		};
	}, [orgId, division, refresh]);

	const markWatching = useCallback((priorityId: string) => {
		setWatching((prev) => {
			const next = new Set(prev);
			next.add(priorityId);
			writeWatchSet(next);
			return next;
		});
	}, []);

	const stateFor = useCallback(
		(priority: DailyBriefPriority) => {
			if (priority.status === "RESOLVED") {
				return { locked: false, complete: true } as const;
			}
			const locked = Boolean(activeId && priority.id !== activeId);
			return { locked, complete: false } as const;
		},
		[activeId],
	);

	const pollFast = watching.size > 0;

	return { markWatching, stateFor, activeId, pollFast, watching };
}