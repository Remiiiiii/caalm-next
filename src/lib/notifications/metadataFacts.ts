export type Fact = { label: string; value: string; dangerText?: string };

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
		case "file_shared":
			push("File", metadata.fileName);
			push("Shared by", metadata.sharedByName);
			break;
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
		case "new-user-request":
			push("Name", metadata.userFullName);
			push("Email", metadata.userEmail);
			break;
		case "ticket-created":
		case "ticket-received":
		case "ticket-completed":
			push("Ticket", metadata.ticketNumber);
			push("GitHub", metadata.githubUrl);
			break;
		case "contract-deleted":
			push("Contract", metadata.documentName);
			push("Department", metadata.department);
			break;
		case "license-deleted":
			push("License", metadata.documentName);
			push("Department", metadata.department);
			break;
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
