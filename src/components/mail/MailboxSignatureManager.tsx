"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
	Check,
	Loader2,
	Pencil,
	Plus,
	Save,
	Trash2,
} from "lucide-react";
import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { useForm } from "react-hook-form";
import { SignatureLivePreview } from "@/components/mail/SignatureLivePreview";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
	buildMailboxSignatureHtml,
	EMPTY_MAILBOX_SIGNATURE_FIELDS,
	formatUsPhoneDashes,
	type MailboxSignatureFields,
	type MailboxSignatureLogoLayout,
	mailboxSignatureFieldsSchema,
} from "@/lib/email/mailbox-signature-builder";
import type { MailboxSignatureItem } from "@/lib/email/mailbox-signatures";
import { sanitizeSignatureHtml } from "@/lib/email/signature";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

type SignatureListItem = Pick<
	MailboxSignatureItem,
	"id" | "name" | "html" | "updatedAt" | "fields"
>;

export type MailboxSignatureManagerHandle = {
	openManage: () => void;
};

export type MailboxActiveSignature = {
	html: string | null;
	fields: MailboxSignatureFields | null;
};

type MailboxSignatureManagerProps = {
	signatureUrl: string;
	orgLogoUrl: string | null;
	orgLogoAlt?: string;
	orgName?: string | null;
	mailboxEmail?: string | null;
	onActiveSignatureChange: (next: MailboxActiveSignature) => void;
	/** When false, only the manage dialog is kept (Settings drawer entry). */
	showSetupBanner?: boolean;
};

type View = "list" | "edit";

const FIELD_INPUT_CLASS =
	"h-auto rounded-lg border border-slate-300 bg-white px-2.5 py-[7px] text-[12px] text-slate-800 placeholder:text-slate-400";

export const MailboxSignatureManager = forwardRef<
	MailboxSignatureManagerHandle,
	MailboxSignatureManagerProps
