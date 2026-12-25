import type { DailyBrief } from "./types";

/** Subject and body for the banner's "Draft summary email" button. */
export function buildDailyBriefSummaryEmail(
	brief: Pick<
		DailyBrief,
		"summary" | "departmentLabel" | "priorities" | "scoreBreakdown"
	>,
): { subject: string; body: string } {
	const priorityLines = brief.priorities.map(
		(priority) =>
			`${priority.n}. ${priority.title} (${priority.deadlineLabel})`,
	);
	return {
		subject: `Daily briefing: ${brief.departmentLabel || "your organization"}`,
		body: [
			brief.summary,
			"",
			`Compliance score: ${brief.scoreBreakdown.score}%`,
			brief.scoreBreakdown.summary,
			"",
			priorityLines.length > 0
				? ["Today's priorities:", ...priorityLines].join("\n")
				: "No open priorities today.",
		].join("\n"),
	};
}

/** Opens the draft in the user's email app when Gmail isn't connected. */
export function dailyBriefSummaryMailto(email: {
	subject: string;
	body: string;
}): string {
	return `mailto:?subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(email.body)}`;
}
