"use client";

import { Mail } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	buildDailyBriefSummaryEmail,
	dailyBriefSummaryMailto,
} from "@/lib/dashboard/daily-brief/draft-summary-email";
import type { DailyBrief } from "@/lib/dashboard/daily-brief/types";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

const BANNER_PILL_CLASS =
	"inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-[11px] font-semibold text-white transition-colors duration-200 hover:bg-white/20";

type Provider = "gmail" | "outlook" | "mailto";

export function DailyBriefDraftEmailMenu({
	brief,
	userEmail,
}: {
	brief: DailyBrief;
	userEmail?: string | null;
}) {
	const [open, setOpen] = useState(false);
	const [gmailConnected, setGmailConnected] = useState(false);
	const [outlookConnected, setOutlookConnected] = useState(false);
	const [selected, setSelected] = useState<Provider>("gmail");
	const [note, setNote] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void Promise.all([
			fetch("/api/gmail/status").then((r) => r.json()),
			fetch("/api/microsoft/mail/status").then((r) => r.json()),
		]).then(([gmail, outlook]) => {
			if (cancelled) return;
			setGmailConnected(Boolean(gmail.connected));
			setOutlookConnected(Boolean(outlook.connected));
			if (gmail.connected) setSelected("gmail");
			else if (outlook.connected) setSelected("outlook");
			else setSelected("mailto");
		});
		return () => {
			cancelled = true;
		};
	}, []);

	const saveDraft = async () => {
		const email = buildDailyBriefSummaryEmail(brief);
		const to = userEmail?.trim();
		setNote(null);
		try {
			if (selected === "gmail" && gmailConnected && to) {
				const res = await fetch("/api/gmail/drafts", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ to, subject: email.subject, body: email.body }),
				});
				if (res.ok) {
					setNote("Draft saved in Gmail.");
					setOpen(false);
					return;
				}
			}
			if (selected === "outlook" && outlookConnected && to) {
				const res = await fetch("/api/microsoft/mail/drafts", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ to, subject: email.subject, body: email.body }),
				});
				if (res.ok) {
					setNote("Draft saved in Outlook.");
					setOpen(false);
					return;
				}
			}
			window.location.href = dailyBriefSummaryMailto(email);
			setNote("Opened in your default email app.");
			setOpen(false);
		} catch (error) {
			console.error("[CLIENT] DailyBriefDraftEmailMenu:", error);
			setNote(
				toUserFacingErrorMessage(
					error,
					"Could not create that draft. Try again.",
				),
			);
		}
	};

	const options: Array<{
		id: Provider;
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
		{
			id: "mailto",
			label: "Default email app",
			helper: "Opens a draft locally when no provider is connected.",
			connected: true,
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
						<Mail className="h-3 w-3" />
						Draft summary email
					</button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					side="bottom"
					sideOffset={8}
					className="z-[200] w-[280px] border border-slate-200 bg-white p-3 shadow-lg backdrop-blur-none"
				>
					<p className="mb-2 text-xs font-semibold text-slate-700">
						Choose where to draft
					</p>
					<div className="space-y-0">
						{options.map((option, index) => (
							<div key={option.id}>
								{index > 0 ? (
									<div className="my-2 border-t border-slate-100" />
								) : null}
								<label className="flex cursor-pointer gap-2 text-xs text-slate-700">
									<input
										type="checkbox"
										className="mt-0.5"
										checked={selected === option.id}
										onChange={() => setSelected(option.id)}
										disabled={!option.connected && option.id !== "mailto"}
									/>
									<span>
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
										<span className="mt-0.5 block text-[11px] text-slate-500">
											{option.helper}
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
						onClick={saveDraft}
					>
						Create draft
					</button>
				</PopoverContent>
			</Popover>
			{note ? (
				<p className="mt-2 text-[11px] text-white/80">{note}</p>
			) : null}
		</div>
	);
}