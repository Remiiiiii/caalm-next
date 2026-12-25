"use client";

import { Check, Loader2, Mail } from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useAuth } from "@/contexts/AuthContext";
import {
	buildDailyBriefEmailDrafts,
	type DailyBriefEmailDraftKind,
	plainEmailToHtml,
} from "@/lib/dashboard/daily-brief/draft-email";
import { dailyBriefSummaryMailto } from "@/lib/dashboard/daily-brief/draft-summary-email";
import type { DailyBrief } from "@/lib/dashboard/daily-brief/types";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

const BANNER_PILL_CLASS =
	"inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white transition-colors duration-200 hover:bg-white/20";

const SUCCESS_CHECK_MS = 2500;

type Provider = "gmail" | "outlook" | "mailto";

export function DailyBriefDraftEmailMenu({
	brief,
	userEmail,
}: {
	brief: DailyBrief;
	userEmail?: string | null;
}) {
	const { user } = useAuth();
	const senderName = (user as { fullName?: string } | null)?.fullName;
	const drafts = useMemo(
		() => buildDailyBriefEmailDrafts(brief, senderName),
		[brief, senderName],
	);

	const [open, setOpen] = useState(false);
	const [gmailConnected, setGmailConnected] = useState(false);
	const [outlookConnected, setOutlookConnected] = useState(false);
	const [selected, setSelected] = useState<Provider>("gmail");
	const [draftKind, setDraftKind] = useState<DailyBriefEmailDraftKind>(
		drafts[0]?.kind ?? "concise",
	);
	const [note, setNote] = useState<string | null>(null);
	const [savedOk, setSavedOk] = useState(false);
	const [creatingDraft, setCreatingDraft] = useState(false);

	const anyProviderConnected = gmailConnected || outlookConnected;

	useEffect(() => {
		let cancelled = false;
		void Promise.all([
			fetch("/api/gmail/status").then((r) => r.json()),
			fetch("/api/microsoft/mail/status").then((r) => r.json()),
		]).then(([gmail, outlook]) => {
			if (cancelled) return;
			const gmailOk = Boolean(gmail.connected);
			const outlookOk = Boolean(outlook.connected);
			setGmailConnected(gmailOk);
			setOutlookConnected(outlookOk);
			if (gmailOk) setSelected("gmail");
			else if (outlookOk) setSelected("outlook");
			else setSelected("mailto");
		});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!savedOk) return;
		const timer = window.setTimeout(() => setSavedOk(false), SUCCESS_CHECK_MS);
		return () => window.clearTimeout(timer);
	}, [savedOk]);

	const markSavedOk = () => {
		setSavedOk(true);
		setOpen(false);
		setNote(null);
	};

	const saveDraft = async () => {
		const email = drafts.find((d) => d.kind === draftKind) ?? drafts[0];
		if (!email) return;
		const to = userEmail?.trim();
		setNote(null);
		setCreatingDraft(true);
		try {
			const htmlBody = plainEmailToHtml(email.body);

			if (selected === "gmail" && gmailConnected) {
				if (!to) {
					setNote("Your account email is missing. Try again after refresh.");
					return;
				}
				const res = await fetch("/api/gmail/drafts", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						to,
						subject: email.subject,
						body: htmlBody,
						contentType: "html",
					}),
				});
				if (!res.ok) {
					setNote("Could not save that Gmail draft. Try again.");
					return;
				}
				markSavedOk();
				return;
			}
			if (selected === "outlook" && outlookConnected) {
				if (!to) {
					setNote("Your account email is missing. Try again after refresh.");
					return;
				}
				const res = await fetch("/api/microsoft/mail/drafts", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						to,
						subject: email.subject,
						body: htmlBody,
						contentType: "html",
					}),
				});
				if (!res.ok) {
					setNote("Could not save that Outlook draft. Try again.");
					return;
				}
				markSavedOk();
				return;
			}
			window.location.href = dailyBriefSummaryMailto(email);
			setOpen(false);
		} catch (error) {
			console.error("[CLIENT] DailyBriefDraftEmailMenu:", error);
			setNote(
				toUserFacingErrorMessage(
					error,
					"Could not create that draft. Try again.",
				),
			);
		} finally {
			setCreatingDraft(false);
		}
	};

	const providerOptions: Array<{
		id: "gmail" | "outlook";
		label: string;
		helper: string;
		connected: boolean;
	}> = [
		{
			id: "gmail",
			label: "Gmail",
			helper: gmailConnected
				? "Save a draft in your connected Gmail account."
				: "Connect Gmail in Settings → Integrations.",
			connected: gmailConnected,
		},
		{
			id: "outlook",
			label: "Outlook",
			helper: outlookConnected
				? "Save a draft in your connected Outlook mailbox."
				: "Connect Outlook in Settings → Integrations.",
			connected: outlookConnected,
		},
	];

	return (
		<div>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<button
						type="button"
						className={BANNER_PILL_CLASS}
						data-testid="daily-brief-draft-email"
						aria-expanded={open}
					>
						{savedOk ? (
							<Check className="h-3 w-3 text-green" aria-label="Draft saved" />
						) : (
							<Mail className="h-3 w-3" />
						)}
						Draft summary email
					</button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					side="bottom"
					sideOffset={8}
					className="z-[200] w-[350px] border border-slate-200 bg-white/75 p-3 shadow-lg backdrop-blur"
				>
					<p className="mb-2 text-xs font-semibold text-slate-700">
						Choose where to draft
					</p>
					<div className="space-y-0">
						{providerOptions.map((option, index) => (
							<div key={option.id}>
								{index > 0 ? (
									<div className="my-2 border-t border-slate-100" />
								) : null}
								<label className="flex min-w-0 cursor-pointer gap-2 text-xs text-slate-700">
									<input
										type="checkbox"
										className="mt-0.5 shrink-0"
										checked={selected === option.id}
										onChange={() => setSelected(option.id)}
										disabled={!option.connected}
									/>
									<span className="min-w-0 flex-1">
										<span className="flex items-center gap-1.5 font-semibold">
											{option.id === "gmail" ? (
												<Image
													src="/assets/icons/company-icons/gmail.svg"
													alt=""
													width={14}
													height={14}
												/>
											) : null}
											{option.id === "outlook" ? (
												<Image
													src="/assets/icons/company-icons/microsoft.svg"
													alt=""
													width={14}
													height={14}
												/>
											) : null}
											{option.label}
										</span>
										<span className="mt-0.5 block break-words text-[11px] text-slate-500">
											{option.helper}
										</span>
									</span>
								</label>
							</div>
						))}
						{!anyProviderConnected ? (
							<>
								<div className="my-2 border-t border-slate-100" />
								<div className="min-w-0 text-xs text-slate-700">
									<p className="font-semibold">Default email app</p>
									<p className="mt-0.5 break-words text-[11px] text-slate-500">
										No provider connected. Drafts open in your default email
										app.
									</p>
								</div>
							</>
						) : null}
					</div>

					<p className="mb-2 mt-3 text-xs font-semibold text-slate-700">
						Choose a draft style
					</p>
					<div className="space-y-0">
						{drafts.map((draft, index) => (
							<div key={draft.kind}>
								{index > 0 ? (
									<div className="my-2 border-t border-slate-100" />
								) : null}
								<label className="flex min-w-0 cursor-pointer gap-2 text-xs text-slate-700">
									<input
										type="checkbox"
										className="mt-0.5 shrink-0"
										checked={draftKind === draft.kind}
										onChange={() => setDraftKind(draft.kind)}
									/>
									<span className="min-w-0 flex-1">
										<span className="font-semibold">{draft.title}</span>
										<span className="mt-0.5 block break-words text-[11px] text-slate-500">
											{draft.subject}
										</span>
									</span>
								</label>
							</div>
						))}
					</div>

					<button
						type="button"
						className={cn(
							"mt-3 w-full rounded-md border border-[#078fab]/30 bg-[#078fab]/10 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#078fab]/15",
						)}
						disabled={creatingDraft}
						onClick={saveDraft}
					>
						{creatingDraft ? (
							<>
								<Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />
								Creating…
							</>
						) : (
							"Create draft"
						)}
					</button>
				</PopoverContent>
			</Popover>
			{note ? <p className="mt-2 text-[11px] text-white/80">{note}</p> : null}
		</div>
	);
}
