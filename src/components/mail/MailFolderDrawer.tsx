"use client";

import type { LucideIcon } from "lucide-react";
import {
	Archive,
	Ban,
	ChevronDown,
	ChevronRight,
	FileText,
	Folder,
	FolderInput,
	FolderPlus,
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
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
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
import { emptyFolderUrl } from "@/lib/mail/mail-settings-urls";
import type {
	MailFolder,
	MailFolderKind,
	MailFolderTreeSection,
} from "@/lib/mail/folders";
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

function FolderRow({
	folder,
	active,
	collapsed,
	showRowMenu,
	provider,
	onSelect,
	onDropMessage,
	onCreateSubfolder,
	onFolderEmptied,
}: {
	folder: MailFolder;
	active: boolean;
	collapsed: boolean;
	showRowMenu: boolean;
	provider: "gmail" | "outlook";
	onSelect: () => void;
	onDropMessage?: (messageIds: string[], folder: MailFolder) => void;
	onCreateSubfolder: (folder: MailFolder) => void;
	onFolderEmptied: () => void;
}) {
	const { toast } = useToast();
	const [emptying, setEmptying] = useState(false);
	const Icon = folderIcon(folder.kind);
	const junk = folder.kind === "junk";
	const deleted = folder.kind === "deleted";
	const acceptsDrop = Boolean(onDropMessage) && folderAcceptsMailDrop(folder);
	const [dragOver, setDragOver] = useState(false);
	const retentionTip = `CAALM keeps deleted mail here for ${MAIL_DELETED_RETENTION_DAYS} days, then removes it. Your email provider may keep copies longer under its own rules.`;

	const row = (
		<button
			type="button"
			onClick={onSelect}
			aria-label={folder.name}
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
			className={cn(
				"group/row flex w-full min-w-0 items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs font-medium transition-all duration-200 cursor-pointer",
				collapsed && "justify-center px-1",
				active
					? "bg-white text-[#0f5384] shadow-sm"
					: "text-slate-600 hover:bg-white hover:text-slate-800 hover:shadow-sm",
				dragOver && "bg-[#0f5384]/8 text-[#0f5384] shadow-sm",
			)}
		>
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
					<span className="truncate flex-1">{folder.name}</span>
					{showRowMenu ? (
						<DropdownMenu>
							<DropdownMenuTrigger
								className="shad-no-focus inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
								aria-label={`${folder.name} folder actions`}
								onClick={(e) => e.stopPropagation()}
								onPointerDown={(e) => e.stopPropagation()}
								disabled={emptying}
							>
								<Image
									src="/assets/icons/dots.svg"
									alt=""
									width={28}
									height={28}
									className="h-7 w-7"
									unoptimized
								/>
							</DropdownMenuTrigger>
							<AppDropdownMenuContent
								align="end"
								onClick={(e) => e.stopPropagation()}
							>
								<AppDropdownMenuItem
									icon={FolderInput}
									onSelect={() => onCreateSubfolder(folder)}
								>
									Create subfolder
								</AppDropdownMenuItem>
								<DropdownMenuSeparator />
								<AppDropdownMenuItem
									icon={Trash2}
									tone="danger"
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
					{deleted ? (
						<GmailActionTooltip label={retentionTip} side="top" align="start">
							<span
								role="img"
								aria-label="Deleted items retention policy"
								className="inline-flex h-4 w-4 shrink-0 cursor-help items-center justify-center text-slate-400 hover:text-slate-600"
								onClick={(e) => e.stopPropagation()}
								onPointerDown={(e) => e.stopPropagation()}
							>
								<Info className="h-3.5 w-3.5" aria-hidden />
							</span>
						</GmailActionTooltip>
					) : null}
				</>
			) : null}
		</button>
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
	const [subfolderParent, setSubfolderParent] = useState<MailFolder | null>(
		null,
	);

	const loadFolders = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const res = await fetch(foldersUrl);
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Could not load folders");
			}
			setTree({
				accountEmail: data.accountEmail || data.email || accountEmail || "",
				systemFolders: data.systemFolders || [],
				customFolders: data.customFolders || [],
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
	}, [accountEmail, foldersUrl]);

	useEffect(() => {
		void loadFolders();
	}, [loadFolders]);

	const emailLabel =
		tree?.accountEmail ||
		accountEmail ||
		(provider === "gmail" ? "Gmail" : "Outlook");

	return (
		<>
			<aside
				className={cn(
					"flex shrink-0 flex-col overflow-hidden border-r border-slate-200/80 bg-slate-100/80 transition-[width] duration-200",
					open ? "w-[11.5rem]" : "w-12",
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
						<GmailActionTooltip
							label="Compose"
							side={open ? "bottom" : "right"}
						>
							<button
								type="button"
								onClick={onCompose}
								aria-label="Compose"
								className={cn(
									"inline-flex h-8 cursor-pointer items-center justify-center rounded-md text-[#0f5384] hover:bg-white/70",
									open ? "w-auto px-2" : "w-8",
								)}
							>
								<SquarePen className={open ? "h-6 w-6" : "h-4 w-4"} />
							</button>
						</GmailActionTooltip>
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
							className="mb-1 flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-[11px] font-medium text-slate-600 hover:bg-white/60 cursor-pointer"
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
									{tree.systemFolders.map((folder) => (
										<FolderRow
											key={`${folder.kind}-${folder.id}`}
											folder={folder}
											collapsed={!open}
											showRowMenu={open}
											provider={provider}
											active={
												!composeActive &&
												selectedFolder.id === folder.id &&
												selectedFolder.kind === folder.kind
											}
											onSelect={() => onSelectFolder(folder)}
											onDropMessage={onDropMessage}
											onCreateSubfolder={(f) => {
												setSubfolderParent(f);
												setCreateOpen(true);
											}}
											onFolderEmptied={() => void loadFolders()}
										/>
									))}
									{tree.customFolders.length > 0 ? (
										<div className={cn(open && "pt-2")}>
											{open ? (
												<p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
													Folders
												</p>
											) : null}
											{tree.customFolders.map((folder) => (
												<FolderRow
													key={folder.id}
													folder={folder}
													collapsed={!open}
													showRowMenu={open}
													provider={provider}
													active={
														!composeActive && selectedFolder.id === folder.id
													}
													onSelect={() => onSelectFolder(folder)}
													onDropMessage={onDropMessage}
													onCreateSubfolder={(f) => {
														setSubfolderParent(f);
														setCreateOpen(true);
													}}
													onFolderEmptied={() => void loadFolders()}
												/>
											))}
										</div>
									) : null}
								</nav>
							) : null}

							{open ? (
								<button
									type="button"
									onClick={() => {
										setSubfolderParent(null);
										setCreateOpen(true);
									}}
									aria-label="Create new folder"
									className="mt-2 flex w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 cursor-pointer"
								>
									<FolderPlus className="h-3.5 w-3.5 shrink-0" />
									Create new folder
								</button>
							) : (
								<GmailActionTooltip label="Create new folder" side="right">
									<button
										type="button"
										onClick={() => {
										setSubfolderParent(null);
										setCreateOpen(true);
									}}
										aria-label="Create new folder"
										className="mt-2 flex w-full items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-1 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 cursor-pointer"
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
				onOpenChange={(next) => {
					setCreateOpen(next);
					if (!next) setSubfolderParent(null);
				}}
				foldersUrl={foldersUrl}
				parentFolderId={subfolderParent?.id}
				parentFolderName={subfolderParent?.name}
				onCreated={() => {
					void loadFolders();
					setSubfolderParent(null);
				}}
			/>
		</>
	);
}
