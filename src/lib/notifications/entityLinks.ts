export type NotificationEntityType =
	| "contract"
	| "license"
	| "audit"
	| "task"
	| "ticket"
	| "file"
	| "finding";

const HREF_BY_TYPE: Record<NotificationEntityType, string> = {
	contract: "/contracts",
	license: "/licenses",
	audit: "/audits",
	task: "/tasks",
	ticket: "/dashboard/it/tickets",
	file: "/files",
	finding: "/audit/findings",
};

const LABEL_BY_TYPE: Record<NotificationEntityType, string> = {
	contract: "Open contract",
	license: "Open license",
	audit: "Open audit",
	task: "Open task",
	ticket: "Open ticket",
	file: "Open file",
	finding: "Open finding",
};

/** Deep link to the record a notification is about, or null without both ids. */
export function notificationHrefFor(
	entityType: NotificationEntityType | string | undefined | null,
	entityId: string | undefined | null,
): string | null {
	if (!entityType || !entityId) return null;
	const kind = entityType as NotificationEntityType;
	if (kind === "contract") return `/contracts/${entityId}/details`;
	if (kind === "license") return `/licenses/${entityId}/details`;
	const base = HREF_BY_TYPE[kind];
	if (!base) return null;
	return `${base}/${entityId}`;
}

/** Canonical contract document details page (not list, not alert query). */
export function contractDetailsHref(contractId: string): string {
	return `/contracts/${contractId}/details`;
}

/** Canonical license document details page. */
export function licenseDetailsHref(licenseId: string): string {
	return `/licenses/${licenseId}/details`;
}

export function primaryActionLabelFor(
	entityType: NotificationEntityType | string | undefined | null,
): string {
	if (entityType && entityType in LABEL_BY_TYPE) {
		return LABEL_BY_TYPE[entityType as NotificationEntityType];
	}
	return "View";
}
