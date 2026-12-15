"use client";

import ImageExtension from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
	Bold,
	Check,
	ImageIcon,
	Italic,
	Loader2,
	Pencil,
	Plus,
	Strikethrough,
	Trash2,
} from "lucide-react";
import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useState,
} from "react";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import type { MailboxSignatureItem } from "@/lib/email/mailbox-signatures";
import { sanitizeSignatureHtml } from "@/lib/email/signature";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

type SignatureListItem = Pick<
	MailboxSignatureItem,
	"id" | "name" | "html" | "updatedAt"
>;

export type MailboxSignatureManagerHandle = {
	openManage: () => void;
};

type MailboxSignatureManagerProps = {
	signatureUrl: string;
	orgLogoUrl: string | null;
	orgLogoAlt?: string;
	mailboxEmail?: string | null;
	onActiveSignatureChange: (html: string | null) => void;
	/** When false, only the manage dialog is kept (Settings drawer entry). */
	showSetupBanner?: boolean;
};

type View = "list" | "edit";

function SignatureEditorToolbar({
	editor,
	orgLogoUrl,
	orgLogoAlt,
}: {
	editor: ReturnType<typeof useEditor>;
	orgLogoUrl: string | null;
	orgLogoAlt: string;
}) {
	if (!editor) return null;
	const logoEnabled = Boolean(orgLogoUrl);

	return (
		<div className="flex flex-wrap items-center gap-1 border-b border-slate-200 pb-2">
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className={cn(
					"h-8 w-8 p-0",
					editor.isActive("bold") ? "bg-slate-200" : "",
				)}
				onClick={() => editor.chain().focus().toggleBold().run()}
				title="Bold"
			>
				<Bold className="h-3.5 w-3.5" />
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className={cn(
					"h-8 w-8 p-0",
					editor.isActive("italic") ? "bg-slate-200" : "",
				)}
				onClick={() => editor.chain().focus().toggleItalic().run()}
				title="Italic"
			>
				<Italic className="h-3.5 w-3.5" />
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className={cn(
					"h-8 w-8 p-0",
					editor.isActive("strike") ? "bg-slate-200" : "",
				)}
				onClick={() => editor.chain().focus().toggleStrike().run()}
				title="Strikethrough"
			>
				<Strikethrough className="h-3.5 w-3.5" />
			</Button>
			<div className="mx-1 h-5 w-px bg-slate-200" />
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className="h-8 gap-1.5 px-2"
				disabled={!logoEnabled}
				title={
					logoEnabled
						? "Insert organization logo"
						: "Set an organization logo in Settings first"
				}
				onClick={() => {
					if (!orgLogoUrl) return;
					editor
						.chain()
						.focus()
						.setImage({
							src: orgLogoUrl,
							alt: orgLogoAlt,
						})
						.run();
				}}
			>
				<ImageIcon className="h-3.5 w-3.5" />
				<span className="text-xs">Org logo</span>
			</Button>
		</div>
	);
}

export const MailboxSignatureManager = forwardRef<
	MailboxSignatureManagerHandle,
	MailboxSignatureManagerProps
