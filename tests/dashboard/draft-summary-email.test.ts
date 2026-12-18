import { describe, expect, it } from "vitest";
import {
	buildDailyBriefSummaryEmail,
	dailyBriefSummaryMailto,
} from "@/lib/dashboard/daily-brief/draft-summary-email";
import type { DailyBrief } from "@/lib/dashboard/daily-brief/types";

const brief = {
	summary: "Four contracts need review.",
	departmentLabel: "Finance",
	scoreBreakdown: { score: 91, summary: "Legal at 78%.", dragDepartment: "Legal", dragScore: 78, potentialLiftPts: 3 },
	priorities: [
		{ n: 1, title: "Acme MSA renewal", deadlineLabel: "Due today" },
	],
} as Pick<DailyBrief, "summary" | "departmentLabel" | "priorities" | "scoreBreakdown"> as DailyBrief;

describe("draft summary email", () => {
	it("builds a subject and body from the brief", () => {
		const email = buildDailyBriefSummaryEmail(brief);
		expect(email.subject).toBe("Daily briefing: Finance");
		expect(email.body).toContain("Four contracts need review.");
		expect(email.body).toContain("91%");
		expect(email.body).toContain("1. Acme MSA renewal (Due today)");
	});

	it("turns that into a mailto link", () => {
		const href = dailyBriefSummaryMailto(buildDailyBriefSummaryEmail(brief));
		expect(href.startsWith("mailto:?subject=")).toBe(true);
		expect(decodeURIComponent(href)).toContain("Daily briefing: Finance");
	});
});
