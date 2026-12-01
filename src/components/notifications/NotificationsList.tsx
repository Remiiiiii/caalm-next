"use client";

import { AlertTriangle, Bell, Check, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import type { Notification } from "@/types/notifications";
import { NotificationListRow } from "./NotificationListRow";
import type {
	BulkAction,
	NotificationSortKey,
	NotificationView,
} from "./useNotificationsInbox";

function typeLabelFor(type: string): string {
	return type
		.replace(/[-_]/g, " ")
		.replace(/\b\w/g, (c) => c.toUpperCase());
}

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
	onBulkAction,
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
	onBulkAction: (ids: string[], action: BulkAction) => void;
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
		<div className="flex min-h-0 w-full flex-1 flex-col border-r border-slate-200 lg:flex-none">
			<div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
				{selectedIds.length > 0 ? (
					<div className="flex w-full flex-wrap items-center gap-2">
						<span className="text-xs font-medium text-slate-600">
							{selectedIds.length} selected
						</span>
						<Button
							size="sm"
							variant="ghost"
							className="h-7 px-2 text-xs"
							onClick={() => onBulkAction(selectedIds, "read")}
						>
							<Check className="mr-1 h-3.5 w-3.5" /> Mark read
						</Button>
						<Button
							size="sm"
							variant="ghost"
							className="h-7 px-2 text-xs"
							onClick={() => onBulkAction(selectedIds, "unread")}
						>
							<Bell className="mr-1 h-3.5 w-3.5" /> Mark unread
						</Button>
						<Button
							size="sm"
							variant="ghost"
							className="h-7 px-2 text-xs"
							onClick={() => onBulkAction(selectedIds, "done")}
						>
							<Check className="mr-1 h-3.5 w-3.5" /> Mark done
						</Button>
						<Button
							size="sm"
							variant="ghost"
							className="h-7 px-2 text-xs text-red-600 hover:text-red-700"
							onClick={() => onBulkAction(selectedIds, "delete")}
						>
							<Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
						</Button>
						<Button
							size="sm"
							variant="ghost"
							className="ml-auto h-7 px-2 text-xs"
							onClick={() => onSelectedIdsChange([])}
						>
							Clear
						</Button>
					</div>
				) : (
					<>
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
						<Select
							value={sort}
							onValueChange={(value) => onSortChange(value as NotificationSortKey)}
						>
							<SelectTrigger className="h-8 w-[140px] text-xs">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="newest">Newest first</SelectItem>
								<SelectItem value="oldest">Oldest first</SelectItem>
								<SelectItem value="priority">Priority</SelectItem>
							</SelectContent>
						</Select>
					</>
				)}
			</div>

			<ul
				role="listbox"
				aria-label="Notifications"
				aria-activedescendant={
					selectedId ? `notification-row-${selectedId}` : undefined
				}
				className="min-h-0 flex-1 overflow-y-auto"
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
							typeLabel={typeLabelFor(notification.type)}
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
