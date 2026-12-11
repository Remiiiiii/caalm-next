import type { Fact } from "@/lib/notifications/metadataFacts";
import type { Ticket } from "@/lib/tickets/ticket.types";
import { resolveTicketLane } from "@/lib/tickets/ticket.types";

function str(v: unknown): string | null {
	return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Ticket id stored on the notification (entityId or metadata.ticketId). */
export function ticketIdFromNotification(input: {
	entityType?: string | null;
	entityId?: string | null;
	metadata?: string | null;
}): string | null {
	if (input.entityType === "ticket" && str(input.entityId)) {
		return str(input.entityId);
	}
	if (!input.metadata) return null;
	try {
		const parsed = JSON.parse(input.metadata) as Record<string, unknown>;
		return str(parsed.ticketId);
	} catch {
		return null;
	}
}

export function isTicketNotificationType(type: string): boolean {
	return type.startsWith("ticket-");
}

/**
 * Core IT ticket fields for the notification detail pane.
 * Matches what service desks surface first: number, priority, status,
 * requester, assignee, category, and department.
 */
export function buildTicketFacts(input: {
	ticket: Ticket;
	submitterImageUrl?: string | null;
	assigneeName?: string | null;
	assigneeImageUrl?: string | null;
	/** GitHub is IT-facing only. Non-IT viewers never get this fact. */
	includeGithub?: boolean;
}): Fact[] {
	const { ticket } = input;
	const facts: Fact[] = [];
	const push = (label: string, value: unknown) => {
		const v = str(value);
		if (v) facts.push({ label, value: v });
	};

	push("Ticket", ticket.ticketNumber || ticket.$id);
	push("Category", ticket.category);
	push("Department", ticket.department);
	push(
		"Type",
		resolveTicketLane(ticket) === "help" ? "Help" : "Engineering",
	);
	push("Priority", ticket.severity);
	push("Status", ticket.status.replaceAll("_", " "));

	const submitterName = str(ticket.submittedByName);
	if (submitterName && ticket.submittedByUserId) {
		facts.push({
			label: "Submitted by",
			value: submitterName,
			ownerId: ticket.submittedByUserId,
			ownerImageUrl: input.submitterImageUrl ?? null,
		});
	} else {
		push("Submitted by", submitterName);
	}

	const assigneeId = str(ticket.assigneeCaalmUserId);
	const assigneeName = str(input.assigneeName);
	if (assigneeId && assigneeName) {
		facts.push({
			label: "Assigned to",
			value: assigneeName,
			ownerId: assigneeId,
			ownerImageUrl: input.assigneeImageUrl ?? null,
		});
	} else if (assigneeName) {
		push("Assigned to", assigneeName);
	} else {
		facts.push({ label: "Assigned to", value: "Unassigned" });
	}

	push("Affected service", ticket.affectedModule);
	if (input.includeGithub) {
		push("GitHub", ticket.githubIssueUrl || ticket.prUrl);
	}

	return facts;
}

/** Snapshot facts when the live ticket row cannot be loaded. */
export function ticketFactsFromMetadata(
	metadataRaw?: string | null,
	options?: { includeGithub?: boolean },
): Fact[] | null {
	if (!metadataRaw) return null;
	let metadata: Record<string, unknown>;
	try {
		metadata = JSON.parse(metadataRaw);
	} catch {
		return null;
	}

	const facts: Fact[] = [];
	const push = (label: string, value: unknown) => {
		const v = str(value);
		if (v) facts.push({ label, value: v });
	};

	push("Ticket", metadata.ticketNumber);
	push("Category", metadata.category);
	push("Department", metadata.department);
	if (metadata.lane === "help" || metadata.lane === "engineering") {
		push("Type", metadata.lane === "help" ? "Help" : "Engineering");
	}
	push("Priority", metadata.severity);
	if (typeof metadata.status === "string" && metadata.status.trim()) {
		push("Status", metadata.status.replaceAll("_", " "));
	}

	const submitterName = str(metadata.submittedByName);
	const submitterId = str(metadata.submittedByUserId);
	if (submitterName && submitterId) {
		facts.push({
			label: "Submitted by",
			value: submitterName,
			ownerId: submitterId,
		});
	} else {
		push("Submitted by", submitterName);
	}

	const assigneeId = str(metadata.assigneeCaalmUserId);
	const assigneeName = str(metadata.assigneeName);
	if (assigneeId && assigneeName) {
		facts.push({
			label: "Assigned to",
			value: assigneeName,
			ownerId: assigneeId,
		});
	} else if (assigneeName) {
		push("Assigned to", assigneeName);
	} else if (facts.length > 0) {
		facts.push({ label: "Assigned to", value: "Unassigned" });
	}

	push("Affected service", metadata.affectedModule);
	if (options?.includeGithub) {
		push("GitHub", metadata.githubUrl);
	}

	return facts.length > 0 ? facts : null;
}

/** Compact metadata stamped onto ticket notifications for offline detail panes. */
export function ticketNotificationMetadata(ticket: Ticket): Record<string, unknown> {
	return {
		ticketId: ticket.$id,
		ticketNumber: ticket.ticketNumber || ticket.$id,
		title: ticket.title,
		severity: ticket.severity,
		status: ticket.status,
		category: ticket.category ?? null,
		department: ticket.department,
		lane: ticket.lane ?? null,
		submittedByName: ticket.submittedByName,
		submittedByUserId: ticket.submittedByUserId,
		assigneeCaalmUserId: ticket.assigneeCaalmUserId ?? null,
		affectedModule: ticket.affectedModule ?? null,
		githubUrl: ticket.githubIssueUrl || ticket.prUrl || null,
	};
}
