export type NotificationGroup =
	| "contracts"
	| "licenses"
	| "audits"
	| "compliance"
	| "tasks"
	| "files"
	| "system"
	| "other";

/** Type key -> group. Anything not listed here is resolved via entityType / title, else "other". */
const GROUP_BY_TYPE: Record<string, NotificationGroup> = {
	"contract-expiry": "contracts",
	"contract-renewal": "contracts",
	"contract-deleted": "contracts",
	"contract-pending-review": "contracts",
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
	file_shared: "files",
	"file-shared": "files",
	"system-update": "system",
	"user-invited": "system",
	"new-user-request": "system",
	"performance-metric": "system",
	"trial-expiry-warning": "system",
	calendar_shared: "system",
	event_reminder: "system",
	meeting_invite: "system",
	event_created: "system",
	event_updated: "system",
	event_cancelled: "system",
	"ticket-created": "system",
	"ticket-received": "system",
	"ticket-pr-opened": "system",
	"ticket-completed": "system",
};

/**
 * Ambiguous type keys (legacy writers used these for many domains).
 * Group comes from entityType / title, not from this map.
 */
const AMBIGUOUS_TYPES = new Set(["info", "success", "warning"]);

/** entityType on a notification -> sidebar group */
const GROUP_BY_ENTITY: Record<string, NotificationGroup> = {
	contract: "contracts",
	license: "licenses",
	audit: "audits",
	task: "tasks",
	file: "files",
	ticket: "system",
	finding: "audits",
};

/**
 * Title prefixes / patterns used when type is ambiguous or missing entityType.
 * Order matters: first match wins.
 */
const TITLE_GROUP_PATTERNS: Array<{ group: NotificationGroup; pattern: RegExp }> =
	[
		{ group: "tasks", pattern: /^task\b/i },
		{ group: "files", pattern: /\bshared with you$/i },
		{ group: "files", pattern: /^file\b/i },
		{ group: "contracts", pattern: /^contract\b/i },
		{ group: "licenses", pattern: /^license\b/i },
		{ group: "audits", pattern: /^audit\b/i },
		{ group: "compliance", pattern: /^compliance\b/i },
	];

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

function groupFromTitle(title?: string | null): NotificationGroup | null {
	const t = title?.trim();
	if (!t) return null;
	for (const { group, pattern } of TITLE_GROUP_PATTERNS) {
		if (pattern.test(t)) return group;
	}
	return null;
}

function groupFromEntityType(entityType?: string | null): NotificationGroup | null {
	if (!entityType) return null;
	return GROUP_BY_ENTITY[entityType] ?? null;
}

/**
 * Resolve which TYPES sidebar bucket a notification belongs in.
 * Prefer the stored type key; for ambiguous/legacy rows (`info`, etc.) use
 * entityType then the title (e.g. "Task assigned: …" → tasks).
 */
export function notificationGroupFor(
	type: string,
	entityType?: string | null,
	title?: string | null,
): NotificationGroup {
	if (type === "expiry") {
		if (entityType === "contract") return "contracts";
		if (entityType === "license") return "licenses";
		if (entityType === "audit") return "audits";
		return groupFromTitle(title) || "other";
	}

	if (!AMBIGUOUS_TYPES.has(type)) {
		const mapped = GROUP_BY_TYPE[type];
		if (mapped) return mapped;
		return (
			groupFromEntityType(entityType) ||
			groupFromTitle(title) ||
			"other"
		);
	}

	return (
		groupFromEntityType(entityType) ||
		groupFromTitle(title) ||
		"system"
	);
}

/**
 * Short uppercase label for the list row (TASK, FILE, …) aligned with the
 * sidebar TYPES bucket when the stored type key is a generic `info`.
 */
export function notificationTypeLabel(
	type: string,
	entityType?: string | null,
	title?: string | null,
): string {
	const group = notificationGroupFor(type, entityType, title);
	if (AMBIGUOUS_TYPES.has(type)) {
		const byGroup: Record<NotificationGroup, string> = {
			contracts: "Contract",
			licenses: "License",
			audits: "Audit",
			compliance: "Compliance",
			tasks: "Task",
			files: "File",
			system: "Info",
			other: "Info",
		};
		return byGroup[group];
	}
	return type.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Every type key this mapping knows about, for building a NOT IN (...) query for "other". */
export function knownTypeKeys(): string[] {
	return [...Object.keys(GROUP_BY_TYPE), ...AMBIGUOUS_TYPES];
}

/** Type keys that belong to a given group, for building a `type IN (...)` query. */
export function typeKeysForGroup(group: NotificationGroup): string[] {
	return Object.entries(GROUP_BY_TYPE)
		.filter(([, g]) => g === group)
		.map(([type]) => type);
}

/**
 * entityType values that should count toward a group when the row used an
 * ambiguous type (`info` / `success` / `warning`).
 */
export function entityTypesForGroup(group: NotificationGroup): string[] {
	return Object.entries(GROUP_BY_ENTITY)
		.filter(([, g]) => g === group)
		.map(([entity]) => entity);
}

/**
 * Ambiguous type keys that need entityType / title disambiguation.
 * Exported for server-side Query.or filters.
 */
export function ambiguousTypeKeys(): string[] {
	return [...AMBIGUOUS_TYPES];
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
	"file-shared",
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
