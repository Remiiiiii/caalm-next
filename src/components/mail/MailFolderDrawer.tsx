"use client";

import {
	closestCenter,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { LucideIcon } from "lucide-react";
import {
	Archive,
	Ban,
	Check,
	ChevronDown,
	ChevronRight,
	FileText,
	Folder,
	FolderOpen,
	FolderPlus,
	FolderPlusCorner,
	Inbox,
	Info,
	Loader2,
	PanelLeftClose,
	PanelLeftOpen,
	Send,
	SquarePen,
	Star,
	Trash2,
} from "lucide-react";
import {
	type CSSProperties,
	type FocusEvent,
	type KeyboardEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { GmailActionTooltip } from "@/components/gmail/GmailActionTooltip";
import { MailCreateFolderDialog } from "@/components/mail/MailCreateFolderDialog";
import {
	AppDropdownMenuContent,
	AppDropdownMenuItem,
	DropdownMenu,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { MAIL_DELETED_RETENTION_DAYS } from "@/lib/mail/deleted-items-policy";
import {
	applyFolderOrder,
	readSavedFolderOrder,
	writeSavedFolderOrder,
} from "@/lib/mail/folder-order";
import type {
	MailFolder,
	MailFolderKind,
	MailFolderTreeSection,
} from "@/lib/mail/folders";
import { emptyFolderUrl } from "@/lib/mail/mail-settings-urls";
import {
	folderAcceptsMailDrop,
	MAIL_MESSAGE_DRAG_TYPE,
	parseMailMessageDragPayload,
} from "@/lib/mail/move-to-folder";
import { cn } from "@/lib/utils";

interface MailFolderDrawerProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	provider: "gmail" | "outlook";
	foldersUrl: string;
	accountEmail?: string;
	selectedFolder: MailFolder;
	onSelectFolder: (folder: MailFolder) => void;
	onCompose: () => void;
	composeActive?: boolean;
	/** Drop dragged message(s) onto a folder row. */
	onDropMessage?: (messageIds: string[], folder: MailFolder) => void;
	className?: string;
}

function folderRowKey(folder: Pick<MailFolder, "kind" | "id">): string {
	return `${folder.kind}-${folder.id}`;
}

function folderIcon(kind: MailFolderKind): LucideIcon {
	switch (kind) {
		case "inbox":
			return Inbox;
		case "drafts":
			return FileText;
		case "sent":
			return Send;
		case "archive":
			return Archive;
		case "junk":
			return Ban;
		case "deleted":
			return Trash2;
		case "starred":
			return Star;
		default:
			return Folder;
	}
}

function FilledVerticalDots({ className }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="currentColor"
			className={className}
			aria-hidden="true"
		>
			<circle cx="8" cy="3.25" r="1.25" />
			<circle cx="8" cy="8" r="1.25" />
			<circle cx="8" cy="12.75" r="1.25" />
		</svg>
	);
}

function InlineSubfolderInput({
	parentFolder,
	foldersUrl,
	depth = 1,
	onCreated,
	onCancel,
}: {
	parentFolder: MailFolder;
	foldersUrl: string;
	depth?: number;
	onCreated: () => void;
	onCancel: () => void;
}) {
	const { toast } = useToast();
	const [name, setName] = useState("");
	const [saving, setSaving] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			inputRef.current?.focus();
		});
		return () => cancelAnimationFrame(frame);
	}, []);

	const handleSubmit = async () => {
		const trimmed = name.trim();
		if (!trimmed || saving) {
			if (!trimmed) onCancel();
			return;
		}
		setSaving(true);
		try {
			const res = await fetch(foldersUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: trimmed,
					parentFolderId: parentFolder.id,
				}),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || "Could not create subfolder");
			}
			toast({
				title: "Subfolder created",
				description: `"${trimmed}" was added.`,
			});
			onCreated();
		} catch (err) {
			toast({
				title: "Could not create subfolder",
				description: toUserFacingErrorMessage(
					err,
					"Could not create the folder. Please try again.",
				),
				variant: "destructive",
			});
			setSaving(false);
			inputRef.current?.focus();
		}
	};

	const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
		if (saving) return;
		if (
			e.relatedTarget instanceof Node &&
			containerRef.current?.contains(e.relatedTarget)
		) {
			return;
		}
		onCancel();
	};

	const hasValue = name.trim().length > 0;

	return (
		<div
			ref={containerRef}
			onBlur={handleBlur}
			onPointerDown={(e) => e.stopPropagation()}
			style={{ paddingLeft: `${8 + Math.min(depth, 4) * 14}px` }}
			className="flex items-center gap-1.5 py-1 pr-0.5"
		>
			<Folder className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
			<div className="flex h-7 min-w-0 flex-1 items-center rounded-md border-[0.25px] border-slate-300 bg-white pl-2 pr-0.5 transition-colors hover:border-blue-300 focus-within:border-[#078FAB] focus-within:ring-1 focus-within:ring-[#078FAB]/30">
				<input
					ref={inputRef}
					type="text"
					value={name}
					disabled={saving}
					onChange={(e) => setName(e.target.value)}
					aria-label={`New subfolder name under ${parentFolder.name}`}
					placeholder="Subfolder name"
					className="min-w-0 flex-1 border-0 bg-transparent text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							void handleSubmit();
						} else if (e.key === "Escape") {
							e.preventDefault();
							e.stopPropagation();
							onCancel();
						}
					}}
				/>
				<button
					type="button"
					aria-label="Create subfolder"
					disabled={saving || !hasValue}
					// Keep focus on the input so blur does not cancel before click submits.
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => void handleSubmit()}
					className={cn(
						"inline-flex h-6 w-6 shrink-0 items-center justify-center rounded transition-colors",
						hasValue && !saving
							? "cursor-pointer text-navy-blue hover:bg-blue-50"
							: "cursor-default text-slate-400 opacity-50",
					)}
				>
					{saving ? (
						<Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
					) : (
						<Check className="h-3.5 w-3.5" aria-hidden />
					)}
				</button>
			</div>
		</div>
	);
}

