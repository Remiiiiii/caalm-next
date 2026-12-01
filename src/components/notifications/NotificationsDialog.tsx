"use client";

import { Bell, Search, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import NotificationSettings from "@/components/NotificationSettings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AppDialog } from "@/components/ui/app-dialog";
import { useOrgTimezone } from "@/hooks/useOrgTimezone";
import { NotificationDetail } from "./NotificationDetail";
import { NotificationsList } from "./NotificationsList";
import { NotificationsRail } from "./NotificationsRail";
import { useNotificationsInbox } from "./useNotificationsInbox";

export function NotificationsDialog({
	open,
	onClose,
	onRefresh,
	userId,
}: {
	open: boolean;
	onClose: () => void;
	onRefresh?: () => void;
	userId?: string;
}) {
	const router = useRouter();
	const timeZone = useOrgTimezone();
	const inbox = useNotificationsInbox();
	const [showSettings, setShowSettings] = useState(false);
	// <1024px only shows one pane at a time: rail -> list -> detail, with a
	// way back at each step (spec §4.1's "Folders" button + list/detail back).
	const [mobilePane, setMobilePane] = useState<"rail" | "list" | "detail">(
		"list",
	);
	const searchInputRef = useRef<HTMLInputElement>(null);
	const rootRef = useRef<HTMLDivElement>(null);

	const prevOpenRef = useRef(false);
	useEffect(() => {
		if (open && !prevOpenRef.current) {
			inbox.refresh();
			onRefresh?.();
		}
		prevOpenRef.current = open;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open]);

	const selectedNotification = useMemo(
		() => inbox.items.find((n) => n.$id === inbox.selectedId) || null,
		[inbox.items, inbox.selectedId],
	);

	const selectAdjacent = (direction: 1 | -1) => {
		const ids = inbox.items.map((n) => n.$id);
		if (ids.length === 0) return;
		const currentIndex = inbox.selectedId ? ids.indexOf(inbox.selectedId) : -1;
		const nextIndex =
			currentIndex === -1
				? 0
				: Math.min(Math.max(currentIndex + direction, 0), ids.length - 1);
		inbox.setSelectedId(ids[nextIndex]);
	};

	const navigate = (url: string) => {
		onClose();
		router.push(url);
	};

	// Keyboard shortcuts (spec §4.6) — active only while the dialog has focus
	// and no text field is focused; one listener on the dialog root.
	useEffect(() => {
		const root = rootRef.current;
		if (!root || !open) return;

		const handler = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			const isTextField =
				target?.tagName === "INPUT" ||
				target?.tagName === "TEXTAREA" ||
				target?.isContentEditable;

			if (event.key === "Escape") {
				if (inbox.selectedId) {
					inbox.setSelectedId(null);
				} else {
					onClose();
				}
				return;
			}
			if (isTextField) return;

			switch (event.key) {
				case "j":
				case "ArrowDown":
					event.preventDefault();
					selectAdjacent(1);
					break;
				case "k":
				case "ArrowUp":
					event.preventDefault();
					selectAdjacent(-1);
					break;
				case "Enter":
					if (selectedNotification?.actionUrl) navigate(selectedNotification.actionUrl);
					break;
				case "e":
					if (selectedNotification) {
						void inbox.patchOne(selectedNotification.$id, {
							done: !selectedNotification.doneAt,
						});
					}
					break;
				case "u":
					if (selectedNotification) {
						void inbox.patchOne(selectedNotification.$id, {
							read: !selectedNotification.read,
						});
					}
					break;
				case "x":
					if (selectedNotification) {
						const id = selectedNotification.$id;
						inbox.setSelectedIds(
							inbox.selectedIds.includes(id)
								? inbox.selectedIds.filter((i) => i !== id)
								: [...inbox.selectedIds, id],
						);
					}
					break;
				case "/":
					event.preventDefault();
					searchInputRef.current?.focus();
					break;
			}
		};

		root.addEventListener("keydown", handler);
		return () => root.removeEventListener("keydown", handler);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, inbox.items, inbox.selectedId, inbox.selectedIds, selectedNotification]);

	useEffect(() => {
		if (selectedNotification) setMobilePane("detail");
	}, [selectedNotification]);

	const unreadCount = inbox.counts?.inboxUnread ?? 0;

	return (
		<>
			<AppDialog
				open={open}
				onOpenChange={(isOpen) => {
					if (!isOpen) onClose();
				}}
				size="form"
				className="flex h-[min(880px,92vh)] max-h-[92vh] w-[96vw] max-w-[1200px] flex-col rounded-[24px]"
				icon={<Bell className="h-5 w-5" aria-hidden />}
				title="Notifications"
				description={`${unreadCount} unread notification${unreadCount !== 1 ? "s" : ""}`}
				footer={
					<p className="hidden w-full text-xs text-slate-400 sm:block">
						J/K navigate · Enter open · E done · S snooze · U read/unread · / search ·
						Esc close
					</p>
				}
			>
				<div ref={rootRef} className="-mx-6 flex min-h-0 flex-1 flex-col">
					<div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-2.5">
						<div className="relative max-w-[420px] flex-1">
							<Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
							<Input
								ref={searchInputRef}
								value={inbox.search}
								onChange={(e) => inbox.setSearch(e.target.value)}
								placeholder="Search notifications..."
								className="h-9 pl-8"
							/>
						</div>
						<Button
							variant="ghost"
							size="icon"
							className="h-9 w-9"
							aria-label="Notification settings"
							onClick={() => setShowSettings(true)}
						>
							<Settings className="h-4 w-4" />
						</Button>
					</div>

					<div className="flex min-h-0 flex-1">
						<div
							className={
								mobilePane === "rail"
									? "flex w-full lg:flex lg:w-52.5 lg:shrink-0"
									: "hidden lg:flex lg:w-52.5 lg:shrink-0"
							}
						>
							<NotificationsRail
								view={inbox.view}
								onViewChange={(v) => {
									inbox.setView(v);
									setMobilePane("list");
								}}
								group={inbox.group}
								onGroupChange={(g) => {
									inbox.setGroup(g);
									setMobilePane("list");
								}}
								counts={inbox.counts}
							/>
						</div>
						<div
							className={
								mobilePane === "list"
									? "flex min-h-0 w-full flex-col lg:w-[400px] lg:shrink-0"
									: "hidden lg:flex lg:w-[400px] lg:shrink-0"
							}
						>
							<button
								type="button"
								onClick={() => setMobilePane("rail")}
								className="shrink-0 border-b border-slate-200 px-4 py-2 text-left text-sm text-[#0f5384] lg:hidden"
							>
								☰ Folders
							</button>
							<NotificationsList
								view={inbox.view}
								items={inbox.items}
								isLoading={inbox.isLoading}
								hasMore={inbox.hasMore}
								onLoadMore={inbox.loadMore}
								sort={inbox.sort}
								onSortChange={inbox.setSort}
								selectedId={inbox.selectedId}
								onSelect={inbox.setSelectedId}
								selectedIds={inbox.selectedIds}
								onSelectedIdsChange={inbox.setSelectedIds}
								timeZone={timeZone}
								search={inbox.search}
								onBulkAction={inbox.bulkAction}
							/>
						</div>
						<div
							className={
								mobilePane === "detail"
									? "flex min-h-0 flex-1 flex-col"
									: "hidden lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
							}
						>
							<button
								type="button"
								onClick={() => {
									setMobilePane("list");
									inbox.setSelectedId(null);
								}}
								className="shrink-0 border-b border-slate-200 px-4 py-2 text-left text-sm text-[#0f5384] lg:hidden"
							>
								← Back to list
							</button>
							<NotificationDetail
								notification={selectedNotification}
								timeZone={timeZone}
								onMarkRead={(read) =>
									selectedNotification &&
									void inbox.patchOne(selectedNotification.$id, { read })
								}
								onMarkDone={() =>
									selectedNotification &&
									void inbox.patchOne(
										selectedNotification.$id,
										{ done: true },
										"Marked done",
									)
								}
								onMoveToInbox={() =>
									selectedNotification &&
									void inbox.patchOne(selectedNotification.$id, { done: false })
								}
								onSnooze={(snoozeUntil) =>
									selectedNotification &&
									void inbox.patchOne(
										selectedNotification.$id,
										{ snoozeUntil },
										"Snoozed",
									)
								}
								onNavigate={navigate}
								onDelete={() =>
									selectedNotification &&
									void inbox.bulkAction([selectedNotification.$id], "delete")
								}
							/>
						</div>
					</div>
				</div>
			</AppDialog>

			<NotificationSettings
				open={showSettings}
				onClose={() => setShowSettings(false)}
				userId={userId}
			/>
		</>
	);
}
