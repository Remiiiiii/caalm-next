import { NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	buildDailyBriefPriorities,
	deadlineLabel,
	findResolution,
	formatMoney,
	formatRelativeTime,
	scopeFor,
} from "@/lib/dashboard/daily-brief/build-priorities";
import {
	buildDailyBriefEmailDrafts,
	htmlEmailToPlain,
	plainEmailToHtml,
} from "@/lib/dashboard/daily-brief/draft-email";
import { generateDailyBrief } from "@/lib/dashboard/daily-brief/generate";
import {
	narrateDailyBriefPriorities,
	summarizeDailyBrief,
} from "@/lib/dashboard/daily-brief/narrate";
import { performDailyBriefAction } from "@/lib/dashboard/daily-brief/perform-action";
import { secondsUntilNextLocalMidnight } from "@/lib/dashboard/daily-brief/time";
import type {
	DailyBrief,
	DailyBriefPriority,
} from "@/lib/dashboard/daily-brief/types";
import {
	type DepartmentContractAtRisk,
	type DepartmentDashboardData,
	ORG_WIDE_SCOPE,
} from "@/lib/dashboard/department-dashboard.types";

function contract(
	overrides: Partial<DepartmentContractAtRisk> = {},
): DepartmentContractAtRisk {
	return {
		$id: "contract_1",
		contractName: "Acme MSA",
		status: "active",
		contractExpiryDate: undefined,
		owner: undefined,
		amount: undefined,
		daysUntilExpiry: null,
		...overrides,
	};
}

describe("secondsUntilNextLocalMidnight", () => {
	it("is a full day at local midnight", () => {
		// 2026-01-05T00:00:00 in UTC is also local midnight for UTC.
		const now = new Date("2026-01-05T00:00:00.000Z");
		expect(secondsUntilNextLocalMidnight(now, "UTC")).toBe(86400);
	});

	it("shrinks as the day goes on", () => {
		const now = new Date("2026-01-05T06:00:00.000Z");
		expect(secondsUntilNextLocalMidnight(now, "UTC")).toBe(18 * 3600);
	});

	it("is just over a minute right before midnight", () => {
		const now = new Date("2026-01-05T23:59:30.000Z");
		const remaining = secondsUntilNextLocalMidnight(now, "UTC");
		expect(remaining).toBeGreaterThanOrEqual(60);
		expect(remaining).toBeLessThanOrEqual(90);
	});

	it("resolves a named timezone, not just UTC", () => {
		// Noon UTC is 4am in America/Los_Angeles (PST, UTC-8) in January.
		const now = new Date("2026-01-05T12:00:00.000Z");
		expect(secondsUntilNextLocalMidnight(now, "America/Los_Angeles")).toBe(
			20 * 3600,
		);
	});
});

describe("deadlineLabel / scopeFor", () => {
	it("flags a pending-review contract as today's hard deadline regardless of date", () => {
		expect(scopeFor("pending-review", 45)).toBe("TODAY_HARD_DEADLINE");
		expect(deadlineLabel("pending-review", null)).toBe("Awaiting review");
	});

	it("treats an already-past expiry as overdue, not upcoming", () => {
		expect(scopeFor("active", -3)).toBe("TODAY_HARD_DEADLINE");
		expect(deadlineLabel("active", -3)).toBe("Overdue by 3 days");
	});

	it("treats today/tomorrow as a hard deadline", () => {
		expect(scopeFor("active", 0)).toBe("TODAY_HARD_DEADLINE");
		expect(deadlineLabel("active", 0)).toBe("Due today");
		expect(scopeFor("active", 1)).toBe("TODAY_HARD_DEADLINE");
	});

	it("treats a further-out expiry as an upcoming SLA, not today's deadline", () => {
		expect(scopeFor("active", 21)).toBe("UPCOMING_SLA");
		expect(deadlineLabel("active", 21)).toBe("Due in 21 days");
	});
});