>(function MailboxSignatureManager(
	{
		signatureUrl,
		orgLogoUrl,
		orgLogoAlt = "Organization logo",
		orgName = null,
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
	// Keep load effect stable: parent handlers and toast often change identity every render.
	const onActiveSignatureChangeRef = useRef(onActiveSignatureChange);
	onActiveSignatureChangeRef.current = onActiveSignatureChange;
	const toastRef = useRef(toast);
	toastRef.current = toast;

	const form = useForm<MailboxSignatureFields>({
		resolver: zodResolver(mailboxSignatureFieldsSchema),
		defaultValues: EMPTY_MAILBOX_SIGNATURE_FIELDS,
		mode: "onSubmit",
		reValidateMode: "onChange",
	});

	const watched = form.watch();
	const resolvedOrgName =
		(orgName || "").trim() || orgLogoAlt.replace(/\s+logo$/i, "").trim();

	const applyPayload = useCallback(
		(data: {
			signatureHtml?: string | null;
			activeId?: string | null;
			signatures?: SignatureListItem[];
		}) => {
			const items = Array.isArray(data.signatures) ? data.signatures : [];
			setSignatures(items);
			const nextActiveId = data.activeId ?? null;
			setActiveId(nextActiveId);
			const html =
				typeof data.signatureHtml === "string" && data.signatureHtml.trim()
					? sanitizeSignatureHtml(data.signatureHtml)
					: null;
			const active = items.find((item) => item.id === nextActiveId);
			const fields = active?.fields
				? mailboxSignatureFieldsSchema.safeParse(active.fields).success
					? mailboxSignatureFieldsSchema.parse(active.fields)
					: null
				: null;
			onActiveSignatureChangeRef.current({ html, fields });
		},
		[],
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
			toastRef.current({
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
	}, [signatureUrl, applyPayload]);

	useEffect(() => {
		void loadSignatures();
	}, [loadSignatures]);

	const openCreate = () => {
		setEditingId(null);
		form.reset({
			...EMPTY_MAILBOX_SIGNATURE_FIELDS,
			email: mailboxEmail?.trim() || "",
			includeOrgLogo: Boolean(orgLogoUrl),
			logoLayout: "vertical",
		});
		setView("edit");
		setOpen(true);
	};

	const openEdit = (item: SignatureListItem) => {
		setEditingId(item.id);
		form.reset(
			item.fields
				? {
						...EMPTY_MAILBOX_SIGNATURE_FIELDS,
						...item.fields,
						logoLayout: item.fields.logoLayout || "vertical",
					}
				: {
						...EMPTY_MAILBOX_SIGNATURE_FIELDS,
						name: item.name,
						includeOrgLogo: Boolean(orgLogoUrl),
						logoLayout: "vertical",
					},
		);
		setView("edit");
		setOpen(true);
	};

	const openManage = useCallback(() => {
		setView("list");
		setOpen(true);
		void loadSignatures();
	}, [loadSignatures]);

	useImperativeHandle(ref, () => ({ openManage }), [openManage]);

	const setLogoLayout = (layout: MailboxSignatureLogoLayout) => {
		form.setValue("logoLayout", layout, {
			shouldDirty: true,
			shouldValidate: true,
		});
	};

	const saveSignature = form.handleSubmit(async (values) => {
		const html = buildMailboxSignatureHtml(values, {
			orgLogoUrl,
			orgName: resolvedOrgName,
		}).trim();
		if (!html) {
			toast({
				title: "Add some details",
				description: "Enter at least a name before saving.",
				variant: "destructive",
			});
			return;
		}
		setSaving(true);
		try {
			const res = await fetch(signatureUrl, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "upsert",
					id: editingId || undefined,
					name: values.name.trim(),
					html,
					fields: values,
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
	});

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
	const showBanner = showSetupBanner && !loading && !hasSignatures;
	const logoAvailable = Boolean(orgLogoUrl);
	const previewFields = mailboxSignatureFieldsSchema.safeParse(watched).success
		? mailboxSignatureFieldsSchema.parse(watched)
		: ({
				...EMPTY_MAILBOX_SIGNATURE_FIELDS,
				...watched,
				name: watched.name || "",
			} as MailboxSignatureFields);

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
				className={
					view === "edit"
						? "max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[920px] sm:w-full"
						: "max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[429px] sm:w-full"
				}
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
								variant="ghost"
								className={DIALOG_CANCEL_BTN_CLASS}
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
								className="btn-primary px-3 sm:px-4"
								disabled={saving}
								onClick={() => void saveSignature()}
							>
								{saving ? (
									<Loader2 className="h-4 w-4 animate-spin" />
								) : (
									<Save className="h-4 w-4" />
								)}
								{saving ? "Saving…" : "Save"}
							</Button>
						</div>
					) : (
						<div className="flex w-full items-center justify-between gap-2">
							<Button
								type="button"
								className="btn-primary gap-1.5 px-3 sm:px-4"
								onClick={openCreate}
							>
								<Plus className="h-4 w-4" />
								Add signature
							</Button>
							<Button
								type="button"
								variant="ghost"
								className={DIALOG_CANCEL_BTN_CLASS}
								onClick={() => setOpen(false)}
							>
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
											className={cn(
												"flex items-center gap-2 rounded-lg px-3 py-2",
												isActive
													? "border border-blue/20 bg-blue/10"
													: "border border-[#D2DCE3] bg-white",
											)}
										>
											<label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
												<input
													type="radio"
													name="sigPick"
													checked={isActive}
													onChange={() => void setActive(item.id)}
													disabled={saving}
													aria-label="Use this signature on new messages"
													className="h-[17px] w-[17px] shrink-0 accent-[#0f5384]"
												/>
												<span className="truncate text-sm font-medium text-[#1C2733]">
													{item.name}
												</span>
												{isActive ? (
													<span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-green/20 bg-green/10 px-[9px] py-[3px] text-[11.5px] font-semibold text-green">
														<Check
															className="h-[11px] w-[11px]"
															strokeWidth={3}
														/>
														In use
													</span>
												) : null}
											</label>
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
												className={cn(
													"rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red",
													isActive && "pointer-events-none opacity-35",
												)}
												aria-label={`Delete ${item.name}`}
												disabled={saving || isActive}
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
					<Form {...form}>
						<form
							className="grid grid-cols-1 items-start gap-5 min-[720px]:grid-cols-[1.1fr_1fr]"
							onSubmit={(e) => e.preventDefault()}
						>
							{/* Form card */}
							<div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
								{logoAvailable ? (
									<FormField
										control={form.control}
										name="includeOrgLogo"
										render={({ field }) => (
											<FormItem className="mb-3.5 flex items-center gap-2.5 border-b border-slate-200 pb-3.5">
												<FormControl>
													<Switch
														checked={field.value}
														onCheckedChange={field.onChange}
														aria-label="Include organization logo"
													/>
												</FormControl>
												<FormLabel className="text-[12px] font-semibold text-slate-800">
													Organization logo
												</FormLabel>
											</FormItem>
										)}
									/>
								) : (
									<p className="mb-3.5 border-b border-slate-200 pb-3.5 text-[11px] text-slate-500">
										Set an organization logo in Settings to show it above the
										name.
									</p>
								)}

								<div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
									<FormField
										control={form.control}
										name="name"
										render={({ field }) => (
											<FormItem className="mb-0">
												<FormLabel className="mb-1 block text-[11px] font-semibold text-slate-800">
													Name
												</FormLabel>
												<FormControl>
													<Input
														{...field}
														placeholder="Your name"
														maxLength={120}
														className={FIELD_INPUT_CLASS}
													/>
												</FormControl>
												<FormMessage />
											</FormItem>
										)}
									/>
									<FormField
										control={form.control}
										name="position"
										render={({ field }) => (
											<FormItem className="mb-0">
												<FormLabel className="mb-1 block text-[11px] font-semibold text-slate-800">
													Position
												</FormLabel>
												<FormControl>
													<Input
														{...field}
														placeholder="Job title"
														maxLength={120}
														className={FIELD_INPUT_CLASS}
													/>
												</FormControl>
												<FormMessage />
											</FormItem>
										)}
									/>
									<FormField
										control={form.control}
										name="phone"
										render={({ field }) => (
											<FormItem className="mb-0">
												<FormLabel className="mb-1 block text-[11px] font-semibold text-slate-800">
													Phone number
												</FormLabel>
												<FormControl>
													<Input
														{...field}
														inputMode="tel"
														autoComplete="tel"
														placeholder="555-555-0100"
														maxLength={12}
														className={FIELD_INPUT_CLASS}
														onChange={(event) => {
															field.onChange(
																formatUsPhoneDashes(event.target.value),
															);
														}}
													/>
												</FormControl>
												<FormMessage />
											</FormItem>
										)}
									/>
									<FormField
										control={form.control}
										name="email"
										render={({ field }) => (
											<FormItem className="mb-0">
												<FormLabel className="mb-1 block text-[11px] font-semibold text-slate-800">
													Email address
												</FormLabel>
												<FormControl>
													<Input
														{...field}
														type="email"
														placeholder="you@company.com"
														maxLength={200}
														className={FIELD_INPUT_CLASS}
													/>
												</FormControl>
												<FormMessage />
											</FormItem>
										)}
									/>
									<FormField
										control={form.control}
										name="website"
										render={({ field }) => (
											<FormItem className="mb-0">
												<FormLabel className="mb-1 block text-[11px] font-semibold text-slate-800">
													Website
												</FormLabel>
												<FormControl>
													<Input
														{...field}
														placeholder="www.company.com"
														maxLength={200}
														className={FIELD_INPUT_CLASS}
													/>
												</FormControl>
												<FormMessage />
											</FormItem>
										)}
									/>
									<FormField
										control={form.control}
										name="address"
										render={({ field }) => (
											<FormItem className="mb-0">
												<FormLabel className="mb-1 block text-[11px] font-semibold text-slate-800">
													Address
												</FormLabel>
												<FormControl>
													<Input
														{...field}
														placeholder="Street, city, state"
														maxLength={300}
														className={FIELD_INPUT_CLASS}
													/>
												</FormControl>
												<FormMessage />
											</FormItem>
										)}
									/>
								</div>

								<FormField
									control={form.control}
									name="quote"
									render={({ field }) => (
										<FormItem className="mt-3">
											<FormLabel className="mb-1 block text-[11px] font-semibold text-slate-800">
												Quote
											</FormLabel>
											<FormControl>
												<Textarea
													{...field}
													placeholder="Optional short quote"
													maxLength={500}
													rows={2}
													className={cn(
														FIELD_INPUT_CLASS,
														"min-h-[44px] resize-none",
													)}
												/>
											</FormControl>
											<FormMessage />
										</FormItem>
									)}
								/>
							</div>

							{/* Preview card */}
							<div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-[22px] min-[720px]:sticky min-[720px]:top-0">
								<p className="mb-3.5 text-[10px] font-bold uppercase tracking-[0.05em] text-slate-400">
									Live preview
								</p>
								{logoAvailable && watched.includeOrgLogo ? (
									<div className="mb-3.5 flex gap-1">
										{(
											[
												["vertical", "Vertical"],
												["horizontal", "Horizontal"],
											] as const
										).map(([value, label]) => {
											const active =
												(watched.logoLayout || "vertical") === value;
											return (
												<button
													key={value}
													type="button"
													onClick={() => setLogoLayout(value)}
													className={cn(
														"rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors",
														active
															? "border-[#C9DFF0] bg-[#E8F1FA] text-[#0f5384]"
															: "border-transparent bg-transparent text-slate-600 hover:text-slate-800",
													)}
												>
													{label}
												</button>
											);
										})}
									</div>
								) : null}
								<SignatureLivePreview
									fields={previewFields}
									orgLogoUrl={orgLogoUrl}
									orgName={resolvedOrgName}
								/>
							</div>
						</form>
					</Form>
				)}
			</AppDialog>
		</>
	);
});