>(function MailboxSignatureManager(
	{
		signatureUrl,
		orgLogoUrl,
		orgLogoAlt = "Organization logo",
		mailboxEmail,
		onActiveSignatureChange,
		showSetupBanner = true,
	},
	ref,
) {
	const { toast } = useToast();
	const [open, setOpen] = useState(false);
	const [view, setView] = useState<View>("list");
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [signatures, setSignatures] = useState<SignatureListItem[]>([]);
	const [activeId, setActiveId] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [nameError, setNameError] = useState<string | null>(null);

	const editor = useEditor({
		immediatelyRender: false,
		extensions: [
			StarterKit.configure({
				heading: false,
				codeBlock: false,
				blockquote: false,
			}),
			ImageExtension.configure({
				HTMLAttributes: {
					style: "max-height:72px;max-width:180px;",
				},
			}),
			Placeholder.configure({
				placeholder: "Type your signature…",
			}),
		],
		content: "",
		editorProps: {
			attributes: {
				class:
					"min-h-[140px] max-h-[220px] overflow-auto rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none",
			},
		},
	});

	const applyPayload = useCallback(
		(data: {
			signatureHtml?: string | null;
			activeId?: string | null;
			signatures?: SignatureListItem[];
		}) => {
			const items = Array.isArray(data.signatures) ? data.signatures : [];
			setSignatures(items);
			setActiveId(data.activeId ?? null);
			const html =
				typeof data.signatureHtml === "string" && data.signatureHtml.trim()
					? sanitizeSignatureHtml(data.signatureHtml)
					: null;
			onActiveSignatureChange(html);
		},
		[onActiveSignatureChange],
	);

	const loadSignatures = useCallback(async () => {
		setLoading(true);
		try {
			const res = await fetch(signatureUrl);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || "Could not load signatures");
			}
			applyPayload(data);
		} catch (err) {
			toast({
				title: "Signatures unavailable",
				description: toUserFacingErrorMessage(
					err,
					"Could not load mailbox signatures.",
				),
				variant: "destructive",
			});
		} finally {
			setLoading(false);
		}
	}, [signatureUrl, applyPayload, toast]);

	useEffect(() => {
		void loadSignatures();
	}, [loadSignatures]);

	const openCreate = () => {
		setEditingId(null);
		setName("");
		setNameError(null);
		setView("edit");
		setOpen(true);
		queueMicrotask(() => editor?.commands.setContent(""));
	};

	const openEdit = (item: SignatureListItem) => {
		setEditingId(item.id);
		setName(item.name);
		setNameError(null);
		setView("edit");
		setOpen(true);
		queueMicrotask(() =>
			editor?.commands.setContent(item.html || "", { emitUpdate: false }),
		);
	};

	const openManage = useCallback(() => {
		setView("list");
		setOpen(true);
		void loadSignatures();
	}, [loadSignatures]);

	useImperativeHandle(ref, () => ({ openManage }), [openManage]);

	const saveSignature = async () => {
		const trimmedName = name.trim();
		if (!trimmedName) {
			setNameError("Please enter a signature name.");
			return;
		}
		const html = sanitizeSignatureHtml(editor?.getHTML() || "").trim();
		if (!html || html === "<p></p>") {
			toast({
				title: "Add some text",
				description: "Type your signature before saving.",
				variant: "destructive",
			});
			return;
		}
		setSaving(true);
		setNameError(null);
		try {
			const res = await fetch(signatureUrl, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "upsert",
					id: editingId || undefined,
					name: trimmedName,
					html,
				}),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || "Could not save signature");
			}
			applyPayload(data);
			setView("list");
			toast({
				title: editingId ? "Signature updated" : "Signature saved",
				description: "CAALM will use this on your emails when it is selected.",
			});
		} catch (err) {
			toast({
				title: "Save failed",
				description: toUserFacingErrorMessage(
					err,
					"Could not save your signature.",
				),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	const setActive = async (id: string) => {
		setSaving(true);
		try {
			const res = await fetch(signatureUrl, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "setActive", id }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || "Could not select signature");
			}
			applyPayload(data);
		} catch (err) {
			toast({
				title: "Could not select signature",
				description: toUserFacingErrorMessage(err, "Please try again."),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	const removeSignature = async (id: string) => {
		setSaving(true);
		try {
			const res = await fetch(signatureUrl, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "delete", id }),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data.error || "Could not delete signature");
			}
			applyPayload(data);
		} catch (err) {
			toast({
				title: "Could not delete signature",
				description: toUserFacingErrorMessage(err, "Please try again."),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	const hasSignatures = signatures.length > 0;
	/** Only nudge setup when empty; once set, manage via sheet Settings drawer. */
	const showBanner = showSetupBanner && !loading && !hasSignatures;

	return (
		<>
			{showBanner ? (
				<div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
					<p className="text-sm font-medium text-slate-700">Email signature</p>
					<button
						type="button"
						className="shrink-0 text-sm font-medium text-navy hover:underline"
						onClick={openManage}
					>
						Manage
					</button>
				</div>
			) : null}

			<AppDialog
				open={open}
				onOpenChange={(next) => {
					setOpen(next);
					if (!next) setView("list");
				}}
				icon={<Pencil className="h-5 w-5" />}
				title={view === "edit" ? "Edit signature" : "Signatures"}
				description={
					view === "edit"
						? mailboxEmail
							? `For ${mailboxEmail}`
							: "Create a signature CAALM will add to your emails."
						: "Add and choose signatures for your emails. Pick which one is used on new messages."
				}
				size="form"
				pending={saving}
				onBack={
					view === "edit" && hasSignatures
						? () => setView("list")
						: undefined
				}
				footer={
					view === "edit" ? (
						<div className="flex w-full items-center justify-end gap-2">
							<Button
								type="button"
								variant="outline"
								disabled={saving}
								onClick={() => {
									if (hasSignatures) setView("list");
									else setOpen(false);
								}}
							>
								Cancel
							</Button>
							<Button
								type="button"
								disabled={saving || !name.trim()}
								onClick={() => void saveSignature()}
							>
								{saving ? "Saving…" : "Save"}
							</Button>
						</div>
					) : (
						<div className="flex w-full items-center justify-between gap-2">
							<Button
								type="button"
								variant="outline"
								className="gap-1.5"
								onClick={openCreate}
							>
								<Plus className="h-4 w-4" />
								Add signature
							</Button>
							<Button type="button" variant="outline" onClick={() => setOpen(false)}>
								Done
							</Button>
						</div>
					)
				}
			>
				{view === "list" ? (
					<div className="space-y-3">
						{loading ? (
							<p className="flex items-center gap-2 text-sm text-slate-500">
								<Loader2 className="h-4 w-4 animate-spin" />
								Loading…
							</p>
						) : signatures.length === 0 ? (
							<p className="text-sm text-slate-500">
								No signatures yet. Add one to use on your CAALM emails.
							</p>
						) : (
							<ul className="space-y-2">
								{signatures.map((item) => {
									const isActive = item.id === activeId;
									return (
										<li
											key={item.id}
											className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
										>
											<button
												type="button"
												className="min-w-0 flex-1 text-left"
												onClick={() => void setActive(item.id)}
												disabled={saving}
											>
												<div className="flex items-center gap-2">
													<span className="truncate text-sm font-medium text-slate-800">
														{item.name}
													</span>
													{isActive ? (
														<span className="inline-flex items-center gap-0.5 rounded-full bg-navy/10 px-1.5 py-0.5 text-[10px] font-medium text-navy">
															<Check className="h-3 w-3" />
															In use
														</span>
													) : null}
												</div>
											</button>
											<button
												type="button"
												className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-navy"
												aria-label={`Edit ${item.name}`}
												onClick={() => openEdit(item)}
											>
												<Pencil className="h-4 w-4" />
											</button>
											<button
												type="button"
												className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red"
												aria-label={`Delete ${item.name}`}
												disabled={saving}
												onClick={() => void removeSignature(item.id)}
											>
												<Trash2 className="h-4 w-4" />
											</button>
										</li>
									);
								})}
							</ul>
						)}
					</div>
				) : (
					<div className="space-y-3">
						<div>
							<label className="mb-1 block text-xs font-medium text-slate-600">
								Signature name
							</label>
							<Input
								value={name}
								onChange={(e) => {
									setName(e.target.value);
									if (nameError) setNameError(null);
								}}
								placeholder="Add a signature name"
								maxLength={80}
							/>
							{nameError ? (
								<p className="mt-1 text-xs text-amber-700">{nameError}</p>
							) : null}
						</div>
						<div>
							<label className="mb-1 block text-xs font-medium text-slate-600">
								Signature
							</label>
							<SignatureEditorToolbar
								editor={editor}
								orgLogoUrl={orgLogoUrl}
								orgLogoAlt={orgLogoAlt}
							/>
							<div className="mt-2">
								<EditorContent editor={editor} />
							</div>
							{!orgLogoUrl ? (
								<p className="mt-1.5 text-xs text-slate-500">
									Organization logo insert is unavailable until a logo is set in
									Settings.
								</p>
							) : null}
						</div>
					</div>
				)}
			</AppDialog>
		</>
	);
});