describe("formatMoney", () => {
	it("renders a real dollar figure instead of a vague phrase", () => {
		expect(formatMoney(145000)).toBe("$145,000 contract value");
	});

	it("is blank for a missing or non-positive amount", () => {
		expect(formatMoney(0)).toBe("");
		expect(formatMoney(Number.NaN)).toBe("");
	});
});

describe("findResolution", () => {
	it("matches an activity entry that names the contract and reads as completed", () => {
		const hit = findResolution("Acme MSA renewal", [
			{
				$id: "a1",
				action: "approved",
				description: "Jordan approved the Acme MSA renewal",
				timestamp: "2026-01-05T10:00:00.000Z",
				type: "contract",
			},
		]);
		expect(hit).toEqual({
			resolvedAt: "2026-01-05T10:00:00.000Z",
			resolvedVia: "approved",
		});
	});

	it("does not match a mention that isn't a completion", () => {
		const hit = findResolution("Acme MSA renewal", [
			{
				$id: "a1",
				action: "commented",
				description: "Sara commented on the Acme MSA renewal",
				timestamp: "2026-01-05T10:00:00.000Z",
				type: "contract",
			},
		]);
		expect(hit).toBeNull();
	});

	it("does not match an unrelated contract's activity", () => {
		const hit = findResolution("Acme MSA renewal", [
			{
				$id: "a1",
				action: "approved",
				description: "Jordan approved the CloudHost DPA",
				timestamp: "2026-01-05T10:00:00.000Z",
				type: "contract",
			},
		]);
		expect(hit).toBeNull();
	});
});

describe("formatRelativeTime", () => {
	it("renders minutes, hours and days ago", () => {
		const now = new Date("2026-01-05T12:00:00.000Z");
		expect(formatRelativeTime(now, "2026-01-05T11:56:00.000Z")).toBe("4m ago");
		expect(formatRelativeTime(now, "2026-01-05T09:00:00.000Z")).toBe("3h ago");
		expect(formatRelativeTime(now, "2026-01-03T12:00:00.000Z")).toBe("2d ago");
	});
});

