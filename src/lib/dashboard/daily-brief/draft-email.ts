import type { DailyBrief, DailyBriefPriority } from "./types";

export type DailyBriefEmailDraftKind = "concise" | "narrative" | "action";

export interface DailyBriefEmailDraft {
	kind: DailyBriefEmailDraftKind;
	/** Shown next to the selector checkbox in the popup. */
	title: string;
	subject: string;
	body: string;
}

function formatBriefDate(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
	});
}

function bulletPriorityLines(open: DailyBriefPriority[]): string {
	return open.map((p) => `• ${p.title} (${p.deadlineLabel})`).join("\n");
}

function closing(senderName?: string): string {
	return senderName ? `\n${senderName}` : "\n[Name]";
}

/** Re-export shared mail HTML helpers used by daily-brief save/load. */
export {
	htmlToPlainText as htmlEmailToPlain,
	plainTextToHtml as plainEmailToHtml,
} from "@/lib/email/signature";

/**
 * Three real, data-grounded email draft variants from one brief — no
 * invented facts, just different framing/structure of the same summary,
 * score breakdown and open priorities already on screen.
 */
export function buildDailyBriefEmailDrafts(
	brief: DailyBrief,
	senderName?: string,
): DailyBriefEmailDraft[] {
	const open = brief.priorities.filter((p) => p.status === "OPEN");
	const dateLabel = formatBriefDate(brief.generatedAt);
	const bullets = bulletPriorityLines(open);
	const nearest = [...open].sort((a, b) => {
		// TODAY_HARD_DEADLINE sorts first; within a scope, source order (n) stands in for urgency.
		if (a.scope !== b.scope) return a.scope === "TODAY_HARD_DEADLINE" ? -1 : 1;
		return a.n - b.n;
	})[0];

	const concise: DailyBriefEmailDraft = {
		kind: "concise",
		title: "Concise — executive brief",
		subject: `Daily Compliance Briefing — ${brief.departmentLabel}${dateLabel ? `, ${dateLabel}` : ""}`,
		body: [
			"Hi team,",
			"",
			"A quick summary of where things stand today:",
			"",
			brief.summary,
			"",
			`Compliance is currently at ${brief.scoreBreakdown.score}%. ${brief.scoreBreakdown.summary}`,
			"",
			open.length > 0
				? `We have ${open.length} open priorit${open.length === 1 ? "y" : "ies"} requiring attention:\n${bullets}`
				: "No open priorities today. Everything is resolved or on schedule.",
			"",
			"I'll follow up with owners on each item today. Let me know if you'd like to discuss priorities.",
			"",
			`Best,${closing(senderName)}`,
		].join("\n"),
	};

	const narrative: DailyBriefEmailDraft = {
		kind: "narrative",
		title: "Narrative — detailed context",
		subject: `Today's Compliance Snapshot — ${brief.departmentLabel}`,
		body: [
			"Good morning,",
			"",
			`Here's where we stand heading into today. ${brief.summary}`,
			"",
			`Our compliance score stands at ${brief.scoreBreakdown.score}%. ${brief.scoreBreakdown.summary}`,
			"",
			open.length > 0
				? `Items on the board today:\n${bullets}`
				: "Nothing urgent on the board today. All tracked items are resolved or on schedule.",
			"",
			"I'd like to get owners assigned and a short plan in place for each by end of day. Happy to walk through specifics on a call if useful.",
			"",
			`Thanks,${closing(senderName)}`,
		].join("\n"),
	};

	const action: DailyBriefEmailDraft = {
		kind: "action",
		title: "Action-oriented — bulleted asks",
		subject: `Action Required — ${open.length} Open Priorit${open.length === 1 ? "y" : "ies"} Today, ${brief.departmentLabel}`,
		body: [
			"Team,",
			"",
			"Flagging today's open priorities so we can close them out.",
			"",
			"Current status:",
			`• Compliance score: ${brief.scoreBreakdown.score}%`,
			`• ${brief.scoreBreakdown.summary}`,
			"",
			open.length > 0
				? `Open items (${open.length}):\n${bullets}`
				: "Open items: none. Everything is resolved or on schedule.",
			"",
			"Requested next steps:",
			"• Confirm ownership on each item above",
			...(nearest
				? [
						`• Prioritize the nearest deadline first (${nearest.title}, ${nearest.deadlineLabel})`,
					]
				: []),
			"• Flag anything blocked so we can escalate",
			"",
			"Will follow up this afternoon to check progress.",
			"",
			`Regards,${closing(senderName)}`,
		].join("\n"),
	};

	return [concise, narrative, action];
}
