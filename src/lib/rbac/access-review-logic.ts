/**
 * Access reviews: pure helpers for picking who is in scope, tracking
 * decisions, and writing the CSV evidence. No database access here.
 */

import type { PermissionKey } from "@/constants/permissions";
import { isAssignmentActive } from "@/lib/rbac/access-expiry";
import {
	type AccessSnapshot,
	effectiveAssignmentsFromSnapshot,
	expandGroupAssignments,
} from "@/lib/rbac/group-grants";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";

export type ReviewDecision = "pending" | "keep" | "revoke";
export type ReviewStatus = "open" | "closed";

export const MAX_REVIEW_ITEMS = 2000;

export type ReviewItemDraft = {
	userId: string;
	roleId: string;
	/** Set when the access comes from a group; revoking removes the membership */
	viaGroupId: string | null;
};

export type ReviewItem = ReviewItemDraft & {
	$id: string;
	userName?: string | null;
	roleName?: string | null;
	decision: ReviewDecision;
	reviewerId?: string | null;
	decidedAt?: string | null;
	note?: string | null;
	appliedAt?: string | null;
};

/** Roles that grant at least one of the reviewed permissions. */
export function rolesGrantingAny(
	keysByRole: Record<string, readonly string[]>,
	permissionKeys: readonly string[],
): Set<string> {
	const result = new Set<string>();
	for (const [roleId, keys] of Object.entries(keysByRole)) {
		if (
			permissionKeys.some((k) => permissionSatisfied(keys, k as PermissionKey))
		) {
			result.add(roleId);
		}
	}
	return result;
}

/**
 * One item per way someone holds an in-scope role today: each direct
 * assignment, and each group that grants it.
 */
export function buildReviewItems(
	snapshot: AccessSnapshot,
	roleIds: ReadonlySet<string>,
	now: Date = new Date(),
): ReviewItemDraft[] {
	const seen = new Set<string>();
	const items: ReviewItemDraft[] = [];
	const push = (item: ReviewItemDraft) => {
		const key = `${item.userId}\u0000${item.roleId}\u0000${item.viaGroupId ?? ""}`;
		if (seen.has(key)) return;
		seen.add(key);
		items.push(item);
	};
	for (const row of snapshot.direct) {
		if (!roleIds.has(row.roleId) || !isAssignmentActive(row.expiresAt, now)) {
			continue;
		}
		push({ userId: row.userId, roleId: row.roleId, viaGroupId: null });
	}
	for (const g of expandGroupAssignments({
		memberships: snapshot.memberships,
		groupRoles: snapshot.groupRoles,
		now,
	})) {
		if (!roleIds.has(g.roleId)) continue;
		push({ userId: g.userId, roleId: g.roleId, viaGroupId: g.groupId });
	}
	return items.sort(
		(a, b) =>
			a.userId.localeCompare(b.userId) || a.roleId.localeCompare(b.roleId),
	);
}

/**
 * Unique people who currently hold each permission, through a direct role or
 * a group. Same grant rule as starting a review, including implied keys.
 */
export function holdersByPermission(
	snapshot: AccessSnapshot,
	keysByRole: Record<string, readonly string[]>,
	permissionKeys: readonly string[],
	now: Date = new Date(),
): Record<string, string[]> {
	const holders = new Map<string, Set<string>>();
	for (const key of permissionKeys) holders.set(key, new Set());
	for (const { userId, roleId } of effectiveAssignmentsFromSnapshot(
		snapshot,
		now,
	)) {
		const keys = keysByRole[roleId] ?? [];
		for (const key of permissionKeys) {
			if (permissionSatisfied(keys, key as PermissionKey)) {
				holders.get(key)?.add(userId);
			}
		}
	}
	const result: Record<string, string[]> = {};
	for (const [key, set] of holders) {
		result[key] = [...set].sort();
	}
	return result;
}

/** How many distinct people hold any of the selected keys. */
export function uniqueHolderCount(
	holderIds: Record<string, readonly string[]>,
	selectedKeys: Iterable<string>,
): number {
	const people = new Set<string>();
	for (const key of selectedKeys) {
		for (const id of holderIds[key] ?? []) people.add(id);
	}
	return people.size;
}

export type ReviewSummary = {
	total: number;
	pending: number;
	keep: number;
	revoke: number;
	revokeApplied: number;
	revokePending: number;
};

export function summarizeReview(
	items: ReadonlyArray<Pick<ReviewItem, "decision" | "appliedAt">>,
): ReviewSummary {
	const summary: ReviewSummary = {
		total: items.length,
		pending: 0,
		keep: 0,
		revoke: 0,
		revokeApplied: 0,
		revokePending: 0,
	};
	for (const item of items) {
		if (item.decision === "keep") summary.keep++;
		else if (item.decision === "revoke") {
			summary.revoke++;
			if (item.appliedAt) summary.revokeApplied++;
			else summary.revokePending++;
		} else summary.pending++;
	}
	return summary;
}

/** Why a review cannot be closed yet, or null when it can. */
export function closeBlocker(summary: ReviewSummary): string | null {
	if (summary.pending > 0) {
		return `${summary.pending} ${summary.pending === 1 ? "item still needs" : "items still need"} a decision.`;
	}
	if (summary.revokePending > 0) {
		return "Apply the revocations before closing the review.";
	}
	return null;
}