describe("buildDailyBriefPriorities", () => {
	const now = new Date("2026-01-05T12:00:00.000Z");

	it("names the contract directly instead of a vague group reference", () => {
		const priorities = buildDailyBriefPriorities({
			contractsAtRisk: [
				contract({
					$id: "c1",
					contractName: "VendorX MSA",
					daysUntilExpiry: 2,
					amount: 62000,
					owner: "user_1",
				}),
				contract({
					$id: "c2",
					contractName: "CloudHost DPA",
					daysUntilExpiry: 5,
					amount: 38000,
					owner: "user_1",
				}),
			],
			recentActivity: [],
			ownerDisplayNames: { user_1: "Ayaan Khan" },
			now,
		});

		expect(priorities.map((p) => p.title)).toEqual([
			"VendorX MSA",
			"CloudHost DPA",
		]);
		for (const p of priorities) {
			expect(p.title).not.toMatch(/the (two|first|other) /i);
			expect(p.assignee).toBe("Ayaan Khan");
			expect(p.financialImpact).toMatch(/^\$/);
		}
	});

	it("resolves the assignee's full name instead of leaving a raw id", () => {
		const [priority] = buildDailyBriefPriorities({
			contractsAtRisk: [contract({ owner: "user_42", daysUntilExpiry: 10 })],
			recentActivity: [],
			ownerDisplayNames: { user_42: "Elena Vance" },
			now,
		});
		expect(priority.assignee).toBe("Elena Vance");
		expect(priority.assignee).not.toBe("user_42");
	});

	it("marks an item resolved and drops its actions once Activity confirms it was handled", () => {
		const [priority] = buildDailyBriefPriorities({
			contractsAtRisk: [
				contract({ contractName: "Acme MSA renewal", daysUntilExpiry: 0 }),
			],
			recentActivity: [
				{
					$id: "a1",
					action: "approved",
					description: "Jordan approved the Acme MSA renewal",
					timestamp: "2026-01-05T11:56:00.000Z",
					type: "contract",
				},
			],
			ownerDisplayNames: {},
			now,
		});
		expect(priority.status).toBe("RESOLVED");
		expect(priority.resolvedAgoLabel).toBe("4m ago");
		expect(priority.actions).toEqual([]);
	});

	it("caps the list and ranks pending review above a further-out expiry", () => {
		const priorities = buildDailyBriefPriorities({
			contractsAtRisk: [
				contract({ $id: "far", daysUntilExpiry: 60 }),
				contract({
					$id: "review",
					status: "pending-review",
					daysUntilExpiry: null,
				}),
			],
			recentActivity: [],
			ownerDisplayNames: {},
			now,
		});
		expect(priorities[0]?.id).toBe("review");
		expect(priorities[0]?.scope).toBe("TODAY_HARD_DEADLINE");
	});

	it("offers Approve/Request changes/Remind for a pending review with a known owner", () => {
		const [p] = buildDailyBriefPriorities({
			contractsAtRisk: [
				contract({ status: "pending-review", owner: "user_1" }),
			],
			recentActivity: [],
			ownerDisplayNames: { user_1: "Elena Vance" },
			now,
		});
		expect(p.ownerUserId).toBe("user_1");
		expect(p.actions.map((a) => a.kind)).toEqual([
			"approve",
			"request_changes",
			"remind",
		]);
		expect(p.actions.find((a) => a.kind === "remind")?.label).toBe(
			"Remind Elena Vance",
		);
	});

	it("offers a Claim action instead of Remind when a pending review has no owner yet", () => {
		const [p] = buildDailyBriefPriorities({
			contractsAtRisk: [
				contract({ status: "pending-review", owner: undefined }),
			],
			recentActivity: [],
			ownerDisplayNames: {},
			now,
		});
		expect(p.ownerUserId).toBeNull();
		expect(p.actions.map((a) => a.kind)).toEqual([
			"approve",
			"request_changes",
			"claim",
		]);
	});

	it("only offers a navigate action for an expiring (non-review) contract with no owner", () => {
		const [p] = buildDailyBriefPriorities({
			contractsAtRisk: [contract({ status: "active", daysUntilExpiry: 20 })],
			recentActivity: [],
			ownerDisplayNames: {},
			now,
		});
		expect(p.actions).toEqual([
			{
				id: `view-${p.id}`,
				label: "Review contract",
				kind: "navigate",
				href: "/contracts/approvals",
			},
		]);
	});
});

function priority(
	overrides: Partial<DailyBriefPriority> = {},
): DailyBriefPriority {
	return {
		id: "c1",
		n: 1,
		title: "Acme MSA",
		scope: "UPCOMING_SLA",
		status: "OPEN",
		resolvedAt: null,
		why: "fallback why",
		whatThisMeans: ["fallback detail"],
		financialImpact: null,
		entities: [{ label: "Acme MSA", href: "/contracts/approvals" }],
		assignee: null,
		ownerUserId: null,
		deadlineLabel: "Due in 10 days",
		relatedEvent: null,
		actions: [{ id: "a1", label: "Review contract", kind: "navigate" }],
		source: { kind: "contract_expiry", refId: "c1" },
		...overrides,
	};
}

