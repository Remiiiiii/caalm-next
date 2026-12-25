"use client";

import { Bell, Check, Loader2, Settings2, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DocumentViewer from "@/components/DocumentViewer";
import FilePreviewDialog, {
	type FilePreviewDialogFile,
} from "@/components/files/FilePreviewDialog";
import NotificationSettings from "@/components/NotificationSettings";
import { AppDialog } from "@/components/ui/app-dialog";
import { BulkActionDivider } from "@/components/ui/bulk-action-dock";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { useToast } from "@/components/ui/use-toast";
import { useOrgTimezone } from "@/hooks/useOrgTimezone";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	getFilePreviewKind,
	usesMediaPreview,
} from "@/lib/files/filePreviewKind";
import { sharedFileIdFromUrl } from "@/lib/files/fileShareNotification";
import { NotificationDetail } from "./NotificationDetail";
import { NotificationsList } from "./NotificationsList";
import { NotificationsRail } from "./NotificationsRail";
import { useNotificationsInbox } from "./useNotificationsInbox";

/** Sit above AppDialog (z-50) so closing the viewer leaves notifications open. */
const PREVIEW_ABOVE_NOTIFICATIONS_Z = "z-[100000]";

type SharedFilePayload = {
	$id: string;
	name: string;
	type: string;
	extension?: string;
	size: number;
	url: string;
	$createdAt: string;
	contractExpiryDate?: string | null;
	description?: string;
	owner?: string | null;
};

