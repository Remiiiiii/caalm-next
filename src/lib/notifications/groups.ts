export type NotificationGroup =
	| "contracts"
	| "licenses"
	| "audits"
	| "compliance"
	| "tasks"
	| "files"
	| "system";

/** Type key -> group, per the split-view spec §4.2. Unknown types fall into System. */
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

/**
 * The retired `expiry` type (no structured metadata, see spec §2) only tells
 * groups apart via entityType; everything else maps straight from its type key.
 */
export function notificationGroupFor(
	type: string,
	entityType?: string | null,
): NotificationGroup {
	if (type === "expiry") {
		if (entityType === "contract") return "contracts";
		if (entityType === "license") return "licenses";
		if (entityType === "audit") return "audits";
		return "system";
	}
	return GROUP_BY_TYPE[type] || "system";
}

/** Type keys that belong to a given group, for building a `type IN (...)` query. */
export function typeKeysForGroup(group: NotificationGroup): string[] {
	return Object.entries(GROUP_BY_TYPE)
		.filter(([, g]) => g === group)
		.map(([type]) => type);
}
