"use client";

import { FolderPlus, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import { Input } from "@/components/ui/input";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

interface MailCreateFolderDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	foldersUrl: string;
	onCreated: () => void;
	parentFolderId?: string;
	parentFolderName?: string;
}

export function MailCreateFolderDialog({
	open,
	onOpenChange,
	foldersUrl,
	onCreated,
	parentFolderId,
	parentFolderName,
}: MailCreateFolderDialogProps) {
	const [name, setName] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!open) {
			setName("");
			setError(null);
			setSaving(false);
		}
	}, [open]);

	const handleSubmit = async () => {
		const trimmed = name.trim();
		if (!trimmed) {
			setError("Enter a folder name");
			return;
		}
		setSaving(true);
		setError(null);
		try {
			const res = await fetch(foldersUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: trimmed,
					...(parentFolderId ? { parentFolderId } : {}),
				}),
			});
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Could not create folder");
			}
			onCreated();
			onOpenChange(false);
		} catch (err) {
			setError(
				toUserFacingErrorMessage(
					err,
					"Could not create the folder. Please try again.",
				),
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<AppDialog
			open={open}
			onOpenChange={(next) => {
				if (saving) return;
				onOpenChange(next);
			}}
			size="form"
			icon={<FolderPlus className="h-5 w-5" />}
			title={parentFolderId ? "Create subfolder" : "Create new folder"}
			description={
				parentFolderName
					? `Inside "${parentFolderName}". The folder syncs with your mailbox.`
					: "The folder syncs with your mailbox and appears in Outlook or Gmail too."
			}
			footer={
				<>
					<Button
						type="button"
						variant="ghost"
						className={DIALOG_CANCEL_BTN_CLASS}
						disabled={saving}
						onClick={() => onOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						className="btn-primary"
						disabled={saving}
						onClick={() => void handleSubmit()}
					>
						{saving ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<FolderPlus className="h-4 w-4" />
						)}
						{saving ? "Creating…" : "Create folder"}
					</Button>
				</>
			}
		>
			<div className="space-y-2">
				<label htmlFor="mail-new-folder-name" className="text-sm text-slate-700">
					Folder name
				</label>
				<Input
					id="mail-new-folder-name"
					value={name}
					onChange={(e) => setName(e.target.value)}
					placeholder="Projects"
					className="border-[0.25px] border-slate-300"
					disabled={saving}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							void handleSubmit();
						}
					}}
				/>
				{error ? (
					<p className="text-sm text-red" role="alert">
						{error}
					</p>
				) : null}
			</div>
		</AppDialog>
	);
}