describe("narrateDailyBriefPriorities", () => {
	const ORIGINAL_KEY = process.env.CLAUDE_API_KEY;

	afterEach(() => {
		if (ORIGINAL_KEY === undefined) delete process.env.CLAUDE_API_KEY;
		else process.env.CLAUDE_API_KEY = ORIGINAL_KEY;
	});

	it("leaves the fallback copy untouched with no model and no API key", async () => {
		delete process.env.CLAUDE_API_KEY;
		const input = [priority()];
		const result = await narrateDailyBriefPriorities(input);
		expect(result).toEqual(input);
	});

	it("never calls the model for an already-resolved item", async () => {
		const generate = vi.fn();
		const result = await narrateDailyBriefPriorities(
			[
				priority({
					status: "RESOLVED",
					resolvedAt: "2026-01-05T10:00:00.000Z",
				}),
			],
			{ generate },
		);
		expect(generate).not.toHaveBeenCalled();
		expect(result[0]?.why).toBe("fallback why");
	});

	it("merges a valid model response onto the matching open item by id, leaving the real actions untouched", async () => {
		const generate = vi.fn(async () =>
			JSON.stringify({
				items: [
					{
						id: "c1",
						why: "Auto-renewal locks pricing for 12 months if missed.",
						whatThisMeans: ["Legal review open 5 days"],
					},
				],
			}),
		);
		const original = priority();
		const result = await narrateDailyBriefPriorities([original], {
			generate,
		});
		expect(result[0]?.why).toBe(
			"Auto-renewal locks pricing for 12 months if missed.",
		);
		expect(result[0]?.whatThisMeans).toEqual(["Legal review open 5 days"]);
		expect(result[0]?.actions).toEqual(original.actions);
	});

	it("keeps the fallback copy when the model call throws", async () => {
		const generate = vi.fn(async () => {
			throw new Error("network down");
		});
		const input = [priority()];
		const result = await narrateDailyBriefPriorities(input, { generate });
		expect(result).toEqual(input);
	});

	it("keeps the fallback copy when the model returns malformed JSON", async () => {
		const generate = vi.fn(async () => "not json at all");
		const input = [priority()];
		const result = await narrateDailyBriefPriorities(input, { generate });
		expect(result).toEqual(input);
	});

	it("keeps the fallback copy when the model response fails schema validation", async () => {
		const generate = vi.fn(async () =>
			JSON.stringify({ items: [{ id: "c1" }] }),
		);
		const input = [priority()];
		const result = await narrateDailyBriefPriorities(input, { generate });
		expect(result).toEqual(input);
	});
});

describe("summarizeDailyBrief", () => {
	it("uses the fallback with no model configured", async () => {
		const summary = await summarizeDailyBrief([priority()], "fallback summary");
		expect(summary).toBe("fallback summary");
	});

	it("uses the model's summary when it returns valid JSON", async () => {
		const generate = vi.fn(async () =>
			JSON.stringify({ summary: "model summary" }),
		);
		const summary = await summarizeDailyBrief(
			[priority()],
			"fallback summary",
			{
				generate,
			},
		);
		expect(summary).toBe("model summary");
	});

	it("falls back when the model throws", async () => {
		const generate = vi.fn(async () => {
			throw new Error("down");
		});
		const summary = await summarizeDailyBrief(
			[priority()],
			"fallback summary",
			{
				generate,
			},
		);
		expect(summary).toBe("fallback summary");
	});
});

function departmentData(
	overrides: Partial<DepartmentDashboardData> = {},
): DepartmentDashboardData {
	return {
		division: "finance",
		departmentLabel: "Finance",
		stats: {
			totalContracts: 10,
			expiringSoon: 2,
			pendingApprovals: 1,
			complianceRate: 72,
		},
		actionQueue: [],
		contractsAtRisk: [
			{
				$id: "c1",
				contractName: "Acme MSA",
				status: "active",
				daysUntilExpiry: 0,
				owner: "user_1",
				amount: 145000,
			},
		],
		monitoring: {
			contracts: {
				label: "Contracts",
				needsAttention: 1,
				ok: 9,
				total: 10,
				href: "#",
			},
			calendar: {
				label: "Calendar",
				needsAttention: 0,
				ok: 1,
				total: 1,
				href: "#",
			},
			licenses: {
				label: "Licenses",
				needsAttention: 0,
				ok: 0,
				total: 0,
				href: "#",
			},
			documents: {
				label: "Documents",
				needsAttention: 0,
				ok: 0,
				total: 0,
				href: "#",
			},
		},
		recentActivity: [],
		contractsForAlerts: [],
		...overrides,
	};
}

