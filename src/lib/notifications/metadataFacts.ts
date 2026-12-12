import { ticketFactsFromMetadata } from "@/lib/notifications/ticketFacts";

export type Fact = {
	label: string;
	value: string;
	/** Expired / overdue secondary (shown in red). */
	dangerText?: string;
	/** Soft secondary after · (e.g. "13 days left" on Ends). */
	subText?: string;
	/** Owner lookup key; `value` is the display name, never the raw id. */
	ownerId?: string;
	ownerImageUrl?: string | null;
	progressCompleted?: number;
	progressTotal?: number;
	/** Overrides the default "X of Y" text under the progress bar. */
	progressLabel?: string;
};

function str(v: unknown): string | null {
	return typeof v === "string" && v.trim() ? v.trim() : null;
}

/**
 * Most notifications (tasks, files, meetings, tickets, deletions, invites)
 * never had a live record to look up — but the data producers already stashed
 * useful detail in `metadata`. Surface it instead of leaving the detail pane
 * blank for anything without an entityType/entityId.
 */
export function factsFromMetadata(
	type: string,
	metadataRaw?: string | null,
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

	switch (type) {
		case "info":
		case "task-assigned":
		case "task-completed":
			push("Task", metadata.taskTitle);
			push("Due date", metadata.dueDate);
			push("Assigned by", metadata.assignedBy);
			break;
		case "file-uploaded":
		case "file_shared": {
			push("File", metadata.fileName);
			push("Type", metadata.fileType || metadata.type);
			push("Size", metadata.fileSizeLabel);
			const sharedByName = str(metadata.sharedByName);
			const sharedById = str(metadata.sharedBy);
			if (sharedByName && sharedById) {
				facts.push({
					label: "Shared by",
					value: sharedByName,
					ownerId: sharedById,
					ownerImageUrl:
						typeof metadata.sharedByImageUrl === "string"
							? metadata.sharedByImageUrl
							: null,
				});
			} else {
				push("Shared by", sharedByName);
			}
			push("Access", metadata.accessLabel || "Can view");
			push("Department", metadata.department);
			push("Shared on", metadata.sharedOn);
			break;
		}
		case "meeting_invite":
		case "event_reminder":
			push("Meeting", metadata.title);
			push("Date", metadata.date);
			push(
				"Time",
				metadata.startTime
					? metadata.endTime
						? `${metadata.startTime} - ${metadata.endTime}`
						: metadata.startTime
					: null,
			);
			push("Organizer", metadata.organizerName);
			break;
		case "new-user-request": {
			const requesterName = str(metadata.userFullName);
			const requesterId = str(metadata.userId);
			if (requesterName && requesterId) {
				facts.push({
					label: "Name",
					value: requesterName,
					ownerId: requesterId,
					ownerImageUrl:
						typeof metadata.userImageUrl === "string"
							? metadata.userImageUrl
							: null,
				});
			} else {
				push("Name", requesterName);
			}
			push("Email", metadata.userEmail);
			push("Department", metadata.department);
			push("Organization", metadata.organization);
			push("Requested access", metadata.requestedAccess || "CAALM account");
			push("Status", metadata.requestStatus || "Pending review");
			push("Requested on", metadata.requestedOn);
			break;
		}
		case "ticket-created":
		case "ticket-received":
		case "ticket-completed":
		case "ticket-pr-opened": {
			// GitHub is omitted here; the context route re-builds ticket facts
			// with includeGithub only for IT department viewers.
			const ticketFacts = ticketFactsFromMetadata(metadataRaw, {
				includeGithub: false,
			});
			if (ticketFacts) return ticketFacts;
			push("Ticket", metadata.ticketNumber);
			break;
		}
		case "contract-deleted":
			push("Contract", metadata.documentName);
			push("Department", metadata.department);
			break;
		case "license-deleted":
			push("License", metadata.documentName);
			push("Department", metadata.department);
			break;
		case "ai-usage-threshold": {
			push("Organization", metadata.organizationName);
			push("Plan", metadata.planLabel);
			const used = Number(metadata.used);
			const limit = Number(metadata.limit);
			if (Number.isFinite(used) && Number.isFinite(limit) && limit > 0) {
				const pct = Math.round((used / limit) * 100);
				facts.push({
					label: "Usage",
					value: `${used} of ${limit} AI extractions`,
					progressCompleted: used,
					progressTotal: limit,
					progressLabel: `${pct}% used`,
				});
			}
			push(metadata.isTrial ? "Trial ends" : "Renews", metadata.renewsAt);
			break;
		}
		case "trial-expiry-warning": {
			push("Organization", metadata.organizationName);
			push(
				"Days left",
				metadata.daysRemaining != null
					? String(metadata.daysRemaining)
					: metadata.thresholdDays != null
						? String(metadata.thresholdDays)
						: null,
			);
			push("Trial ends", metadata.trialEndsAt);
			push("What happens next", "Paid features stop unless you choose a plan");
			break;
		}
		default:
			// Unmapped type: still try the handful of keys producers reuse most.
			push("Department", metadata.department);
			push("Due date", metadata.dueDate);
	}

	return facts.length > 0 ? facts : null;
}

/**
 * Extra facts for approval-pipeline notifications (reassigned / activated /
 * ready-for-signature) layered on top of the live-record facts already built
 * from entityType+entityId — who did it, who it's for, and when, keyed off
 * metadata fields rather than `type` (approval notifications are all stored
 * as type "info").
 */
export function approvalFactsFromMetadata(metadataRaw?: string | null): Fact[] {
	if (!metadataRaw) return [];
	let metadata: Record<string, unknown>;
	try {
		metadata = JSON.parse(metadataRaw);
	} catch {
		return [];
	}

	const facts: Fact[] = [];
	const push = (label: string, value: unknown) => {
		const v = str(value);
		if (v) facts.push({ label, value: v });
	};
	const withDept = (name: unknown, department: unknown) => {
		const n = str(name);
		if (!n) return null;
		const d = str(department);
		return d ? `${n} (${d})` : n;
	};

	if (metadata.reassignedByName) {
		push("Reassigned by", withDept(metadata.reassignedByName, metadata.reassignedByDepartment));
		push("Assigned to", withDept(metadata.assigneeNames, metadata.assigneeDepartments));
		push("Reason", metadata.reassignReason);
		push(
			"Date",
			typeof metadata.reassignedAt === "string"
				? metadata.reassignedAt.slice(0, 10)
				: null,
		);
	} else if (metadata.approvedByName) {
		push("Approved by", withDept(metadata.approvedByName, metadata.approvedByDepartment));
		push("Owner", withDept(metadata.ownerName, metadata.ownerDepartment));
		push(
			"Date",
			typeof metadata.activatedAt === "string"
				? metadata.activatedAt.slice(0, 10)
				: null,
		);
	}

	return facts;
}
