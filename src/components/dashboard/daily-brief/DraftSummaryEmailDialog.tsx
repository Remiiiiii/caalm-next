"use client";

import { Copy, Mail } from "lucide-react";
import { useMemo, useState } from "react";
import { AppDialog } from "@/components/ui/app-dialog";
import { useAuth } from "@/contexts/AuthContext";
import {
	buildDailyBriefEmailDrafts,
	type DailyBriefEmailDraftKind,
} from "@/lib/dashboard/daily-brief/draft-email";
import type { DailyBrief } from "@/lib/dashboard/daily-brief/types";
import { cn } from "@/lib/utils";

/**
 * Real "Draft summary email" feature: three framing variants of the exact
 * same brief data (same facts as the summary/score/priorities already shown
 * in the dialog — nothing invented), selectable by checkbox, with working
 * copy-to-clipboard and open-in-email-client actions.
 */
export function DraftSummaryEmailDialog({
	open,
	onOpenChange,
	brief,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	brief: DailyBrief;
}) {
	const { user } = useAuth();
	const senderName = (user as { fullName?: string } | null)?.fullName;
	const drafts = useMemo(
		() => buildDailyBriefEmailDrafts(brief, senderName),
		[brief, senderName],
	);
	const [selected, setSelected] = useState<DailyBriefEmailDraftKind>(
		drafts[0]?.kind ?? "concise",
	);
	const [copied, setCopied] = useState(false);

	const active = drafts.find((d) => d.kind === selected) ?? drafts[0];

	const handleCopy = async () => {
		if (!active) return;
		await navigator.clipboard.writeText(
			`Subject: ${active.subject}\n\n${active.body}`,
		);
		setCopied(true);
		setTimeout(() => setCopied(false), 2000);
	};

	const mailtoHref = active
		? `mailto:?subject=${encodeURIComponent(active.subject)}&body=${encodeURIComponent(active.body)}`
		: "#";

	return (
		<AppDialog
			open={open}
			onOpenChange={onOpenChange}
			icon={<Mail className="h-4 w-4" />}
			title="Draft summary email"
			description="Pick a variant, then copy it or open it in your email client. Every variant uses the same real briefing data, just framed differently."
			size="form"
			className="max-w-[640px]"
			footer={
				<>
					<button
						type="button"
						onClick={handleCopy}
						className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#0f5384]/25 px-3 py-1.5 text-xs font-semibold text-[#0f5384] hover:bg-[#0f5384]/5"
					>
						<Copy className="h-3.5 w-3.5" />
						{copied ? "Copied!" : "Copy to clipboard"}
					</button>
					<a
						href={mailtoHref}
						className="btn-primary cursor-pointer gap-1.5 px-3 text-xs"
					>
						<Mail className="h-3.5 w-3.5" />
						Open in email client
					</a>
				</>
			}
		>
			<div className="space-y-2.5 py-1">
				{drafts.map((draft) => (
					<label
						key={draft.kind}
						className={cn(
							"flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
							selected === draft.kind
								? "border-[#0f5384]/40 bg-[#0f5384]/5"
								: "border-slate-200 bg-white hover:bg-slate-50",
						)}
					>
						<input
							type="checkbox"
							checked={selected === draft.kind}
							onChange={() => setSelected(draft.kind)}
							className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#0f5384]"
						/>
						<div className="min-w-0 flex-1">
							<p className="text-sm font-semibold text-slate-800">
								{draft.title}
							</p>
							<p className="mt-0.5 truncate text-xs text-slate-500">
								{draft.subject}
							</p>
						</div>
					</label>
				))}
			</div>

			{active ? (
				<div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
					<p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
						Preview
					</p>
					<p className="mb-2 text-xs font-semibold text-slate-700">
						Subject: {active.subject}
					</p>
					<pre className="whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-slate-700">
						{active.body}
					</pre>
				</div>
			) : null}
		</AppDialog>
	);
}