describe("generateDailyBrief", () => {
	const ORIGINAL_KEY = process.env.CLAUDE_API_KEY;

	afterEach(() => {
		if (ORIGINAL_KEY === undefined) delete process.env.CLAUDE_API_KEY;
		else process.env.CLAUDE_API_KEY = ORIGINAL_KEY;
	});

	/** Deps for the new dashboard-overview fetches — tests stub these out by default. */
	function overviewDeps() {
		return {
			fetchOpenAuditFindingsCount: async () => 2,
			fetchTodaySchedule: async () => [],
			fetchDepartmentCompliance: async () => [],
		};
	}

	it("builds a full brief from injected dependencies, with no real network calls", async () => {
		delete process.env.CLAUDE_API_KEY;
		const now = new Date("2026-01-05T12:00:00.000Z");

		const brief = await generateDailyBrief("finance", "org_1", {
			fetchDepartmentData: async (division) => {
				expect(division).toBe("finance");
				return departmentData();
			},
			resolveOwnerNames: async (ids) => {
				expect(ids).toEqual(["user_1"]);
				return { user_1: "Elena Vance" };
			},
			...overviewDeps(),
			now,
		});

		expect(brief.division).toBe("finance");
		expect(brief.departmentLabel).toBe("Finance");
		expect(brief.generatedAt).toBe(now.toISOString());
		expect(brief.priorities).toHaveLength(1);
		expect(brief.priorities[0]?.assignee).toBe("Elena Vance");
		expect(brief.priorities[0]?.financialImpact).toBe(
			"$145,000 contract value",
		);
		expect(brief.scoreBreakdown.score).toBe(72);
		expect(brief.scoreBreakdown.dragDepartment).toBe("Finance");
		expect(brief.summary.length).toBeGreaterThan(0);
		expect(brief.stats).toEqual({
			pendingApprovals: 1,
			contractsExpiring: 2,
			openAuditFindings: 2,
			complianceScore: 72,
		});
		expect(brief.activity).toEqual([]);
		expect(brief.history).toEqual([]);
	});

	it("reports no drag and no lift once the division is at or above target", async () => {
		const brief = await generateDailyBrief("finance", "org_1", {
			fetchDepartmentData: async () =>
				departmentData({
					stats: {
						totalContracts: 10,
						expiringSoon: 0,
						pendingApprovals: 0,
						complianceRate: 95,
					},
					contractsAtRisk: [],
				}),
			resolveOwnerNames: async () => ({}),
			...overviewDeps(),
			now: new Date("2026-01-05T12:00:00.000Z"),
		});
		expect(brief.scoreBreakdown.potentialLiftPts).toBe(0);
		expect(brief.scoreBreakdown.summary).toContain("at or above");
		expect(brief.priorities).toHaveLength(0);
	});

	it("fetches org-wide data instead of one division for ORG_WIDE_SCOPE (Super Admin / Org Admin)", async () => {
		const fetchDepartmentData = vi.fn();
		const brief = await generateDailyBrief(ORG_WIDE_SCOPE, "org_1", {
			fetchDepartmentData,
			fetchOrgWideData: async () =>
				departmentData({
					division: ORG_WIDE_SCOPE,
					departmentLabel: "All departments",
				}),
			resolveOwnerNames: async () => ({ user_1: "Elena Vance" }),
			...overviewDeps(),
			now: new Date("2026-01-05T12:00:00.000Z"),
		});

		expect(fetchDepartmentData).not.toHaveBeenCalled();
		expect(brief.division).toBe(ORG_WIDE_SCOPE);
		expect(brief.departmentLabel).toBe("All departments");
		expect(brief.scoreBreakdown.dragDepartment).toBe("All departments");
	});
});

