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
	files: "bg-slate-400/70",
	system: "bg-zinc-500/70",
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
