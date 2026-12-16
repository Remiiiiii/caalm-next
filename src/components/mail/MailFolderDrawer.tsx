"use client";

import {
	Archive,
	Ban,
	ChevronDown,
	ChevronRight,
	FileText,
	Folder,
	FolderPlus,
	Inbox,
	Loader2,
	PenLine,
	Send,
	Star,
	Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { MailCreateFolderDialog } from "@/components/mail/MailCreateFolderDialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MailFolder, MailFolderKind, MailFolderTreeSection } from "@/lib/mail/folders";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

interface MailFolderDrawerProps {
	open: boolean;
	provider: "gmail" | "outlook";
	foldersUrl: string;
	accountEmail?: string;
	selectedFolder: MailFolder;
	onSelectFolder: (folder: MailFolder) => void;
	onCompose: () => void;
	composeActive?: boolean;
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
	onSelect,
}: {
	folder: MailFolder;
	active: boolean;
	onSelect: () => void;
}) {
	const Icon = folderIcon(folder.kind);
	const junk = folder.kind === "junk";
	return (
		<button
			type="button"
			onClick={onSelect}
			className={cn(
				"flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors duration-200 cursor-pointer",
				active
					? "bg-white text-[#0f5384] shadow-sm"
					: "text-slate-600 hover:bg-white/70 hover:text-slate-800",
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
			<span className="truncate">{folder.name}</span>
		</button>
	);
}

export function MailFolderDrawer({
	open,
	provider,
	foldersUrl,
	accountEmail,
	selectedFolder,
	onSelectFolder,
	onCompose,
	composeActive,
	className,
}: MailFolderDrawerProps) {
	const [accountExpanded, setAccountExpanded] = useState(true);
	const [tree, setTree] = useState<MailFolderTreeSection | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [createOpen, setCreateOpen] = useState(false);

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
		if (!open) return;
		void loadFolders();
	}, [open, loadFolders]);

	const emailLabel =
		tree?.accountEmail || accountEmail || (provider === "gmail" ? "Gmail" : "Outlook");

	return (
		<>
			<aside
				className={cn(
					"flex shrink-0 flex-col overflow-hidden border-r border-slate-200/80 bg-slate-100/80 transition-[width] duration-200",
					open ? "w-[11.5rem]" : "w-0 border-r-0",
					className,
				)}
				aria-hidden={!open}
			>
				<div className={cn("flex min-h-0 flex-1 flex-col px-2 py-2", !open && "hidden")}>
					<Button
						type="button"
						className="btn-primary mb-2 w-full px-2 text-xs"
						onClick={onCompose}
					>
						<PenLine className="h-3.5 w-3.5" />
						Compose
					</Button>

					<button
						type="button"
						onClick={() => setAccountExpanded((v) => !v)}
						className="mb-1 flex w-full items-center gap-1 rounded-lg px-1 py-1 text-left text-[11px] font-medium text-slate-600 hover:bg-white/60 cursor-pointer"
						aria-expanded={accountExpanded}
					>
						{accountExpanded ? (
							<ChevronDown className="h-3 w-3 shrink-0" />
						) : (
							<ChevronRight className="h-3 w-3 shrink-0" />
						)}
						<span className="truncate">{emailLabel}</span>
					</button>

					{accountExpanded ? (
						<div className="min-h-0 flex-1 overflow-y-auto">
							{loading ? (
								<div className="flex items-center justify-center gap-2 py-6 text-slate-500">
									<Loader2 className="h-4 w-4 animate-spin" />
								</div>
							) : error ? (
								<p className="px-1 py-2 text-[11px] text-red">{error}</p>
							) : tree ? (
								<nav aria-label="Mail folders" className="space-y-0.5">
									{tree.systemFolders.map((folder) => (
										<FolderRow
											key={`${folder.kind}-${folder.id}`}
											folder={folder}
											active={
												!composeActive &&
												selectedFolder.id === folder.id &&
												selectedFolder.kind === folder.kind
											}
											onSelect={() => onSelectFolder(folder)}
										/>
									))}
									{tree.customFolders.length > 0 ? (
										<div className="pt-2">
											<p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
												Folders
											</p>
											{tree.customFolders.map((folder) => (
												<FolderRow
													key={folder.id}
													folder={folder}
													active={
														!composeActive && selectedFolder.id === folder.id
													}
													onSelect={() => onSelectFolder(folder)}
												/>
											))}
										</div>
									) : null}
								</nav>
							) : null}

							<button
								type="button"
								onClick={() => setCreateOpen(true)}
								className="mt-2 flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 cursor-pointer"
							>
								<FolderPlus className="h-3.5 w-3.5 shrink-0" />
								Create new folder
							</button>
						</div>
					) : null}

					{composeActive ? (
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