const baseActionParams = {
	contractId: "contract_1",
	ownerUserId: "user_1",
	title: "Acme MSA",
	actingUserId: "actor_1",
	href: "/contracts/approvals",
};

describe("performDailyBriefAction", () => {
	it("calls the real decide route with decision=approved for kind=approve", async () => {
		const decide = vi.fn(async (request: Request) => {
			const body = await request.json();
			expect(body.decision).toBe("approved");
			return NextResponse.json({ success: true, data: {} });
		});
		const result = await performDailyBriefAction(
			{ ...baseActionParams, kind: "approve" },
			{ decide: decide as never },
		);
		expect(decide).toHaveBeenCalledTimes(1);
		expect(result).toEqual({ ok: true, resolved: true, message: "Approved." });
	});

	it("calls the real decide route with decision=changes_requested for kind=request_changes", async () => {
		const decide = vi.fn(async (request: Request) => {
			const body = await request.json();
			expect(body.decision).toBe("changes_requested");
			return NextResponse.json({ success: true, data: {} });
		});
		const result = await performDailyBriefAction(
			{ ...baseActionParams, kind: "request_changes" },
			{ decide: decide as never },
		);
		expect(result.ok).toBe(true);
		expect(result).toMatchObject({ resolved: true });
	});

	it("surfaces the real route's error and status when the viewer isn't eligible to decide", async () => {
		const decide = vi.fn(
			async () =>
				NextResponse.json(
					{ error: "You cannot decide the current approval step" },
					{ status: 403 },
				) as never,
		);
		const result = await performDailyBriefAction(
			{ ...baseActionParams, kind: "approve" },
			{ decide: decide as never },
		);
		expect(result).toEqual({
			ok: false,
			error: "You cannot decide the current approval step",
			status: 403,
		});
	});

	it("calls the real claim route for kind=claim and does not mark the item resolved", async () => {
		const claim = vi.fn(async () =>
			NextResponse.json({ success: true, data: {} }),
		);
		const result = await performDailyBriefAction(
			{ ...baseActionParams, kind: "claim" },
			{ claim: claim as never },
		);
		expect(claim).toHaveBeenCalledTimes(1);
		expect(result).toEqual({
			ok: true,
			resolved: false,
			message: "Step claimed — you can now approve or request changes.",
		});
	});

	it("sends a real reminder for kind=remind without resolving the item", async () => {
		const sendReminder = vi.fn(async () => undefined);
		const result = await performDailyBriefAction(
			{ ...baseActionParams, kind: "remind" },
			{ sendReminder },
		);
		expect(sendReminder).toHaveBeenCalledWith({
			ownerUserId: "user_1",
			title: "Acme MSA",
			href: "/contracts/approvals",
			actingUserId: "actor_1",
		});
		expect(result).toEqual({
			ok: true,
			resolved: false,
			message: "Reminder sent.",
		});
	});

	it("refuses to remind when there's no owner on file", async () => {
		const sendReminder = vi.fn(async () => undefined);
		const result = await performDailyBriefAction(
			{ ...baseActionParams, ownerUserId: null, kind: "remind" },
			{ sendReminder },
		);
		expect(sendReminder).not.toHaveBeenCalled();
		expect(result).toEqual({
			ok: false,
			error: "No owner to remind.",
			status: 400,
		});
	});

	it("reports a failed reminder as an error instead of throwing", async () => {
		const sendReminder = vi.fn(async () => {
			throw new Error("notification service down");
		});
		const result = await performDailyBriefAction(
			{ ...baseActionParams, kind: "remind" },
			{ sendReminder },
		);
		expect(result).toEqual({
			ok: false,
			error: "Could not send the reminder.",
			status: 500,
		});
	});
});

