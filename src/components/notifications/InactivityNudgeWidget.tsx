"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { formatInTimezone } from "@/lib/timezone";
import type { Notification } from "@/types/notifications";

type FeatureHighlight = {
	feature: string;
	benefit: string;
	ctaLabel: string;
	ctaUrl: string;
};

function readFeatureHighlight(
	metadata: Record<string, unknown> | undefined,
): FeatureHighlight | null {
	const raw = metadata?.featureHighlight;
	if (!raw || typeof raw !== "object") return null;
	const { feature, benefit, ctaLabel, ctaUrl } = raw as Partial<FeatureHighlight>;
	if (!feature || !benefit || !ctaLabel || !ctaUrl) return null;
	return { feature, benefit, ctaLabel, ctaUrl };
}

/**
 * Inline re-engagement panel for the "inactivity-nudge" notification type:
 * last-active date, a one-reason/one-action re-engagement message (swapped
 * for a "what's new" message when a feature highlight is configured), and
 * the feedback form itself — no separate "Share feedback" page/button.
 */
export function InactivityNudgeWidget({
	notification,
	timeZone,
	firstName,
}: {
	notification: Notification;
	timeZone: string;
	firstName: string;
}) {
	const { toast } = useToast();
	const [comment, setComment] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [submitted, setSubmitted] = useState(false);

	let metadata: Record<string, unknown> | undefined;
	try {
		metadata = notification.metadata
			? (JSON.parse(notification.metadata) as Record<string, unknown>)
			: undefined;
	} catch {
		metadata = undefined;
	}

	const lastActiveAtRaw = metadata?.lastActiveAt;
	const lastActiveAt =
		typeof lastActiveAtRaw === "string" ? new Date(lastActiveAtRaw) : null;
	const highlight = readFeatureHighlight(metadata);

	async function handleSubmit() {
		if (!comment.trim()) return;
		setSubmitting(true);
		try {
			const res = await fetch("/api/users/inactivity-feedback", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					comment,
					notificationId: notification.$id,
				}),
			});
			if (!res.ok) throw new Error("Failed to submit feedback");
			setSubmitted(true);
			toast({ title: "Thanks for letting us know" });
		} catch {
			toast({ title: "Couldn't submit feedback. Please try again." });
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
			{lastActiveAt && !Number.isNaN(lastActiveAt.getTime()) ? (
				<p className="text-xs font-medium uppercase tracking-wide text-slate-400">
					Last active {formatInTimezone(lastActiveAt.toISOString(), "MMM d, yyyy", timeZone)}
				</p>
			) : null}

			{highlight ? (
				<div className="space-y-2">
					<p className="text-sm text-slate-700">
						Hi {firstName}, since you last stopped by, we&apos;ve rolled out{" "}
						{highlight.feature} designed to make {highlight.benefit} easier.
						If you&apos;ve been on the fence or just got busy, this is a good
						place to pick back up.
					</p>
					<Button asChild size="sm" className="btn-primary px-3 sm:px-4">
						<a href={highlight.ctaUrl}>
							<ExternalLink className="h-4 w-4" />
							{highlight.ctaLabel}
						</a>
					</Button>
				</div>
			) : (
				<p className="text-sm text-slate-700">
					No pressure — come back when you&apos;re ready. If something took
					you away, we&apos;d love to know so we can make it better.
				</p>
			)}

			{submitted ? (
				<p className="text-sm text-slate-500">
					Thanks for sharing — we read every response.
				</p>
			) : (
				<div className="space-y-2">
					<Textarea
						value={comment}
						onChange={(e) => setComment(e.target.value.slice(0, 500))}
						placeholder="What took you away? What would bring you back?"
						rows={3}
					/>
					<Button
						size="sm"
						className="btn-primary px-3 sm:px-4"
						onClick={handleSubmit}
						disabled={submitting || !comment.trim()}
					>
						{submitting ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<ExternalLink className="h-4 w-4" />
						)}
						{submitting ? "Submitting…" : "Submit feedback"}
					</Button>
				</div>
			)}
		</div>
	);
}