type DocumentViewerFile = {
	id: string;
	name: string;
	type: string;
	size: string;
	url: string;
	createdAt: string;
	expiresAt?: string;
	createdBy: string;
	description?: string;
};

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
	const { toast } = useToast();
	const timeZone = useOrgTimezone();
	const inbox = useNotificationsInbox();
	const [showSettings, setShowSettings] = useState(false);
	const [bulkKind, setBulkKind] = useState<
		"read" | "unread" | "done" | "delete" | null
	>(null);
	const [mediaPreview, setMediaPreview] =
		useState<FilePreviewDialogFile | null>(null);
	const [mediaPreviewOpen, setMediaPreviewOpen] = useState(false);
	const [documentPreview, setDocumentPreview] =
		useState<DocumentViewerFile | null>(null);
	const [documentPreviewOpen, setDocumentPreviewOpen] = useState(false);
	// <1024px only shows one pane at a time: rail -> list -> detail, with a
	// way back at each step (spec §4.1's "Folders" button + list/detail back).
	const [mobilePane, setMobilePane] = useState<"rail" | "list" | "detail">(
		"list",
	);
	const searchInputRef = useRef<HTMLInputElement>(null);
	const rootRef = useRef<HTMLDivElement>(null);
	const previewOpen =
		(mediaPreviewOpen && Boolean(mediaPreview)) ||
		(documentPreviewOpen && Boolean(documentPreview));
	// Ref so Radix dismiss (Escape / outside click on the preview portal)
	// can see the live preview state inside onOpenChange.
	const previewOpenRef = useRef(previewOpen);
	previewOpenRef.current = previewOpen;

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

	const closeFilePreview = useCallback(() => {
		setMediaPreviewOpen(false);
		setMediaPreview(null);
		setDocumentPreviewOpen(false);
		setDocumentPreview(null);
	}, []);

	const openSharedFilePreview = useCallback(
		async (fileId: string) => {
			try {
				const res = await fetch(`/api/files/shared/${fileId}`, {
					cache: "no-store",
				});
				const body = (await res
					.json()
					.catch(() => ({}))) as SharedFilePayload & {
					error?: string;
				};
				if (!res.ok) {
					throw new Error(
						typeof body.error === "string"
							? body.error
							: "Unable to open this document",
					);
				}

				if (body.type === "contract") {
					onClose();
					router.push(body.url || `/contracts/${body.$id}`);
					return;
				}

				const kind = getFilePreviewKind({
					name: body.name,
					type: body.type,
					extension: body.extension,
				});

				if (usesMediaPreview(kind)) {
					setDocumentPreviewOpen(false);
					setDocumentPreview(null);
					setMediaPreview({
						name: body.name,
						url: body.url,
						type: body.type,
						extension: body.extension,
					});
					setMediaPreviewOpen(true);
					return;
				}

				setMediaPreviewOpen(false);
				setMediaPreview(null);
				setDocumentPreview({
					id: body.$id,
					name: body.name,
					type: body.extension || body.type || "pdf",
					size: String(body.size ?? "Unknown"),
					url: body.url,
					createdAt: body.$createdAt,
					expiresAt: body.contractExpiryDate || undefined,
					createdBy: body.owner || "Unknown",
					description: body.description || "",
				});
				setDocumentPreviewOpen(true);
			} catch (error) {
				toast({
					title: "Preview failed",
					description: toUserFacingErrorMessage(
						error,
						"I couldn't open that file. Please try again.",
					),
					variant: "destructive",
				});
			}
		},
		[onClose, router, toast],
	);

	const navigate = useCallback(
		(url: string) => {
			const sharedFileId = sharedFileIdFromUrl(url);
			if (sharedFileId) {
				void openSharedFilePreview(sharedFileId);
				return;
			}
			onClose();
			router.push(url);
		},
		[onClose, openSharedFilePreview, router],
	);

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
				// File preview owns Escape while it is open above this dialog.
				if (previewOpen) return;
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
					if (selectedNotification?.actionUrl)
						navigate(selectedNotification.actionUrl);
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
	}, [
		open,
		previewOpen,
		inbox.items,
		inbox.selectedId,
		inbox.selectedIds,
		selectedNotification,
	]);

	useEffect(() => {
		if (selectedNotification) setMobilePane("detail");
	}, [selectedNotification]);

	const unreadCount = inbox.counts?.inboxUnread ?? 0;

	const VIEW_LABELS: Record<typeof inbox.view, string> = {
		inbox: "Inbox",
		action: "Needs action",
		snoozed: "Snoozed",
		done: "Done",
	};
	const GROUP_LABELS: Record<string, string> = {
		contracts: "Contracts",
		licenses: "Licenses",
		audits: "Audits",
		compliance: "Compliance",
		tasks: "Tasks",
		files: "Files",
		system: "System",
		other: "Other",
	};
	// Use the server-side view/group counts (also what drives the bell badge and
	// rail), not inbox.items.length, which is only how many pages have loaded so
	// far and understates the real total once there's more than one page.
	const groupCounts = inbox.counts?.groups;
	const viewTotal = groupCounts
		? inbox.group
			? (groupCounts[inbox.group] ?? inbox.items.length)
			: Object.values(groupCounts).reduce((sum, n) => sum + (n ?? 0), 0)
		: inbox.items.length;
	const footerSummary =
		inbox.selectedIds.length > 0
			? `${inbox.selectedIds.length} selected`
			: inbox.search
				? `${inbox.items.length} ${inbox.items.length === 1 ? "notification" : "notifications"} matching "${inbox.search}"`
				: `${viewTotal} ${viewTotal === 1 ? "notification" : "notifications"} in ${VIEW_LABELS[inbox.view]}${inbox.group ? ` · ${GROUP_LABELS[inbox.group]}` : ""}`;

	return (
		<>
			<AppDialog
				open={open}
				onOpenChange={(isOpen) => {
					// Preview is portaled above this dialog; Radix treats its
					// clicks/Escape as "outside" and would close notifications.
					if (!isOpen && previewOpenRef.current) return;
					if (!isOpen) onClose();
				}}
				size="form"
				className="flex h-[min(880px,92vh)] max-h-[92vh] w-[96vw] max-w-[1200px] flex-col rounded-[24px]"
				icon={<Bell className="h-5 w-5" aria-hidden />}
				title="Notifications"
				description={`${unreadCount} unread notification${unreadCount !== 1 ? "s" : ""}`}
				footer={
					<div className="relative flex w-full flex-col gap-2">
						<p className="w-full truncate border-t border-slate-200 pt-2 text-xs text-slate-400">
							{footerSummary}
						</p>
						{inbox.selectedIds.length > 0 ? (
							<div className="pointer-events-none absolute inset-0 flex items-center justify-center">
								<div
									role="toolbar"
									aria-label={`Bulk actions for ${inbox.selectedIds.length} selected notifications`}
									className="glass-card bg-white/25! pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-full! px-3 py-2 text-slate-700 shadow-lg shadow-slate-900/15"
								>
									<span className="inline-flex items-center gap-2 pr-1">
										<span className="min-w-6 rounded-full border border-[#078FAB]/20 bg-[#078FAB]/10 px-2 py-0.5 text-center text-sm font-semibold text-[#078FAB]">
											{inbox.selectedIds.length}
										</span>
										<span className="text-sm font-medium text-slate-700">
											selected
										</span>
									</span>
									<BulkActionDivider />
									<Button
										size="sm"
										variant="ghost"
										className="h-7 px-2 text-xs"
										disabled={inbox.bulkBusy}
										onClick={() => {
											setBulkKind("read");
											void inbox
												.bulkAction(inbox.selectedIds, "read")
												.finally(() => setBulkKind(null));
										}}
									>
										{inbox.bulkBusy && bulkKind === "read" ? (
											<Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
										) : (
											<Check className="mr-1 h-3.5 w-3.5" />
										)}
										{inbox.bulkBusy && bulkKind === "read"
											? "Marking read…"
											: "Read"}
									</Button>
									<Button
										size="sm"
										variant="ghost"
										className="h-7 px-2 text-xs"
										disabled={inbox.bulkBusy}
										onClick={() => {
											setBulkKind("unread");
											void inbox
												.bulkAction(inbox.selectedIds, "unread")
												.finally(() => setBulkKind(null));
										}}
									>
										{inbox.bulkBusy && bulkKind === "unread" ? (
											<Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
										) : (
											<Bell className="mr-1 h-3.5 w-3.5" />
										)}
										{inbox.bulkBusy && bulkKind === "unread"
											? "Marking unread…"
											: "Unread"}
									</Button>
									<Button
										size="sm"
										variant="ghost"
										className="h-7 px-2 text-xs"
										disabled={inbox.bulkBusy}
										onClick={() => {
											setBulkKind("done");
											void inbox
												.bulkAction(inbox.selectedIds, "done")
												.finally(() => setBulkKind(null));
										}}
									>
										{inbox.bulkBusy && bulkKind === "done" ? (
											<Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
										) : (
											<Check className="mr-1 h-3.5 w-3.5" />
										)}
										{inbox.bulkBusy && bulkKind === "done"
											? "Completing…"
											: "Done"}
									</Button>
									<Button
										size="sm"
										variant="ghost"
										className="h-7 px-2 text-xs text-red-600 hover:text-red-700"
										disabled={inbox.bulkBusy}
										onClick={() => {
											setBulkKind("delete");
											void inbox
												.bulkAction(inbox.selectedIds, "delete")
												.finally(() => setBulkKind(null));
										}}
									>
										{inbox.bulkBusy ? (
											<Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
										) : (
											<Trash2 className="mr-1 h-3.5 w-3.5" />
										)}
										{inbox.bulkBusy ? "Deleting…" : "Delete"}
									</Button>
									<BulkActionDivider />
									<button
										type="button"
										onClick={() => inbox.setSelectedIds([])}
										className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-slate-700 hover:bg-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-blue/40"
									>
										<X className="h-3.5 w-3.5" /> Clear
									</button>
								</div>
							</div>
						) : null}
					</div>
				}
			>
				<Button
					variant="ghost"
					size="icon"
					className="absolute right-12 top-5 z-20 h-7 w-7 text-slate-500 hover:bg-black/[.05] hover:text-slate-700"
					aria-label="Notification settings"
					onClick={() => setShowSettings(true)}
				>
					<Settings2 className="h-4 w-4" />
				</Button>
				<div
					ref={rootRef}
					className="-mx-6 flex h-full min-h-0 flex-1 flex-col overflow-hidden"
				>
					<div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-2.5">
						<SearchField
							ref={searchInputRef}
							value={inbox.search}
							onChange={(e) => inbox.setSearch(e.target.value)}
							placeholder="Search notifications..."
							className="pl-8!"
							containerClassName="h-9 max-w-[420px] flex-1"
						/>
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
								className="shrink-0 border-b border-slate-200 px-4 py-2 text-left text-sm text-navy-blue lg:hidden"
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
								className="shrink-0 border-b border-slate-200 px-4 py-2 text-left text-sm text-navy-blue lg:hidden"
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
									selectedNotification
										? inbox.patchOne(
												selectedNotification.$id,
												{ done: true },
												"Marked done",
											)
										: undefined
								}
								onMoveToInbox={() =>
									selectedNotification
										? inbox.patchOne(selectedNotification.$id, {
												done: false,
											})
										: undefined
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

			<FilePreviewDialog
				open={mediaPreviewOpen && Boolean(mediaPreview)}
				onOpenChange={(next) => {
					if (!next) closeFilePreview();
				}}
				file={mediaPreview}
			/>

			{documentPreview ? (
				<DocumentViewer
					isOpen={documentPreviewOpen}
					onClose={closeFilePreview}
					overlayClassName={PREVIEW_ABOVE_NOTIFICATIONS_Z}
					file={documentPreview}
				/>
			) : null}
		</>
	);
}
