"use client";

import {
	Loader2,
	Mail,
	Save,
	Settings,
	User,
	Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
	MailboxSignatureManager,
	type MailboxActiveSignature,
} from "@/components/mail/MailboxSignatureManager";
import { NoteTimePicker } from "@/components/notes/NoteCalendarPinFields";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import {
	CaalmDatePicker,
	parseIsoDateLocal,
	toIsoDateLocal,
} from "@/components/ui/caalm-date-picker";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import type { AutomaticRepliesState } from "@/lib/mail/automatic-replies";
import { MAIL_DELETED_RETENTION_DAYS } from "@/lib/mail/deleted-items-policy";
import type { ContactNameOrder, MailPrefs } from "@/lib/mail/mail-prefs";
import {
	type MailSettingsProvider,
	mailSettingsUrls,
} from "@/lib/mail/mail-settings-urls";
import { cn } from "@/lib/utils";

type MailSubNav =
	| "your-account"
	| "automatic-replies"
	| "signatures"
	| "storage"
	| "attachments"
	| "retention"
	| "people";

const DEFAULT_START_TIME = "09:00";
const DEFAULT_END_TIME = "17:00";

/** Parse an ISO timestamp (treating timezone-less Graph UTC values as UTC) into local date and time parts. */
function splitIsoToLocalDateTime(value: string | null): {
	date: string;
	time: string;
} {
	if (!value) return { date: "", time: "" };
	const trimmed = value.trim();
	if (!trimmed) return { date: "", time: "" };
	const hasZone = /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed);
	const parsed = new Date(hasZone ? trimmed : `${trimmed}Z`);
	if (Number.isNaN(parsed.getTime())) return { date: "", time: "" };
	return {
		date: toIsoDateLocal(parsed),
		time: `${String(parsed.getHours()).padStart(2, "0")}:${String(parsed.getMinutes()).padStart(2, "0")}`,
	};
}

/** Combine a local yyyy-MM-dd date and HH:mm time into a UTC ISO string. */
function combineLocalDateTimeToIso(
	dateIso: string,
	time: string,
): string | null {
	const day = parseIsoDateLocal(dateIso);
	if (!day) return null;
	const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
	if (!match) return null;
	day.setHours(Number(match[1]), Number(match[2]), 0, 0);
	return day.toISOString();
}

function formatBytes(bytes: number | null | undefined): string {
	if (bytes == null || Number.isNaN(bytes)) return "—";
	if (bytes < 1024) return `${bytes} B`;
	const kb = bytes / 1024;
	if (kb < 1024) return `${kb.toFixed(1)} KB`;
	const mb = kb / 1024;
	if (mb < 1024) return `${mb.toFixed(1)} MB`;
	return `${(mb / 1024).toFixed(2)} GB`;
}

export type MailSettingsDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	provider: MailSettingsProvider;
	orgLogoUrl: string | null;
	orgLogoAlt?: string;
	orgName?: string | null;
	mailboxEmail?: string | null;
	initialSub?: MailSubNav;
	onActiveSignatureChange: (next: MailboxActiveSignature) => void;
	onPreferencesSaved?: (prefs: MailPrefs) => void;
};

const PRIMARY_NAV: {
	id: "accounts" | "mail" | "people";
	label: string;
	icon: typeof User;
	subs: { id: MailSubNav; label: string }[];
}[] = [
	{
		id: "accounts",
		label: "Accounts",
		icon: User,
		subs: [{ id: "your-account", label: "Your account" }],
	},
	{
		id: "mail",
		label: "Mail",
		icon: Mail,
		subs: [
			{ id: "automatic-replies", label: "Automatic replies" },
			{ id: "signatures", label: "Signatures" },
			{ id: "storage", label: "Email storage" },
			{ id: "attachments", label: "Attachments" },
			{ id: "retention", label: "Retention" },
		],
	},
	{
		id: "people",
		label: "People",
		icon: Users,
		subs: [{ id: "people", label: "People" }],
	},
];

function subNavForId(sub: MailSubNav): "accounts" | "mail" | "people" {
	if (sub === "your-account") return "accounts";
	if (sub === "people") return "people";
	return "mail";
}

