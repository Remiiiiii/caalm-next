/**
 * Data contract for the Ask CAALM daily brief and its "Today's priorities"
 * dropdown. See docs/internal/daily-brief/README.md for the design this
 * implements.
 */

export type DailyBriefScope = "TODAY_HARD_DEADLINE" | "UPCOMING_SLA";

export type DailyBriefStatus = "OPEN" | "RESOLVED";

export interface DailyBriefEntity {
	/** Human label, e.g. "VendorX MSA" or "SOC 2 evidence package". */
	label: string;
	/** Exact SLA/deadline timestamp already formatted for display, e.g. "Mon 10:00 AM". */
	dueLabel?: string;
	/** Deep link back to the system of record (contract, ticket, license). */
	href?: string;
}

export interface DailyBriefRelatedEvent {
	title: string;
	/** Display time, e.g. "1:00 PM". */
	time: string;
}

/**
 * "approve" / "request_changes" / "claim" call straight into the real
 * ContractApprovalWorkflowService routes. "remind" sends a real notification
 * to the owner. "navigate" is a plain link — used where the real action
 * needs more than one click (e.g. reassigning to a specific named person
 * needs a user picker that lives at /contracts/approvals, not here).
 */
export type DailyBriefActionKind =
	| "approve"
	| "request_changes"
	| "claim"
	| "remind";

export interface DailyBriefAction {
	id: string;
	/** Button label, e.g. "Approve" or "Remind Elena Vance". */
	label: string;
	kind: DailyBriefActionKind | "navigate";
	href?: string;
}

export interface DailyBriefPriority {
	id: string;
	n: number;
	title: string;
	scope: DailyBriefScope;
	status: DailyBriefStatus;
	resolvedAt: string | null;
	/** Resolution source, when status is RESOLVED (cross-checked against Activity). */
	resolvedVia?: string | null;
	/** Precomputed relative label, e.g. "4m ago" — computed server-side against generation time. */
	resolvedAgoLabel?: string | null;
	/** Dollar figure (ACV/TCV/lock-in cost). Null when the item isn't contract money. */
	financialImpact: string | null;
	entities: DailyBriefEntity[];
	assignee: string | null;
	/** Raw assignee id (accountId), for actions that need to address them — `assignee` is the display name. */
	ownerUserId: string | null;
	deadlineLabel: string;
	relatedEvent: DailyBriefRelatedEvent | null;
	why: string;
	whatThisMeans: string[];
	actions: DailyBriefAction[];
	/** Source reference so a mutation can find the underlying record. */
	source: {
		kind:
			| "contract_expiry"
			| "approval"
			| "contract_review"
			| "license"
			| "schedule";
		refId: string;
	};
	/** Prior calendar day this open item carried over from, if any ("YYYY-MM-DD"). */
	rolledOverFromDate?: string | null;
}

export interface DailyBriefScoreBreakdown {
	score: number;
	/** e.g. "Finance". The division this brief is scoped to. */
	dragDepartment: string;
	dragScore: number;
	/** Estimated points available if today's open hard deadlines are cleared. */
	potentialLiftPts: number;
	summary: string;
}

/** The dashboard-style stat row at the top of the brief. */
export interface DailyBriefStats {
	pendingApprovals: number;
	contractsExpiring: number;
	openAuditFindings: number;
	complianceScore: number;
}

export interface DailyBriefScheduleItem {
	id: string;
	/** "All day" or a formatted time, e.g. "10:00 AM". */
	time: string;
	title: string;
	/** e.g. "30m · Legal" — duration/location, whatever's available. */
	meta?: string;
	allDay: boolean;
}

export interface DailyBriefDepartmentCompliance {
	department: string;
	rate: number;
	compliant: number;
	total: number;
}

export interface DailyBriefActivityItem {
	id: string;
	action: string;
	description: string;
	userName?: string;
	timestamp: string;
	/** e.g. contract, license — from recent activity feed */
	entityType?: string;
	department?: string;
	/** Human sentence for the Activity card (actor, verb, type, dept, detail). */
	summary?: string;
}

/** One past day's brief, kept for the "Morning briefs" history list and the compliance trend chart. */
export interface DailyBriefWorkCalendar {
	/** Calendar date in the org timezone (YYYY-MM-DD). */
	calendarDateKey: string;
	/** Active briefing day (previous business day on weekends/holidays). */
	briefDateKey: string;
	isNonWorkDay: boolean;
	holidayName?: string | null;
}

export interface DailyBriefHistoryEntry {
	/** Local calendar date, "YYYY-MM-DD", in the org's own timezone. */
	date: string;
	summary: string;
	complianceScore: number;
}

export interface DailyBrief {
	division: string;
	departmentLabel: string;
	generatedAt: string;
	summary: string;
	scoreBreakdown: DailyBriefScoreBreakdown;
	stats: DailyBriefStats;
	todaySchedule: DailyBriefScheduleItem[];
	/** Always org-wide, for context, regardless of this brief's own division scope. */
	departmentCompliance: DailyBriefDepartmentCompliance[];
	activity: DailyBriefActivityItem[];
	priorities: DailyBriefPriority[];
	/** Most recent first, today included. Populated by the cache layer, not generate.ts. */
	history: DailyBriefHistoryEntry[];
	workCalendar?: DailyBriefWorkCalendar;
}