function FolderRow({
	folder,
	active,
	collapsed,
	showRowMenu,
	provider,
	depth = 0,
	hasChildren = false,
	isExpanded = false,
	reserveChevronSpace = false,
	isDragging,
	dragAttributes,
	dragListeners,
	onSelect,
	onToggleExpand,
	onDropMessage,
	onCreateSubfolder,
	onFolderEmptied,
}: {
	folder: MailFolder;
	active: boolean;
	collapsed: boolean;
	showRowMenu: boolean;
	provider: "gmail" | "outlook";
	depth?: number;
	hasChildren?: boolean;
	isExpanded?: boolean;
	reserveChevronSpace?: boolean;
	isDragging?: boolean;
	dragAttributes?: ReturnType<typeof useSortable>["attributes"];
	dragListeners?: ReturnType<typeof useSortable>["listeners"];
	onSelect: () => void;
	onToggleExpand?: () => void;
	onDropMessage?: (messageIds: string[], folder: MailFolder) => void;
	onCreateSubfolder: (folder: MailFolder) => void;
	onFolderEmptied: () => void;
}) {
	const { toast } = useToast();
	const [emptying, setEmptying] = useState(false);
	const openingSubfolderRef = useRef(false);
	const Icon = folderIcon(folder.kind);
	const junk = folder.kind === "junk";
	const deleted = folder.kind === "deleted";
	const acceptsDrop = Boolean(onDropMessage) && folderAcceptsMailDrop(folder);
	const [dragOver, setDragOver] = useState(false);
	const retentionTip = `CAALM keeps deleted mail in Trash for ${MAIL_DELETED_RETENTION_DAYS} days, then removes it. Your email provider may keep copies longer under its own rules.`;

	const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		if (e.target !== e.currentTarget) return;
		if (e.key === "Enter" && !isDragging) {
			e.preventDefault();
			onSelect();
			return;
		}
		dragListeners?.onKeyDown?.(e);
	};

	const row = (
		<div
			role="button"
			tabIndex={0}
			{...(!collapsed ? dragAttributes : undefined)}
			{...(!collapsed ? dragListeners : undefined)}
			onClick={() => {
				if (isDragging) return;
				onSelect();
			}}
			onKeyDown={handleKeyDown}
			aria-label={folder.name}
			aria-current={active ? "page" : undefined}
			onDragEnter={
				acceptsDrop
					? (e) => {
							e.preventDefault();
							setDragOver(true);
						}
					: undefined
			}
			onDragOver={
				acceptsDrop
					? (e) => {
							e.preventDefault();
							e.dataTransfer.dropEffect = "move";
							setDragOver(true);
						}
					: undefined
			}
			onDragLeave={
				acceptsDrop
					? (e) => {
							if (e.currentTarget.contains(e.relatedTarget as Node)) return;
							setDragOver(false);
						}
					: undefined
			}
			onDrop={
				acceptsDrop
					? (e) => {
							e.preventDefault();
							setDragOver(false);
							const payload = parseMailMessageDragPayload(
								e.dataTransfer.getData(MAIL_MESSAGE_DRAG_TYPE) ||
									e.dataTransfer.getData("text/plain"),
							);
							if (!payload) return;
							onDropMessage?.(payload.messageIds, folder);
						}
					: undefined
			}
			style={
				!collapsed && depth > 0
					? { paddingLeft: `${8 + Math.min(depth, 4) * 14}px` }
					: undefined
			}
			className={cn(
				"group/row flex w-full min-w-0 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-xs font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-blue/40",
				isDragging ? "cursor-grabbing opacity-60 shadow-sm" : "cursor-pointer",
				collapsed && "justify-center px-1",
				active
					? "bg-white text-navy-blue shadow-sm"
					: "text-slate-600 hover:bg-white hover:text-slate-700 hover:shadow-sm",
				dragOver && "bg-navy-blue/8 text-navy-blue shadow-sm",
			)}
		>
			{!collapsed && hasChildren ? (
				<button
					type="button"
					aria-label={
						isExpanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`
					}
					aria-expanded={isExpanded}
					onClick={(e) => {
						e.stopPropagation();
						onToggleExpand?.();
					}}
					onPointerDown={(e) => e.stopPropagation()}
					className="inline-flex h-4 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded text-slate-400 hover:text-slate-700"
				>
					{isExpanded ? (
						<ChevronDown className="h-3 w-3" aria-hidden />
					) : (
						<ChevronRight className="h-3 w-3" aria-hidden />
					)}
				</button>
			) : !collapsed && reserveChevronSpace ? (
				<span className="h-4 w-3.5 shrink-0" aria-hidden />
			) : null}
			<span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
				{junk ? (
					<>
						<Folder className="h-3.5 w-3.5" aria-hidden />
						<Ban
							className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5"
							aria-hidden
						/>
					</>
				) : (
					<Icon className="h-3.5 w-3.5" aria-hidden />
				)}
			</span>
			{!collapsed ? (
				<>
					<span className="min-w-0 flex-1 truncate">{folder.name}</span>
					{deleted ? (
						<GmailActionTooltip label={retentionTip} side="top" align="start">
							<span
								role="img"
								aria-label="Trash retention policy"
								className="inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center text-slate-400 hover:text-slate-600"
								onClick={(e) => e.stopPropagation()}
								onPointerDown={(e) => e.stopPropagation()}
							>
								<Info className="h-3.5 w-3.5" aria-hidden />
							</span>
						</GmailActionTooltip>
					) : null}
					{typeof folder.itemCount === "number" ? (
						<span className="shrink-0 tabular-nums text-[11px] font-normal text-slate-400">
							{folder.itemCount.toLocaleString()}
						</span>
					) : null}
					{showRowMenu ? (
						<DropdownMenu>
							<DropdownMenuTrigger
								className="shad-no-focus inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent text-slate-500 opacity-0 transition-opacity hover:text-slate-700 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
								aria-label={`${folder.name} folder actions`}
								onClick={(e) => e.stopPropagation()}
								onPointerDown={(e) => e.stopPropagation()}
								disabled={emptying}
							>
								<FilledVerticalDots className="h-3.5 w-3.5" />
							</DropdownMenuTrigger>
							<AppDropdownMenuContent
								align="end"
								onClick={(e) => e.stopPropagation()}
								onCloseAutoFocus={(e) => {
									// Keep focus from jumping back to the trigger while opening the inline subfolder input.
									if (openingSubfolderRef.current) {
										e.preventDefault();
										openingSubfolderRef.current = false;
									}
								}}
							>
								<AppDropdownMenuItem
									icon={FolderPlusCorner}
									onSelect={() => {
										openingSubfolderRef.current = true;
										onCreateSubfolder(folder);
									}}
								>
									Create subfolder
								</AppDropdownMenuItem>
								<DropdownMenuSeparator />
								<AppDropdownMenuItem
									icon={FolderOpen}
									iconClassName="rotate-180"
									onSelect={() => {
										const ok = window.confirm(
											`Empty "${folder.name}"? Messages will be removed from this folder in your mailbox.`,
										);
										if (!ok) return;
										setEmptying(true);
										void fetch(emptyFolderUrl(provider, folder.id), {
											method: "POST",
											headers: { "Content-Type": "application/json" },
											body: JSON.stringify({ folderName: folder.name }),
										})
											.then(async (res) => {
												const data = await res.json().catch(() => ({}));
												if (!res.ok) {
													throw new Error(data.error || "Empty failed");
												}
												toast({
													title: "Folder emptied",
													description: `${folder.name} was cleared.`,
												});
												onFolderEmptied();
											})
											.catch((err) => {
												toast({
													title: "Could not empty folder",
													description: toUserFacingErrorMessage(
														err,
														"Please try again.",
													),
													variant: "destructive",
												});
											})
											.finally(() => setEmptying(false));
									}}
								>
									Empty folder
								</AppDropdownMenuItem>
							</AppDropdownMenuContent>
						</DropdownMenu>
					) : null}
				</>
			) : null}
		</div>
	);

	if (!collapsed) return row;
	return (
		<GmailActionTooltip
			label={deleted ? `${folder.name}. ${retentionTip}` : folder.name}
			side="right"
		>
			{row}
		</GmailActionTooltip>
	);
}

function SortableFolderItem({
	id,
	disabled,
	children,
	after,
}: {
	id: string;
	disabled: boolean;
	children: (props: {
		isDragging: boolean;
		attributes: ReturnType<typeof useSortable>["attributes"];
		listeners: ReturnType<typeof useSortable>["listeners"];
	}) => ReactNode;
	after?: ReactNode;
}) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id, disabled });

	const style: CSSProperties = {
		transform: CSS.Transform.toString(transform),
		transition,
	};

	return (
		<div
			ref={setNodeRef}
			style={style}
			className={cn(isDragging && "relative z-10")}
		>
			{children({ isDragging, attributes, listeners })}
			{after}
		</div>
	);
}

export function MailFolderDrawer({
	open,
	onOpenChange,
	provider,
	foldersUrl,
	accountEmail,
	selectedFolder,
	onSelectFolder,
	onCompose,
	composeActive,
	onDropMessage,
	className,
}: MailFolderDrawerProps) {
	const [accountExpanded, setAccountExpanded] = useState(true);
	const [tree, setTree] = useState<MailFolderTreeSection | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [createOpen, setCreateOpen] = useState(false);
	const [inlineSubfolderParentKey, setInlineSubfolderParentKey] = useState<
		string | null
	>(null);
	const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(
		() => new Set(),
	);
	const lastDragEndAtRef = useRef(0);

	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	useEffect(() => {
		if (!open) {
			setInlineSubfolderParentKey(null);
		}
	}, [open]);

	const loadFolders = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const res = await fetch(foldersUrl);
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Could not load folders");
			}
			const resolvedEmail =
				data.accountEmail || data.email || accountEmail || "";
			const savedOrder = readSavedFolderOrder(provider, resolvedEmail);
			const systemFolders = applyFolderOrder(
				(data.systemFolders || []) as MailFolder[],
				savedOrder?.system,
			);
			const customFolders = applyFolderOrder(
				(data.customFolders || []) as MailFolder[],
				savedOrder?.custom,
			);
			setTree({
				accountEmail: resolvedEmail,
				systemFolders,
				customFolders,
			});
		} catch (err) {
			setError(
				toUserFacingErrorMessage(
					err,
					"Could not load folders. Please try again.",
				),
			);
		} finally {
			setLoading(false);
		}
	}, [accountEmail, foldersUrl, provider]);

	useEffect(() => {
		void loadFolders();
	}, [loadFolders]);

	const { rootCustomFolders, childrenByParentId } = useMemo(() => {
		const children = new Map<string, MailFolder[]>();
		const roots: MailFolder[] = [];
		if (!tree) {
			return { rootCustomFolders: roots, childrenByParentId: children };
		}
		const knownIds = new Set<string>();
		for (const f of tree.systemFolders) knownIds.add(f.id);
		for (const f of tree.customFolders) knownIds.add(f.id);

		for (const folder of tree.customFolders) {
			if (
				folder.parentId &&
				folder.parentId !== folder.id &&
				knownIds.has(folder.parentId)
			) {
				const list = children.get(folder.parentId);
				if (list) {
					list.push(folder);
				} else {
					children.set(folder.parentId, [folder]);
				}
			} else {
				roots.push(folder);
			}
		}
		return { rootCustomFolders: roots, childrenByParentId: children };
	}, [tree]);

	const hasAnySubfolders = childrenByParentId.size > 0;

	const toggleFolderExpanded = useCallback((folderId: string) => {
		setExpandedFolderIds((prev) => {
			const next = new Set(prev);
			if (next.has(folderId)) {
				next.delete(folderId);
			} else {
				next.add(folderId);
			}
			return next;
		});
	}, []);

	const systemFolderIds = useMemo(
		() => (tree?.systemFolders ?? []).map((f) => f.id),
		[tree?.systemFolders],
	);
	const customFolderIds = useMemo(
		() => rootCustomFolders.map((f) => f.id),
		[rootCustomFolders],
	);

	const handleReorder = useCallback(
		(section: "system" | "custom", event: DragEndEvent) => {
			lastDragEndAtRef.current = Date.now();
			const { active, over } = event;
			if (!over || active.id === over.id) return;
			setTree((prev) => {
				if (!prev) return prev;
				if (section === "system") {
					const list = prev.systemFolders;
					const oldIndex = list.findIndex((f) => f.id === String(active.id));
					const newIndex = list.findIndex((f) => f.id === String(over.id));
					if (oldIndex === -1 || newIndex === -1) return prev;
					const reordered = arrayMove(list, oldIndex, newIndex);
					const nextTree: MailFolderTreeSection = {
						...prev,
						systemFolders: reordered,
					};
					writeSavedFolderOrder(provider, prev.accountEmail || accountEmail, {
						system: reordered.map((f) => f.id),
						custom: nextTree.customFolders.map((f) => f.id),
					});
					return nextTree;
				}
				const knownIds = new Set<string>();
				for (const f of prev.systemFolders) knownIds.add(f.id);
				for (const f of prev.customFolders) knownIds.add(f.id);
				const roots = prev.customFolders.filter(
					(f) =>
						!f.parentId || f.parentId === f.id || !knownIds.has(f.parentId),
				);
				const nested = prev.customFolders.filter(
					(f) => f.parentId && f.parentId !== f.id && knownIds.has(f.parentId),
				);
				const oldIndex = roots.findIndex((f) => f.id === String(active.id));
				const newIndex = roots.findIndex((f) => f.id === String(over.id));
				if (oldIndex === -1 || newIndex === -1) return prev;
				const reorderedRoots = arrayMove(roots, oldIndex, newIndex);
				const nextCustom = [...reorderedRoots, ...nested];
				writeSavedFolderOrder(provider, prev.accountEmail || accountEmail, {
					system: prev.systemFolders.map((f) => f.id),
					custom: reorderedRoots.map((f) => f.id),
				});
				return { ...prev, customFolders: nextCustom };
			});
		},
		[accountEmail, provider],
	);

	const emailLabel =
		tree?.accountEmail ||
		accountEmail ||
		(provider === "gmail" ? "Gmail" : "Outlook");

	const renderSubtree = (
		folder: MailFolder,
		depth: number,
		visited: Set<string>,
	): ReactNode => {
		if (!open || depth > 10) return null;
		const rowKey = folderRowKey(folder);
		const isCreatingHere = inlineSubfolderParentKey === rowKey;
		const childFolders = childrenByParentId.get(folder.id) ?? [];
		const isExpanded = expandedFolderIds.has(folder.id);
		if (!isCreatingHere && (!isExpanded || childFolders.length === 0)) {
			return null;
		}
		return (
			<>
				{isCreatingHere ? (
					<InlineSubfolderInput
						parentFolder={folder}
						foldersUrl={foldersUrl}
						depth={depth}
						onCreated={() => {
							setInlineSubfolderParentKey(null);
							setExpandedFolderIds((prev) => {
								const next = new Set(prev);
								next.add(folder.id);
								return next;
							});
							void loadFolders();
						}}
						onCancel={() => setInlineSubfolderParentKey(null)}
					/>
				) : null}
				{isExpanded
					? childFolders.map((child) => {
							if (visited.has(child.id)) return null;
							const nextVisited = new Set(visited);
							nextVisited.add(child.id);
							const childKey = folderRowKey(child);
							const grandChildren = childrenByParentId.get(child.id) ?? [];
							const childExpanded = expandedFolderIds.has(child.id);
							return (
								<div key={childKey}>
									<FolderRow
										folder={child}
										collapsed={false}
										showRowMenu={open}
										provider={provider}
										depth={depth}
										hasChildren={grandChildren.length > 0}
										isExpanded={childExpanded}
										reserveChevronSpace={hasAnySubfolders}
										onToggleExpand={() => toggleFolderExpanded(child.id)}
										active={!composeActive && selectedFolder.id === child.id}
										onSelect={() => {
											if (Date.now() - lastDragEndAtRef.current < 150) return;
											onSelectFolder(child);
										}}
										onDropMessage={onDropMessage}
										onCreateSubfolder={(f) =>
											setInlineSubfolderParentKey(folderRowKey(f))
										}
										onFolderEmptied={() => void loadFolders()}
									/>
									{renderSubtree(child, depth + 1, nextVisited)}
								</div>
							);
						})
					: null}
			</>
		);
	};

	const renderFolderItem = (folder: MailFolder, isSystem: boolean) => {
		const rowKey = folderRowKey(folder);
		const childFolders = childrenByParentId.get(folder.id) ?? [];
		const isExpanded = expandedFolderIds.has(folder.id);
		const visited = new Set([folder.id]);
		return (
			<SortableFolderItem
				key={rowKey}
				id={folder.id}
				disabled={!open}
				after={renderSubtree(folder, 1, visited)}
			>
				{({ isDragging, attributes, listeners }) => (
					<FolderRow
						folder={folder}
						collapsed={!open}
						showRowMenu={open}
						provider={provider}
						depth={0}
						hasChildren={childFolders.length > 0}
						isExpanded={isExpanded}
						reserveChevronSpace={hasAnySubfolders}
						onToggleExpand={() => toggleFolderExpanded(folder.id)}
						isDragging={isDragging}
						dragAttributes={attributes}
						dragListeners={listeners}
						active={
							!composeActive &&
							selectedFolder.id === folder.id &&
							(!isSystem || selectedFolder.kind === folder.kind)
						}
						onSelect={() => {
							if (Date.now() - lastDragEndAtRef.current < 150) return;
							onSelectFolder(folder);
						}}
						onDropMessage={onDropMessage}
						onCreateSubfolder={(f) =>
							setInlineSubfolderParentKey(folderRowKey(f))
						}
						onFolderEmptied={() => void loadFolders()}
					/>
				)}
			</SortableFolderItem>
		);
	};

	return (
		<>
			<aside
				className={cn(
					"flex shrink-0 flex-col overflow-hidden border-r border-slate-200/80 bg-slate-100/80 transition-[width] duration-200",
					open ? "w-56" : "w-12",
					className,
				)}
			>
				<div className="flex min-h-0 flex-1 flex-col px-2 py-2">
					<div
						className={cn(
							"mb-2 flex items-center",
							open ? "justify-between" : "flex-col gap-1",
						)}
					>
						{!open ? (
							<GmailActionTooltip label="Expand" side="right">
								<button
									type="button"
									onClick={() => onOpenChange(true)}
									aria-label="Expand folder list"
									aria-pressed={false}
									className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-600 hover:bg-white/70"
								>
									<PanelLeftOpen className="h-4 w-4" />
								</button>
							</GmailActionTooltip>
						) : null}
						<button
							type="button"
							onClick={onCompose}
							aria-label="New mail"
							className={cn(
								"inline-flex h-8 cursor-pointer items-center justify-center rounded-md text-navy-blue hover:bg-white/70",
								open ? "w-auto gap-1.5 px-2 text-xs font-medium" : "w-8",
							)}
						>
							<SquarePen
								className={open ? "h-6 w-6 shrink-0" : "h-4 w-4 shrink-0"}
								aria-hidden
							/>
							{open ? <span>New mail</span> : null}
						</button>
						{open ? (
							<GmailActionTooltip label="Collapse" side="bottom">
								<button
									type="button"
									onClick={() => onOpenChange(false)}
									aria-label="Collapse folder list"
									aria-pressed={true}
									className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-600 hover:bg-white/70"
								>
									<PanelLeftClose className="h-4 w-4" />
								</button>
							</GmailActionTooltip>
						) : null}
					</div>

					{open ? (
						<button
							type="button"
							onClick={() => setAccountExpanded((v) => !v)}
							className="mb-1 flex w-full cursor-pointer items-center gap-1 rounded-md px-1 py-1 text-left text-[11px] font-medium text-slate-600 hover:bg-white/60"
							aria-expanded={accountExpanded}
						>
							{accountExpanded ? (
								<ChevronDown className="h-3 w-3 shrink-0" />
							) : (
								<ChevronRight className="h-3 w-3 shrink-0" />
							)}
							<span className="truncate">{emailLabel}</span>
						</button>
					) : null}

					{(open ? accountExpanded : true) ? (
						<div className="min-h-0 flex-1 overflow-y-auto">
							{loading ? (
								<div className="flex items-center justify-center gap-2 py-6 text-slate-500">
									<Loader2 className="h-4 w-4 animate-spin" />
								</div>
							) : error ? (
								open ? (
									<p className="px-1 py-2 text-[11px] text-red">{error}</p>
								) : null
							) : tree ? (
								<nav aria-label="Mail folders" className="space-y-0.5">
									<DndContext
										sensors={sensors}
										collisionDetection={closestCenter}
										onDragEnd={(event) => handleReorder("system", event)}
									>
										<SortableContext
											items={systemFolderIds}
											strategy={verticalListSortingStrategy}
										>
											{tree.systemFolders.map((folder) =>
												renderFolderItem(folder, true),
											)}
										</SortableContext>
									</DndContext>
									{rootCustomFolders.length > 0 ? (
										<div className={cn(open && "pt-2")}>
											{open ? (
												<p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
													Folders
												</p>
											) : null}
											<DndContext
												sensors={sensors}
												collisionDetection={closestCenter}
												onDragEnd={(event) => handleReorder("custom", event)}
											>
												<SortableContext
													items={customFolderIds}
													strategy={verticalListSortingStrategy}
												>
													{rootCustomFolders.map((folder) =>
														renderFolderItem(folder, false),
													)}
												</SortableContext>
											</DndContext>
										</div>
									) : null}
								</nav>
							) : null}

							{open ? (
								<button
									type="button"
									onClick={() => setCreateOpen(true)}
									aria-label="Create new folder"
									className="mt-2 flex w-full cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50"
								>
									<FolderPlus className="h-3.5 w-3.5 shrink-0" />
									Create new folder
								</button>
							) : (
								<GmailActionTooltip label="Create new folder" side="right">
									<button
										type="button"
										onClick={() => setCreateOpen(true)}
										aria-label="Create new folder"
										className="mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-1 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50"
									>
										<FolderPlus className="h-3.5 w-3.5 shrink-0" />
									</button>
								</GmailActionTooltip>
							)}
						</div>
					) : null}

					{composeActive && open ? (
						<p className="mt-2 px-1 text-[10px] text-slate-500">Composing</p>
					) : null}
				</div>
			</aside>

			<MailCreateFolderDialog
				open={createOpen}
				onOpenChange={setCreateOpen}
				foldersUrl={foldersUrl}
				onCreated={() => {
					void loadFolders();
				}}
			/>
		</>
	);
}
