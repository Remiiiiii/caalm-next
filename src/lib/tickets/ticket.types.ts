import type { EngineeringBugFields } from "./bug-report-body";
export const TICKET_STATUSES = [
	"OPEN",
	"ASSIGNED",
	"IN_PROGRESS",
	"PR_OPEN",
	"IN_REVIEW",
	"RESOLVED",
	"FAILED",
	"NEEDS_HUMAN",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_LANES = ["help", "engineering"] as const;
export type TicketLane = (typeof TICKET_LANES)[number];

export const ACTIVE_TICKET_STATUSES: TicketStatus[] = [
	"OPEN",
	"ASSIGNED",
	"IN_PROGRESS",
	"PR_OPEN",
	"IN_REVIEW",
	"FAILED",
	"NEEDS_HUMAN",
];

export const TICKET_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export type TicketSeverity = (typeof TICKET_SEVERITIES)[number];

export const TICKET_EVENT_TYPES = [
	"CREATED",
	"ISSUE_CREATED",
	"ASSIGNED",
	"CLAIMED",
	"ESCALATED",
	"MARKED_RESOLVED",
	"RESOLVE_CLICKED",
	"AGENT_STARTED",
	"PR_OPENED",
	"PR_MERGED",
	"CI_PASSED",
	"DEPLOYED",
	"ARCHIVED",
	"FAILED",
	"NEEDS_HUMAN",
] as const;

export type TicketEventType = (typeof TICKET_EVENT_TYPES)[number];

export type Ticket = {
	$id: string;
	/** Human reference, e.g. TKT-2026-0042. Per-org year sequence. */
	ticketNumber?: string | null;
	/** help = CAALM close; engineering = GitHub + agent. Missing ⇒ engineering. */
	lane?: TicketLane | null;
	title: string;
	description: string;
	category?: string;
	affectedModule?: string | null;
	/** Full URL of the in-app page where the issue was seen. */
	problemPageUrl?: string | null;
	impact?: TicketSeverity;
	urgency?: TicketSeverity;
	submittedByUserId: string;
	submittedByName: string;
	department: string;
	submittedAt: string;
	severity: TicketSeverity;
	status: TicketStatus;
	githubIssueNumber?: number | null;
	githubIssueUrl?: string | null;
	githubRepo?: string | null;
	assigneeGithubLogin?: string | null;
	assigneeCaalmUserId?: string | null;
	prNumber?: number | null;
	prUrl?: string | null;
	resolvedAt?: string | null;
	attachments?: string[];
	orgId: string;
	cursorAgentRunId?: string | null;
	/** Structured bug-report fields (engineering tickets). */
	stepsToReproduce?: string | null;
	expectedBehavior?: string | null;
	actualBehavior?: string | null;
	os?: string | null;
	environment?: string | null;
	confirmedNoDuplicate?: boolean | null;
	confirmedProductBug?: boolean | null;
	/** AI-suggested priority bucket, a hint only. Never used by assignment/status logic. */
	suggestedPriority?: TicketSeverity | null;
	/** One-sentence rationale for suggestedPriority, from the same agent. */
	suggestedPriorityReason?: string | null;
	$createdAt?: string;
	$updatedAt?: string;
};

export type TicketEvent = {
	$id: string;
	ticketId: string;
	eventType: TicketEventType;
	actor: string;
	timestamp: string;
	metadata?: string | null;
	$createdAt?: string;
};

export type CreateTicketInput = {
	title: string;
	description: string;
	lane: TicketLane;
	category: string;
	affectedModule?: string | null;
	problemPageUrl: string;
	impact: TicketSeverity;
	urgency: TicketSeverity;
	severity: TicketSeverity;
	attachmentIds?: string[];
	/** Engineering bug-report fields, stored on the ticket as well as in `description`. */
	bug?: EngineeringBugFields;
};

export type GitHubIssueSnapshot = {
	number: number;
	title: string;
	body: string;
	htmlUrl: string;
	state: string;
	labels: string[];
	assignees: string[];
	comments: Array<{
		id: number;
		author: string;
		body: string;
		createdAt: string;
	}>;
};

export function isTicketsEnabled(): boolean {
	return process.env.TICKETS_ENABLED === "true";
}

export function getTicketsRepo(): string {
	return process.env.GITHUB_TICKETS_REPO || "Remiiiiii/caalm-next";
}

/** Treat legacy rows without lane as engineering. */
export function resolveTicketLane(ticket: Pick<Ticket, "lane">): TicketLane {
	return ticket.lane === "help" ? "help" : "engineering";
}
