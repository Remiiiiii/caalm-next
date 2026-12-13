import { afterEach, describe, expect, it, vi } from "vitest";
import {
	buildDailyBriefPriorities,
	deadlineLabel,
	findResolution,
	formatMoney,
	formatRelativeTime,
	scopeFor,
} from "@/lib/dashboard/daily-brief/build-priorities";
import { generateDailyBrief } from "@/lib/dashboard/daily-brief/generate";
import {
	narrateDailyBriefPriorities,
	summarizeDailyBrief,
} from "@/lib/dashboard/daily-brief/narrate";
import { secondsUntilNextLocalMidnight } from "@/lib/dashboard/daily-brief/time";
import type { DailyBriefPriority } from "@/lib/dashboard/daily-brief/types";
import type {
	DepartmentContractAtRisk,
	DepartmentDashboardData,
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

	it("merges a valid model response onto the matching open item by id", async () => {
		const generate = vi.fn(async () =>
			JSON.stringify({
				items: [
					{
						id: "c1",
						why: "Auto-renewal locks pricing for 12 months if missed.",
						whatThisMeans: ["Legal review open 5 days"],
						actionLabels: ["Remind Elena Vance"],
					},
				],
			}),
		);
		const result = await narrateDailyBriefPriorities([priority()], {
			generate,
		});
		expect(result[0]?.why).toBe(
			"Auto-renewal locks pricing for 12 months if missed.",
		);
		expect(result[0]?.whatThisMeans).toEqual(["Legal review open 5 days"]);
		expect(result[0]?.actions[0]?.label).toBe("Remind Elena Vance");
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

	it("builds a full brief from injected dependencies, with no real network calls", async () => {
		delete process.env.CLAUDE_API_KEY;
		const now = new Date("2026-01-05T12:00:00.000Z");

		const brief = await generateDailyBrief("finance", {
			fetchDepartmentData: async (division) => {
				expect(division).toBe("finance");
				return departmentData();
			},
			resolveOwnerNames: async (ids) => {
				expect(ids).toEqual(["user_1"]);
				return { user_1: "Elena Vance" };
			},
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
	});

	it("reports no drag and no lift once the division is at or above target", async () => {
		const brief = await generateDailyBrief("finance", {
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
			now: new Date("2026-01-05T12:00:00.000Z"),
		});
		expect(brief.scoreBreakdown.potentialLiftPts).toBe(0);
		expect(brief.scoreBreakdown.summary).toContain("at or above");
		expect(brief.priorities).toHaveLength(0);
	});
});
