import type { DailyBriefPriority } from "./types";

const ACCOUNT_ID = /^[a-f0-9]{20}$/i;

/** True for typical Appwrite document ids we should never show in UI copy. */
export function looksLikeAccountId(value: string | null | undefined): boolean {
	if (!value) return false;
	return ACCOUNT_ID.test(value.trim());
}

/** Owner name for pills and labels — never a raw account id. */
export function humanAssignee(
	assignee: string | null,
	ownerUserId: string | null,
): string {
	if (assignee && !looksLikeAccountId(assignee)) return assignee;
	if (ownerUserId && !looksLikeAccountId(ownerUserId)) return ownerUserId;
	return "Unassigned";
}

export function isUnassignedPriority(priority: DailyBriefPriority): boolean {
	return humanAssignee(priority.assignee, priority.ownerUserId) === "Unassigned";
}

/** Strip raw ids from narration bullets when the model echoed them. */
export function humanizePriorityLine(line: string): string {
	let next = line;
	next = next.replace(/\b[a-f0-9]{20}\b/gi, "the assignee");
	next = next.replace(/Owner on file: the assignee/gi, "No owner assigned yet");
	next = next.replace(/Remind [a-f0-9]{20}/gi, "Remind assignee");
	return next;
}

/** Activity feed actor — map account ids to names when we have them. */
export function humanActivityActor(
	userName: string | undefined,
	nameMap: Record<string, string>,
): string {
	if (!userName) return "Someone";
	if (looksLikeAccountId(userName)) {
		return nameMap[userName] ?? "A teammate";
	}
	return userName;
}

export function humanizeActivityLine(line: string): string {
	return humanizePriorityLine(line);
}

function activityEntityLabel(type: string | undefined): string {
	const key = (type || "activity").toLowerCase();
	const labels: Record<string, string> = {
		contract: "Contract",
		license: "License",
		ticket: "IT ticket",
		approval: "Approval",
		audit: "Audit",
		finding: "Finding",
		file: "Document",
	};
	return labels[key] ?? "Update";
}

function activityVerb(action: string): string {
	const value = action.trim().toLowerCase();
	if (!value) return "updated";
	if (value.includes("approv")) return "approved";
	if (value.includes("reject") || value.includes("declin")) return "sent back";
	if (value.includes("comment")) return "commented on";
	if (value.includes("flag")) return "flagged";
	if (value.includes("assign")) return "assigned";
	if (value.includes("renew")) return "renewed";
	if (value.includes("sign")) return "signed";
	if (value.includes("upload")) return "uploaded";
	return value;
}

/** One clear line: who did what, on what kind of record, where, and the detail. */
export function buildActivitySummary(
	item: {
		action: string;
		description: string;
		userName?: string;
		entityType?: string;
		department?: string;
	},
	nameMap: Record<string, string> = {},
): string {
	const actor = humanActivityActor(item.userName, nameMap);
	const entity = activityEntityLabel(item.entityType);
	const dept = item.department?.trim()
		? ` · ${item.department}`
		: "";
	const detail = humanizeActivityLine(item.description).trim();
	const verb = activityVerb(item.action);
	const detailPart = detail ? `: ${detail}` : "";
	return `${actor} ${verb} · ${entity}${dept}${detailPart}`;
}

export function dailyBriefActivitySummary(
	item: {
		action: string;
		description: string;
		userName?: string;
		entityType?: string;
		department?: string;
		summary?: string;
	},
	nameMap: Record<string, string> = {},
): string {
	if (item.summary?.trim()) return item.summary.trim();
	return buildActivitySummary(item, nameMap);
}

export function contractApprovalsHref(contractId: string, extra?: string): string {
	const params = new URLSearchParams({ contractId });
	if (extra) params.set("focus", extra);
	return `/contracts/approvals?${params.toString()}`;
}