export function MailSettingsDialog({
	open,
	onOpenChange,
	provider,
	orgLogoUrl,
	orgLogoAlt = "Organization logo",
	orgName = null,
	mailboxEmail,
	initialSub = "signatures",
	onActiveSignatureChange,
	onPreferencesSaved,
}: MailSettingsDialogProps) {
	const { toast } = useToast();
	const urls = useMemo(() => mailSettingsUrls(provider), [provider]);
	const [primary, setPrimary] = useState<"accounts" | "mail" | "people">(
		() => subNavForId(initialSub),
	);
	const [activeSub, setActiveSub] = useState<MailSubNav>(initialSub);

	const [accountEmail, setAccountEmail] = useState(mailboxEmail || "");
	const [loadingPane, setLoadingPane] = useState(false);
	const [ooo, setOoo] = useState<AutomaticRepliesState | null>(null);
	const [oooSaving, setOooSaving] = useState(false);
	const [prefs, setPrefs] = useState<MailPrefs | null>(null);
	const [prefsSaving, setPrefsSaving] = useState(false);
	const [storage, setStorage] = useState<{
		usedBytes: number | null;
		quotaBytes: number | null;
		folders: { id: string; name: string; messageCount: number; sizeBytes: number | null }[];
	} | null>(null);

	useEffect(() => {
		if (!open) return;
		setPrimary(subNavForId(initialSub));
		setActiveSub(initialSub);
	}, [open, initialSub]);

	const loadAccount = useCallback(async () => {
		const res = await fetch(urls.account);
		const data = await res.json().catch(() => ({}));
		if (res.ok && typeof data.email === "string") {
			setAccountEmail(data.email);
		}
	}, [urls.account]);

	const loadOoo = useCallback(async () => {
		setLoadingPane(true);
		try {
			const res = await fetch(urls.automaticReplies);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error);
			setOoo(data.automaticReplies);
		} catch (err) {
			toast({
				title: "Could not load automatic replies",
				description: toUserFacingErrorMessage(err, "Please try again."),
				variant: "destructive",
			});
		} finally {
			setLoadingPane(false);
		}
	}, [urls.automaticReplies, toast]);

	const loadPrefs = useCallback(async () => {
		setLoadingPane(true);
		try {
			const res = await fetch(urls.preferences);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error);
			setPrefs(data.preferences);
		} catch (err) {
			toast({
				title: "Could not load mail preferences",
				description: toUserFacingErrorMessage(err, "Please try again."),
				variant: "destructive",
			});
		} finally {
			setLoadingPane(false);
		}
	}, [urls.preferences, toast]);

	const loadStorage = useCallback(async () => {
		setLoadingPane(true);
		try {
			const res = await fetch(urls.storage);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error);
			setStorage(data.storage);
		} catch (err) {
			toast({
				title: "Could not load storage",
				description: toUserFacingErrorMessage(err, "Please try again."),
				variant: "destructive",
			});
		} finally {
			setLoadingPane(false);
		}
	}, [urls.storage, toast]);

	useEffect(() => {
		if (!open) return;
		void loadAccount();
		if (activeSub === "automatic-replies") void loadOoo();
		if (
			activeSub === "attachments" ||
			activeSub === "people"
		) {
			void loadPrefs();
		}
		if (activeSub === "storage") void loadStorage();
	}, [open, activeSub, loadAccount, loadOoo, loadPrefs, loadStorage]);

	const saveOoo = async () => {
		if (!ooo) return;
		setOooSaving(true);
		try {
			const res = await fetch(urls.automaticReplies, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(ooo),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error);
			setOoo(data.automaticReplies);
			toast({ title: "Automatic replies saved" });
		} catch (err) {
			toast({
				title: "Save failed",
				description: toUserFacingErrorMessage(
					err,
					"Could not save automatic replies.",
				),
				variant: "destructive",
			});
		} finally {
			setOooSaving(false);
		}
	};

	const patchPrefs = async (patch: Partial<MailPrefs>) => {
		if (!prefs) return;
		setPrefsSaving(true);
		const next = { ...prefs, ...patch };
		setPrefs(next);
		try {
			const res = await fetch(urls.preferences, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(patch),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error);
			setPrefs(data.preferences);
			onPreferencesSaved?.(data.preferences);
		} catch (err) {
			setPrefs(prefs);
			toast({
				title: "Save failed",
				description: toUserFacingErrorMessage(
					err,
					"Could not save that setting.",
				),
				variant: "destructive",
			});
		} finally {
			setPrefsSaving(false);
		}
	};

	const middleSubs =
		PRIMARY_NAV.find((item) => item.id === primary)?.subs ?? [];

	const paneTitle =
		middleSubs.find((s) => s.id === activeSub)?.label || "Settings";

	const rightPane = () => {
		if (activeSub === "your-account") {
			return (
				<div className="space-y-4">
					<p className="text-sm text-slate-600">
						CAALM reads and sends mail through your connected{" "}
						{provider === "gmail" ? "Google" : "Microsoft"} account.
					</p>
					<div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
						<p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
							Signed in as
						</p>
						<p className="mt-1 text-sm font-medium text-slate-700">
							{accountEmail || mailboxEmail || "—"}
						</p>
					</div>
				</div>
			);
		}

		if (activeSub === "automatic-replies") {
			if (loadingPane && !ooo) {
				return (
					<p className="flex items-center gap-2 text-sm text-slate-500">
						<Loader2 className="h-4 w-4 animate-spin" />
						Loading…
					</p>
				);
			}
			if (!ooo) return null;
			const startParts = splitIsoToLocalDateTime(ooo.startAt);
			const endParts = splitIsoToLocalDateTime(ooo.endAt);
			const oooDisabled = Boolean(ooo.needsReconnect || oooSaving);
			return (
				<div className="space-y-4">
					{ooo.needsReconnect && provider === "outlook" ? (
						<div className="rounded-lg border border-orange/20 bg-orange/10 px-3 py-2.5 text-sm text-slate-700">
							<p className="font-medium text-slate-700">Reconnect Outlook mail</p>
							<p className="mt-1 text-[13px] text-slate-600">
								CAALM needs mailbox settings permission to sync automatic
								replies. Reconnect in Integrations, then return here.
							</p>
							<Button
								type="button"
								className="btn-primary mt-3"
								onClick={() => {
									window.location.href = "/api/microsoft/mail/auth";
								}}
							>
								Reconnect Outlook
							</Button>
						</div>
					) : null}
					<div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
						<div>
							<p className="text-sm font-medium text-slate-700">
								Send automatic replies
							</p>
							<p className="text-xs text-slate-500">
								Syncs with your {provider === "gmail" ? "Gmail vacation" : "Outlook"}{" "}
								responder.
							</p>
						</div>
						<Switch
							checked={ooo.enabled}
							disabled={oooDisabled}
							onCheckedChange={(enabled) =>
								setOoo((prev) => (prev ? { ...prev, enabled } : prev))
							}
							aria-label="Send automatic replies"
						/>
					</div>
					{ooo.enabled ? (
						<>
							<div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
								<p className="text-sm text-slate-700">Only during a date range</p>
								<Switch
									checked={ooo.scheduledOnly}
									disabled={oooDisabled}
									onCheckedChange={(scheduledOnly) =>
										setOoo((prev) =>
											prev ? { ...prev, scheduledOnly } : prev,
										)
									}
								/>
							</div>
							{ooo.scheduledOnly ? (
								<div className="space-y-3">
									<div className="space-y-1.5">
										<Label
											htmlFor="ooo-start-date"
											className="block text-xs font-medium text-slate-600"
										>
											Start
										</Label>
										<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
											<CaalmDatePicker
												id="ooo-start-date"
												value={startParts.date}
												disabled={oooDisabled}
												placeholder="Pick start date"
												onChange={(nextDate) =>
													setOoo((prev) =>
														prev
															? {
																	...prev,
																	startAt: nextDate
																		? combineLocalDateTimeToIso(
																				nextDate,
																				startParts.time || DEFAULT_START_TIME,
																			)
																		: null,
																}
															: prev,
													)
												}
											/>
											<NoteTimePicker
												id="ooo-start-time"
												value={startParts.time}
												disabled={oooDisabled}
												restrictToFuture={false}
												hasPastError={false}
												placeholder="Pick start time"
												onChange={(nextTime) =>
													setOoo((prev) =>
														prev
															? {
																	...prev,
																	startAt: combineLocalDateTimeToIso(
																		startParts.date ||
																			toIsoDateLocal(new Date()),
																		nextTime,
																	),
																}
															: prev,
													)
												}
											/>
										</div>
									</div>
									<div className="space-y-1.5">
										<Label
											htmlFor="ooo-end-date"
											className="block text-xs font-medium text-slate-600"
										>
											End
										</Label>
										<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
											<CaalmDatePicker
												id="ooo-end-date"
												value={endParts.date}
												minDate={startParts.date || undefined}
												disabled={oooDisabled}
												placeholder="Pick end date"
												onChange={(nextDate) =>
													setOoo((prev) =>
														prev
															? {
																	...prev,
																	endAt: nextDate
																		? combineLocalDateTimeToIso(
																				nextDate,
																				endParts.time || DEFAULT_END_TIME,
																			)
																		: null,
																}
															: prev,
													)
												}
											/>
											<NoteTimePicker
												id="ooo-end-time"
												value={endParts.time}
												disabled={oooDisabled}
												restrictToFuture={false}
												hasPastError={false}
												placeholder="Pick end time"
												onChange={(nextTime) =>
													setOoo((prev) =>
														prev
															? {
																	...prev,
																	endAt: combineLocalDateTimeToIso(
																		endParts.date ||
																			startParts.date ||
																			toIsoDateLocal(new Date()),
																		nextTime,
																	),
																}
															: prev,
													)
												}
											/>
										</div>
									</div>
								</div>
							) : null}
							<div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
								<p className="text-sm text-slate-700">
									Only reply to people in my contacts
								</p>
								<Switch
									checked={ooo.restrictToContacts}
									disabled={oooDisabled}
									onCheckedChange={(restrictToContacts) =>
										setOoo((prev) =>
											prev ? { ...prev, restrictToContacts } : prev,
										)
									}
								/>
							</div>
							<label className="block">
								<span className="mb-1 block text-xs font-medium text-slate-600">
									Message
								</span>
								<Textarea
									value={ooo.message}
									rows={5}
									disabled={oooDisabled}
									onChange={(e) =>
										setOoo((prev) =>
											prev ? { ...prev, message: e.target.value } : prev,
										)
									}
									className="border-[0.25px] border-slate-300 text-sm text-slate-700"
								/>
							</label>
							{provider === "gmail" ? (
								<label className="block">
									<span className="mb-1 block text-xs font-medium text-slate-600">
										Subject (Gmail)
									</span>
									<input
										type="text"
										className="w-full rounded-lg border-[0.25px] border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-700 focus-visible:border-[#078FAB] focus-visible:outline-none"
										value={ooo.subject || ""}
										disabled={oooDisabled}
										onChange={(e) =>
											setOoo((prev) =>
												prev ? { ...prev, subject: e.target.value } : prev,
											)
										}
									/>
								</label>
							) : null}
						</>
					) : null}
					<div className="flex justify-end">
						<Button
							type="button"
							className="btn-primary px-3 sm:px-4"
							disabled={oooDisabled}
							onClick={() => void saveOoo()}
						>
							{oooSaving ? (
								<Loader2 className="h-4 w-4 animate-spin" />
							) : (
								<Save className="h-4 w-4" />
							)}
							{oooSaving ? "Saving…" : "Save"}
						</Button>
					</div>
				</div>
			);
		}

		if (activeSub === "signatures") {
			return (
				<div className="flex min-h-0 flex-1 flex-col">
					<MailboxSignatureManager
						presentation="embedded"
						signatureUrl={urls.signature}
						orgLogoUrl={orgLogoUrl}
						orgLogoAlt={orgLogoAlt}
						orgName={orgName}
						mailboxEmail={accountEmail || mailboxEmail}
						showSetupBanner={false}
						onActiveSignatureChange={onActiveSignatureChange}
					/>
				</div>
			);
		}

		if (activeSub === "storage") {
			if (loadingPane && !storage) {
				return (
					<p className="flex items-center gap-2 text-sm text-slate-500">
						<Loader2 className="h-4 w-4 animate-spin" />
						Loading…
					</p>
				);
			}
			return (
				<div className="space-y-4">
					<p className="text-sm text-slate-600">
						Storage is shown for your reference. Emptying folders is only available
						from the folder list in the mail panel.
					</p>
					<div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
						<p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
							Mailbox usage
						</p>
						<p className="mt-1 text-sm font-medium text-slate-700">
							{formatBytes(storage?.usedBytes)}
							{storage?.quotaBytes != null
								? ` of ${formatBytes(storage.quotaBytes)}`
								: ""}
						</p>
					</div>
					<ul className="max-h-[280px] space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
						{(storage?.folders || []).map((f) => (
							<li
								key={f.id}
								className="flex items-center justify-between gap-2 rounded px-2 py-1.5 text-xs text-slate-700"
							>
								<span className="truncate font-medium">{f.name}</span>
								<span className="shrink-0 text-slate-500">
									{f.messageCount} msgs
									{f.sizeBytes != null
										? ` · ${formatBytes(f.sizeBytes)}`
										: ""}
								</span>
							</li>
						))}
					</ul>
				</div>
			);
		}

		if (activeSub === "attachments") {
			if (!prefs && loadingPane) {
				return (
					<p className="flex items-center gap-2 text-sm text-slate-500">
						<Loader2 className="h-4 w-4 animate-spin" />
						Loading…
					</p>
				);
			}
			return (
				<div className="space-y-4">
					<div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
						<div>
							<p className="text-sm font-medium text-slate-700">
								Warn when attachments may be missing
							</p>
							<p className="text-xs text-slate-500">
								CAALM checks your message before send when you mention an attachment.
							</p>
						</div>
						<Switch
							checked={prefs?.attachmentWarnMissing ?? true}
							disabled={prefsSaving}
							onCheckedChange={(attachmentWarnMissing) =>
								void patchPrefs({ attachmentWarnMissing })
							}
						/>
					</div>
				</div>
			);
		}

		if (activeSub === "retention") {
			return (
				<div className="space-y-4 text-sm text-slate-700">
					<p>
						When you delete mail in CAALM, it stays in Trash for{" "}
						<strong>{MAIL_DELETED_RETENTION_DAYS} days</strong> before CAALM removes
						its copy. Your {provider === "gmail" ? "Google" : "Microsoft"} mailbox
						follows its own retention rules.
					</p>
					<div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
						<p className="font-medium text-slate-700">CAALM Trash</p>
						<p className="mt-1 text-[13px] text-slate-600">
							{MAIL_DELETED_RETENTION_DAYS}-day retention in the mail panel.
						</p>
					</div>
				</div>
			);
		}

		if (activeSub === "people") {
			const order = prefs?.contactNameOrder ?? "first_last";
			return (
				<div className="space-y-4">
					<p className="text-sm text-slate-600">
						Choose how names appear in mail and contact pickers.
					</p>
					<div className="space-y-2">
						{(
							[
								["first_last", "First name, last name"],
								["last_first", "Last name, first name"],
							] as const
						).map(([value, label]) => (
							<label
								key={value}
								className={cn(
									"flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5",
									order === value
										? "border-blue/30 bg-blue/5"
										: "border-slate-200 bg-white",
								)}
							>
								<input
									type="radio"
									name="contactNameOrder"
									checked={order === value}
									disabled={prefsSaving}
									onChange={() =>
										void patchPrefs({
											contactNameOrder: value as ContactNameOrder,
										})
									}
									className="accent-navy-blue"
								/>
								<span className="text-sm text-slate-700">{label}</span>
							</label>
						))}
					</div>
				</div>
			);
		}

		return null;
	};

	return (
		<AppDialog
			open={open}
			onOpenChange={onOpenChange}
			icon={<Settings className="h-5 w-5" />}
			title="Mail settings"
			description={
				accountEmail || mailboxEmail
					? `${accountEmail || mailboxEmail}`
					: "Mailbox preferences"
			}
			size="form"
			className="max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[960px] sm:w-full"
		>
			<div className="mb-6 flex min-h-[420px] gap-0 overflow-hidden rounded-lg border border-slate-200">
				<nav
					className="w-[148px] shrink-0 space-y-0.5 border-r border-slate-200 bg-slate-50 p-2"
					aria-label="Settings sections"
				>
					{PRIMARY_NAV.map((item) => {
						const Icon = item.icon;
						const active = primary === item.id;
						return (
							<button
								key={item.id}
								type="button"
								onClick={() => {
									setPrimary(item.id);
									setActiveSub(item.subs[0].id);
								}}
								className={cn(
									"flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs font-medium",
									active
										? "bg-white text-navy-blue shadow-sm"
										: "text-slate-600 hover:bg-white/80",
								)}
							>
								<Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
								{item.label}
							</button>
						);
					})}
				</nav>
				<nav
					className="w-[168px] shrink-0 space-y-0.5 border-r border-slate-200 bg-white p-2"
					aria-label="Settings pages"
				>
					{middleSubs.map((sub) => (
						<button
							key={sub.id}
							type="button"
							onClick={() => setActiveSub(sub.id)}
							className={cn(
								"block w-full rounded-md px-2 py-2 text-left text-xs font-medium",
								activeSub === sub.id
									? "bg-slate-100 text-navy-blue"
									: "text-slate-600 hover:bg-slate-50",
							)}
						>
							{sub.label}
						</button>
					))}
				</nav>
				<div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white p-4 text-slate-700">
					<h3 className="mb-3 text-sm font-semibold text-slate-700">
						{paneTitle}
					</h3>
					<div className="min-h-0 flex-1 overflow-y-auto">{rightPane()}</div>
				</div>
			</div>
		</AppDialog>
	);
}