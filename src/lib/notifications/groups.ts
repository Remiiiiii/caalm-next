export type NotificationGroup =
	| "contracts"
	| "licenses"
	| "audits"
	| "compliance"
	| "tasks"
	| "files"
	| "system"
	| "other";

/** Type key -> group. Anything not listed here is "other", not folded into System. */
const GROUP_BY_TYPE: Record<string, NotificationGroup> = {
	"contract-expiry": "contracts",
	"contract-renewal": "contracts",
	"contract-deleted": "contracts",
	"obligation-reminder": "contracts",
	"license-expiry": "licenses",
	"license-deleted": "licenses",
	"audit-due": "audits",
	"audit-upcoming": "audits",
	"compliance-alert": "compliance",
	"deadline-approaching": "compliance",
	"task-assigned": "tasks",
	"task-completed": "tasks",
	"file-uploaded": "files",
	"system-update": "system",
	"user-invited": "system",
	"performance-metric": "system",
	calendar_shared: "system",
	info: "system",
};

/** Small colored dot per group, translucent fill (design: bg-{color}-500/70). */
export const GROUP_DOT_CLASS: Record<NotificationGroup, string> = {
	contracts: "bg-sky-500/70",
	licenses: "bg-violet-500/70",
	audits: "bg-orange-500/70",
	compliance: "bg-rose-500/70",
	tasks: "bg-teal-500/70",
	files: "bg-fuchsia-500/70",
	system: "bg-amber-500/70",
	other: "bg-neutral-400/70",
};

/**
 * The retired `expiry` type (no structured metadata, see spec §2) only tells
 * groups apart via entityType; everything else maps straight from its type
 * key, falling into "other" — not "system" — when the type key is unknown.
 */
export function notificationGroupFor(
	type: string,
	entityType?: string | null,
): NotificationGroup {
	if (type === "expiry") {
		if (entityType === "contract") return "contracts";
		if (entityType === "license") return "licenses";
		if (entityType === "audit") return "audits";
		return "other";
	}
	return GROUP_BY_TYPE[type] || "other";
}

/** Every type key this mapping knows about, for building a NOT IN (...) query for "other". */
export function knownTypeKeys(): string[] {
	return Object.keys(GROUP_BY_TYPE);
}

/** Type keys that belong to a given group, for building a `type IN (...)` query. */
export function typeKeysForGroup(group: NotificationGroup): string[] {
	return Object.entries(GROUP_BY_TYPE)
		.filter(([, g]) => g === group)
		.map(([type]) => type);
}

/**
 * Snooze defers a notification to resurface later — only meaningful when there's
 * still something to come back to. These type keys are one-time/historical: the
 * event already concluded (a deletion, a completed task, an upload ack, an invite
 * that went out), so there's nothing a later reminder would add.
 */
const NO_SNOOZE_TYPES = new Set([
	"task-completed",
	"file-uploaded",
	"file_shared",
	"contract-deleted",
	"license-deleted",
	"user-invited",
	"system-update",
	"performance-metric",
	"calendar_shared",
	"ticket-created",
	"ticket-received",
	"ticket-completed",
]);

/**
 * Whether this notification's CTA represents a pending/future action worth
 * deferring (due-date reminders, approvals still awaiting someone, assigned
 * work) vs. a closed/informational record. Approval-pipeline notifications are
 * all stored as type "info" (see approvalFactsFromMetadata), so for those we
 * look at metadata: an "activatedAt" fact means the contract/license is already
 * fully active — nothing left to act on — so no snooze.
 */
export function notificationSupportsSnooze(
	type: string,
	metadataRaw?: string | null,
): boolean {
	if (NO_SNOOZE_TYPES.has(type)) return false;
	if (type === "info" && metadataRaw) {
		try {
			const metadata = JSON.parse(metadataRaw) as Record<string, unknown>;
			if (metadata.activatedAt) return false;
		} catch {
			/* ignore malformed metadata */
		}
	}
	return true;
}
