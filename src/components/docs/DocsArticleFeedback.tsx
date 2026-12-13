"use client";

import { Frown, Loader2, Meh, Smile } from "lucide-react";
import { useEffect, useState } from "react";
import type { DocsFeedbackReaction } from "@/lib/docs/feedback";
import { cn } from "@/lib/utils";

const OPTIONS: {
	reaction: DocsFeedbackReaction;
	label: string;
	Icon: typeof Frown;
}[] = [
	{ reaction: "no", label: "No", Icon: Frown },
	{ reaction: "somewhat", label: "Somewhat", Icon: Meh },
	{ reaction: "yes", label: "Yes", Icon: Smile },
];

const storageKey = (slug: string) => `docs-feedback:${slug}`;

function readStored(slug: string): DocsFeedbackReaction | null {
	try {
		const value = window.localStorage.getItem(storageKey(slug));
		return value === "no" || value === "somewhat" || value === "yes"
			? value
			: null;
	} catch {
		return null;
	}
}

function writeStored(slug: string, reaction: DocsFeedbackReaction) {
	try {
		window.localStorage.setItem(storageKey(slug), reaction);
	} catch {
		// Private windows can block storage; the answer was still sent.
	}
}

/** "Did this answer your question?" at the end of a docs article. */
export function DocsArticleFeedback({ slug }: { slug: string }) {
	const [sent, setSent] = useState<DocsFeedbackReaction | null>(null);
	const [sending, setSending] = useState<DocsFeedbackReaction | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Remember the answer per page in this browser so the prompt doesn't reappear.
	useEffect(() => {
		setSent(readStored(slug));
		setError(null);
	}, [slug]);

	async function send(reaction: DocsFeedbackReaction) {
		if (sending) return;
		setSending(reaction);
		setError(null);
		try {
			const res = await fetch("/api/docs/feedback", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ slug, reaction }),
			});
			if (!res.ok) throw new Error(`docs feedback ${res.status}`);
			writeStored(slug, reaction);
			setSent(reaction);
		} catch (err) {
			console.error("Docs feedback failed", err);
			setError("Couldn't send your answer. Please try again.");
		} finally {
			setSending(null);
		}
	}

	return (
		<section
			aria-labelledby="docs-feedback-heading"
			className="mt-14 flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-6 text-center dark:border-slate-700 dark:bg-slate-900"
		>
			<h2
				id="docs-feedback-heading"
				className="text-base font-semibold text-slate-700 dark:text-slate-100"
			>
				Did this answer your question?
			</h2>
			{sent ? (
				<p role="status" className="text-sm text-slate-600 dark:text-slate-300">
					{sent === "yes"
						? "Thanks. Glad it helped."
						: "Thanks for telling us. If you're still stuck, open a ticket from Get help."}
				</p>
			) : (
				<>
					<div
						role="group"
						aria-label="Rate this article"
						className="flex gap-3"
					>
						{OPTIONS.map(({ reaction, label, Icon }) => (
							<button
								key={reaction}
								type="button"
								aria-label={label}
								title={label}
								disabled={sending !== null}
								onClick={() => void send(reaction)}
								className={cn(
									"flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500",
									"transition-colors duration-200 hover:border-blue-300 hover:bg-blue-50/50 hover:text-[#0f5384]",
									"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f5384]/40",
									"disabled:cursor-not-allowed disabled:opacity-60",
									"dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-sky-700 dark:hover:bg-slate-800 dark:hover:text-sky-300",
								)}
							>
								{sending === reaction ? (
									<Loader2 className="h-5 w-5 animate-spin" aria-hidden />
								) : (
									<Icon className="h-5 w-5" aria-hidden />
								)}
							</button>
						))}
					</div>
					{error ? (
						<p role="alert" className="text-sm text-red-700 dark:text-red-400">
							{error}
						</p>
					) : null}
				</>
			)}
		</section>
	);
}
