import { fetchUserNamesByIds } from "@/lib/actions/user.actions";
import {
	getDepartmentDashboardData,
	getOrgWideDashboardData,
} from "@/lib/dashboard/department-dashboard.service";
import {
	type DepartmentDashboardData,
	ORG_WIDE_SCOPE,
} from "@/lib/dashboard/department-dashboard.types";
import { DEPARTMENT_COMPLIANCE_TARGET } from "@/lib/dashboard/department-performance";
import { buildDailyBriefPriorities } from "./build-priorities";
import type { NarrateDeps } from "./narrate";
import { narrateDailyBriefPriorities, summarizeDailyBrief } from "./narrate";
import type { DailyBrief, DailyBriefPriority } from "./types";

export interface GenerateDailyBriefDeps {
	fetchDepartmentData?: (division: string) => Promise<DepartmentDashboardData>;
	fetchOrgWideData?: () => Promise<DepartmentDashboardData>;
	resolveOwnerNames?: (ids: string[]) => Promise<Record<string, string>>;
	/** Injected in tests to avoid a real Claude call. */
	generate?: NarrateDeps["generate"];
	now?: Date;
}

async function defaultResolveOwnerNames(
	ids: string[],
): Promise<Record<string, string>> {
	const unique = [...new Set(ids.filter(Boolean))];
	if (unique.length === 0) return {};
	try {
		const users = await fetchUserNamesByIds(unique);
		const map: Record<string, string> = {};
		for (const user of users as Array<{ $id?: string; fullName?: string }>) {
			if (user.$id && user.fullName) map[user.$id] = user.fullName;
		}
		return map;
	} catch (error) {
		console.error(
			"[SERVER] generateDailyBrief: owner name lookup failed",
			error,
		);
		return {};
	}
}

function fallbackSummary(priorities: DailyBriefPriority[]): string {
	const open = priorities.filter((p) => p.status === "OPEN");
	if (open.length === 0) {
		return "Nothing urgent today — all tracked items are resolved or on schedule.";
	}
	const hardDeadlines = open.filter((p) => p.scope === "TODAY_HARD_DEADLINE");
	const lead = open[0];
	const clauses = [
		`${open.length} item${open.length === 1 ? "" : "s"} need${open.length === 1 ? "s" : ""} review this week`,
	];
	if (hardDeadlines.length > 0) {
		clauses.push(
			`${hardDeadlines.length} ${hardDeadlines.length === 1 ? "is" : "are"} due today`,
		);
	}
	if (lead) {
		clauses.push(`starting with ${lead.title}`);
	}
	return `${clauses.join(", ")}.`;
}

function computeScoreBreakdown(
	departmentLabel: string,
	complianceRate: number | null,
	openHardDeadlineCount: number,
	totalContracts: number,
): DailyBrief["scoreBreakdown"] {
	const score = complianceRate ?? 0;
	const gap = Math.max(0, DEPARTMENT_COMPLIANCE_TARGET - score);
	const potentialLiftPts =
		totalContracts > 0
			? Math.min(
					gap,
					Math.round((openHardDeadlineCount / totalContracts) * 100),
				)
			: 0;
	const summary =
		score >= DEPARTMENT_COMPLIANCE_TARGET
			? `${departmentLabel} is at or above its ${DEPARTMENT_COMPLIANCE_TARGET}% compliance target.`
			: `Dragged down by ${departmentLabel} (${score}%)${
					potentialLiftPts > 0
						? `; resolving today's items lifts it by an estimated ${potentialLiftPts} pt${potentialLiftPts === 1 ? "" : "s"}`
						: ""
				}.`;
	return {
		score,
		dragDepartment: departmentLabel,
		dragScore: score,
		potentialLiftPts,
		summary,
	};
}

/**
 * Builds the full daily brief for one division — or, when `scopeKey` is
 * ORG_WIDE_SCOPE, for every department and division combined (Super Admin /
 * Organization Admin). Real dashboard data in, Claude-written narration
 * layered on top of it, never the other way around. Every dependency is
 * injectable so this can be unit tested without Appwrite or an API key.
 */
export async function generateDailyBrief(
	scopeKey: string,
	deps: GenerateDailyBriefDeps = {},
): Promise<DailyBrief> {
	const fetchDepartmentData =
		deps.fetchDepartmentData ?? getDepartmentDashboardData;
	const fetchOrgWideData = deps.fetchOrgWideData ?? getOrgWideDashboardData;
	const resolveOwnerNames = deps.resolveOwnerNames ?? defaultResolveOwnerNames;
	const now = deps.now ?? new Date();

	const data =
		scopeKey === ORG_WIDE_SCOPE
			? await fetchOrgWideData()
			: await fetchDepartmentData(scopeKey);

	const ownerIds = data.contractsAtRisk
		.map((c) => c.owner)
		.filter((owner): owner is string => Boolean(owner));
	const ownerDisplayNames = await resolveOwnerNames(ownerIds);

	const factualPriorities = buildDailyBriefPriorities({
		contractsAtRisk: data.contractsAtRisk,
		recentActivity: data.recentActivity,
		ownerDisplayNames,
		now,
	});

	const priorities = await narrateDailyBriefPriorities(factualPriorities, {
		generate: deps.generate,
	});

	const openHardDeadlines = priorities.filter(
		(p) => p.status === "OPEN" && p.scope === "TODAY_HARD_DEADLINE",
	).length;

	const scoreBreakdown = computeScoreBreakdown(
		data.departmentLabel,
		data.stats.complianceRate,
		openHardDeadlines,
		data.stats.totalContracts,
	);

	const summary = await summarizeDailyBrief(
		priorities,
		fallbackSummary(priorities),
		{ generate: deps.generate },
	);

	return {
		division: data.division,
		departmentLabel: data.departmentLabel,
		generatedAt: now.toISOString(),
		summary,
		scoreBreakdown,
		priorities,
	};
}
