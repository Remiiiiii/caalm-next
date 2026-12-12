"use client";

import { AlertTriangle, ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { notificationTypeLabel } from "@/lib/notifications/groups";
import type { Notification } from "@/types/notifications";
import { NotificationListRow } from "./NotificationListRow";
import type { NotificationSortKey, NotificationView } from "./useNotificationsInbox";

const SORT_LABELS: Record<NotificationSortKey, string> = {
	newest: "Newest first",
	oldest: "Oldest first",
	priority: "Priority",
};

export function NotificationsList({
	view,
	items,
	isLoading,
	hasMore,
	onLoadMore,
	sort,
	onSortChange,
	selectedId,
	onSelect,
	selectedIds,
	onSelectedIdsChange,
	timeZone,
	search,
}: {
	view: NotificationView;
	items: Notification[];
	isLoading: boolean;
	hasMore: boolean;
	onLoadMore: () => void;
	sort: NotificationSortKey;
	onSortChange: (sort: NotificationSortKey) => void;
	selectedId: string | null;
	onSelect: (id: string) => void;
	selectedIds: string[];
	onSelectedIdsChange: (ids: string[]) => void;
	timeZone: string;
	search: string;
}) {
	const sentinelRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const node = sentinelRef.current;
		if (!node) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0]?.isIntersecting) onLoadMore();
			},
			{ rootMargin: "200px" },
		);
		observer.observe(node);
		return () => observer.disconnect();
	}, [onLoadMore]);

	const toggleChecked = (id: string) => {
		onSelectedIdsChange(
			selectedIds.includes(id)
				? selectedIds.filter((i) => i !== id)
				: [...selectedIds, id],
		);
	};

	const allSelected = items.length > 0 && selectedIds.length === items.length;

	const emptyMessage = search
		? `No notifications match "${search}".`
		: view === "inbox"
			? "You're all caught up."
			: view === "snoozed"
				? "Nothing snoozed."
				: view === "done"
					? "Nothing marked done yet."
					: "Nothing here needs action.";

	return (
		<div className="relative flex min-h-0 w-full flex-1 flex-col border-r border-slate-200 lg:flex-none">
			<div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
				<div className="flex items-center gap-2">
					<Checkbox
						checked={allSelected}
						onCheckedChange={(checked) =>
							onSelectedIdsChange(checked ? items.map((n) => n.$id) : [])
						}
						aria-label="Select all loaded notifications"
					/>
					<span className="text-xs text-slate-500">Select</span>
				</div>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<button
							type="button"
							className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
						>
							{SORT_LABELS[sort]}
							<ChevronDown className="h-3.5 w-3.5" />
						</button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						{(Object.keys(SORT_LABELS) as NotificationSortKey[]).map((key) => (
							<DropdownMenuItem key={key} onSelect={() => onSortChange(key)}>
								{SORT_LABELS[key]}
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			</div>

			<ul
				role="listbox"
				tabIndex={0}
				aria-label="Notifications"
				aria-activedescendant={
					selectedId ? `notification-row-${selectedId}` : undefined
				}
				className="min-h-0 flex-1 overflow-y-auto [&::-webkit-scrollbar]:w-0 hover:[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300"
			>
				{isLoading && items.length === 0 ? (
					<li className="flex flex-col gap-2 p-3" aria-hidden>
						{Array.from({ length: 8 }).map((_, i) => (
							<div
								key={i}
								className="h-14 animate-pulse rounded-lg bg-slate-100"
							/>
						))}
					</li>
				) : items.length === 0 ? (
					<li className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-slate-500">
						<AlertTriangle className="h-5 w-5 text-slate-300" aria-hidden />
						{emptyMessage}
					</li>
				) : (
					items.map((notification) => (
						<NotificationListRow
							key={notification.$id}
							notification={notification}
							selected={selectedId === notification.$id}
							checked={selectedIds.includes(notification.$id)}
							onToggleChecked={toggleChecked}
							typeLabel={notificationTypeLabel(
								notification.type,
								notification.entityType,
								notification.title,
							)}
							timeZone={timeZone}
							onSelect={onSelect}
						/>
					))
				)}
				<div ref={sentinelRef} aria-hidden className="h-1" />
			</ul>
		</div>
	);
}