function dailyBrief(overrides: Partial<DailyBrief> = {}): DailyBrief {
	return {
		division: "finance",
		departmentLabel: "Finance",
		generatedAt: "2026-01-05T12:00:00.000Z",
		summary:
			"2 items need review this week, 1 is due today, starting with Acme MSA renewal.",
		scoreBreakdown: {
			score: 72,
			dragDepartment: "Finance",
			dragScore: 72,
			potentialLiftPts: 8,
			summary:
				"Dragged down by Finance (72%); resolving today's items lifts it by an estimated 8 pts.",
		},
		stats: {
			pendingApprovals: 1,
			contractsExpiring: 2,
			openAuditFindings: 2,
			complianceScore: 72,
		},
		todaySchedule: [],
		departmentCompliance: [],
		activity: [],
		priorities: [
			priority({
				id: "c1",
				n: 1,
				title: "Acme MSA renewal",
				scope: "TODAY_HARD_DEADLINE",
				deadlineLabel: "Due today, 5:00 PM",
			}),
			priority({
				id: "c2",
				n: 2,
				title: "VendorX MSA",
				scope: "UPCOMING_SLA",
				deadlineLabel: "Due in 10 days",
			}),
		],
		history: [],
		...overrides,
	};
}

describe("buildDailyBriefEmailDrafts", () => {
	it("builds three distinct, real-data-grounded variants", () => {
		const drafts = buildDailyBriefEmailDrafts(dailyBrief());
		expect(drafts.map((d) => d.kind)).toEqual([
			"concise",
			"narrative",
			"action",
		]);
		expect(new Set(drafts.map((d) => d.title)).size).toBe(3);

		for (const draft of drafts) {
			expect(draft.body).toContain("72%");
			expect(draft.body).toContain("Acme MSA renewal (Due today, 5:00 PM)");
			expect(draft.body).toContain("VendorX MSA (Due in 10 days)");
		}
		// The concise and narrative variants lead with the brief's own summary line;
		// the action variant opens with a direct call-to-action instead.
		const bySummaryLead = drafts.filter((d) => d.kind !== "action");
		for (const draft of bySummaryLead) {
			expect(draft.body).toContain(dailyBrief().summary);
		}
	});

	it("only lists open priorities, never resolved ones", () => {
		const brief = dailyBrief({
			priorities: [
				priority({ id: "c1", title: "Open item", status: "OPEN" }),
				priority({ id: "c2", title: "Resolved item", status: "RESOLVED" }),
			],
		});
		const drafts = buildDailyBriefEmailDrafts(brief);
		for (const draft of drafts) {
			expect(draft.body).toContain("Open item");
			expect(draft.body).not.toContain("Resolved item");
		}
	});

	it("signs off with the sender's name when given, omits it otherwise", () => {
		const withName = buildDailyBriefEmailDrafts(dailyBrief(), "Jordan Lee");
		for (const draft of withName) {
			expect(draft.body).toContain("Jordan Lee");
		}
		const withoutName = buildDailyBriefEmailDrafts(dailyBrief());
		for (const draft of withoutName) {
			expect(draft.body).not.toContain("Jordan Lee");
		}
	});

	it("says so plainly when there are no open priorities, instead of an empty list", () => {
		const brief = dailyBrief({
			priorities: [priority({ status: "RESOLVED" })],
		});
		const drafts = buildDailyBriefEmailDrafts(brief);
		for (const draft of drafts) {
			expect(draft.body.toLowerCase()).toMatch(/resolved|no open|none/);
		}
	});

	it("formats plain drafts as HTML lists that round-trip with line breaks", () => {
		const [concise] = buildDailyBriefEmailDrafts(dailyBrief());
		const html = plainEmailToHtml(concise.body);
		expect(html).toContain("<ul");
		expect(html).toContain("<li");
		expect(html).toContain("<strong>72%</strong>");
		const plain = htmlEmailToPlain(html);
		expect(plain).toContain("• Acme MSA renewal");
		expect(plain).toContain("• VendorX MSA");
		expect(plain.indexOf("Acme MSA")).toBeLessThan(plain.indexOf("VendorX MSA"));
		expect(plain).not.toMatch(/days\)•/);
	});
});