/** Set on a review item when the holder escalated self-review to the campaign owner. */
export const SELF_REVIEW_ESCALATION_NOTE = "self_escalated_to_campaign_owner";

export function isSelfReviewEscalated(item: Pick<ReviewItem, "note">): boolean {
	return item.note === SELF_REVIEW_ESCALATION_NOTE;
}

/** Nobody signs off on their own access. */
export function isSelfReview(
	item: Pick<ReviewItem, "userId">,
	reviewerIds: ReadonlyArray<string | null | undefined>,
): boolean {
	return reviewerIds.some((id) => Boolean(id) && id === item.userId);
}

export function parseDecision(raw: unknown): ReviewDecision | null {
	return raw === "keep" || raw === "revoke" || raw === "pending" ? raw : null;
}

/** CSV cell: quoted, and neutralized so spreadsheets never run it as a formula. */
export function csvCell(value: unknown): string {
	let text = value === null || value === undefined ? "" : String(value);
	if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
	return `"${text.replace(/"/g, '""')}"`;
}

export function buildAccessReviewCsv(input: {
	review: {
		name: string;
		status: string;
		permissionKeys: readonly string[];
		createdAt?: string;
		closedAt?: string | null;
	};
	items: ReadonlyArray<ReviewItem>;
	groupNames?: Record<string, string>;
	reviewerNames?: Record<string, string>;
}): string {
	const header = [
		"Review",
		"Status",
		"Permissions reviewed",
		"Person",
		"User ID",
		"Role",
		"Granted through",
		"Decision",
		"Reviewer",
		"Decided at",
		"Revocation applied at",
		"Note",
	];
	const lines = [header.map(csvCell).join(",")];
	for (const item of input.items) {
		lines.push(
			[
				input.review.name,
				input.review.status,
				input.review.permissionKeys.join(" "),
				item.userName || "",
				item.userId,
				item.roleName || item.roleId,
				item.viaGroupId
					? `Group: ${input.groupNames?.[item.viaGroupId] ?? item.viaGroupId}`
					: "Direct assignment",
				item.decision,
				item.reviewerId
					? (input.reviewerNames?.[item.reviewerId] ?? item.reviewerId)
					: "",
				item.decidedAt || "",
				item.appliedAt || "",
				item.note || "",
			]
				.map(csvCell)
				.join(","),
		);
	}
	return `${lines.join("\r\n")}\r\n`;
}

/**
 * Sensitive keys first, then rarest org-wide holder count. Ties keep key order
 * so the list stays stable as a reviewer moves between holders.
 */
export function rankReviewedPermissionKeys(
	keys: readonly string[],
	holderCounts: Record<string, number>,
	isSensitive: (key: string) => boolean,
): string[] {
	return [...keys].sort((a, b) => {
		const sensitiveDelta = Number(isSensitive(b)) - Number(isSensitive(a));
		if (sensitiveDelta !== 0) return sensitiveDelta;
		const countDelta = (holderCounts[a] ?? 0) - (holderCounts[b] ?? 0);
		if (countDelta !== 0) return countDelta;
		return a.localeCompare(b);
	});
}

/**
 * A permission is narrowly held when every current holder also holds the role
 * under review. Empty holder sets are not counted.
 */
export function countNarrowlyHeldPermissions(
	keys: readonly string[],
	holderIds: Record<string, readonly string[]>,
	roleHolderIds: ReadonlySet<string>,
): number {
	let count = 0;
	for (const key of keys) {
		const holders = holderIds[key] ?? [];
		if (holders.length === 0) continue;
		if (holders.every((id) => roleHolderIds.has(id))) count += 1;
	}
	return count;
}

/** Unique people who currently hold `roleId`, direct or through a group. */
export function holderIdsForRole(
	assignments: ReadonlyArray<{ userId: string; roleId: string }>,
	roleId: string,
): Set<string> {
	const ids = new Set<string>();
	for (const row of assignments) {
		if (row.roleId === roleId) ids.add(row.userId);
	}
	return ids;
}

/**
 * Access left after applying revoke decisions: direct items drop the
 * assignment, group items drop the person's membership in that group.
 */
export function snapshotAfterRevocations(
	snapshot: AccessSnapshot,
	items: ReadonlyArray<Pick<ReviewItem, "userId" | "roleId" | "viaGroupId">>,
): AccessSnapshot {
	const direct = new Set(
		items
			.filter((i) => !i.viaGroupId)
			.map((i) => `${i.userId}\u0000${i.roleId}`),
	);
	const groups = new Set(
		items
			.filter((i) => i.viaGroupId)
			.map((i) => `${i.userId}\u0000${i.viaGroupId}`),
	);
	return {
		direct: snapshot.direct.filter(
			(d) => !direct.has(`${d.userId}\u0000${d.roleId}`),
		),
		memberships: snapshot.memberships.filter(
			(m) => !groups.has(`${m.userId}\u0000${m.groupId}`),
		),
		groupRoles: snapshot.groupRoles,
	};
}
