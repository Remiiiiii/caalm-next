/**
 * Access reviews (certification campaigns): snapshot who holds sensitive
 * access, record keep or revoke per item, apply revocations, and close with
 * evidence. Every step is audited.
 */

import { ID, Query } from "node-appwrite";
import { ALL_PERMISSIONS } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	buildReviewItems,
	closeBlocker,
	holdersByPermission,
	isSelfReview,
	isSelfReviewEscalated,
	SELF_REVIEW_ESCALATION_NOTE,
	MAX_REVIEW_ITEMS,
	parseDecision,
	type ReviewItem,
	type ReviewStatus,
	rolesGrantingAny,
	snapshotAfterRevocations,
	summarizeReview,
} from "@/lib/rbac/access-review-logic";
import { type AuditActor, GovernanceError } from "@/lib/rbac/governance-http";
import { effectiveAssignmentsFromSnapshot } from "@/lib/rbac/group-grants";
import {
	GROUP_TABLES,
	listGroupsForOrg,
	loadOrgAccessSnapshot,
} from "@/lib/rbac/groups";
import { listAllRows } from "@/lib/rbac/paginate";
import { LAST_ADMIN_ERROR, wouldLockOutOrg } from "@/lib/rbac/role-guards";
import { getPermissionKeysByRole, getRole } from "@/lib/rbac/roles";
import { logAuditEvent } from "@/lib/services/audit-logger";
import CacheManager from "@/lib/services/cache-manager";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

export type AccessReview = {
	$id: string;
	orgId: string;
	name: string;
	status: ReviewStatus;
	permissionKeys: string[];
	dueAt?: string | null;
	createdBy?: string | null;
	closedAt?: string | null;
	closedBy?: string | null;
	$createdAt?: string;
};

const databaseId = () => appwriteConfig.databaseId || "default-db";
const reviewsTable = () => appwriteConfig.accessReviewsCollectionId;
const itemsTable = () => appwriteConfig.accessReviewItemsCollectionId;

function auditReview(
	actor: AuditActor,
	review: Pick<AccessReview, "$id" | "orgId" | "name">,
	entry: {
		event_id: string;
		event_title: string;
		action: "create" | "update" | "delete" | "export";
		summary: string;
		changes?: Array<{
			field: string;
			before?: string | null;
			after?: string | null;
		}>;
		metadata?: Record<string, unknown>;
	},
) {
	return logAuditEvent({
		...entry,
		source: "caalm",
		user_id: actor.id,
		user_name: actor.name,
		user_email: actor.email,
		orgId: review.orgId,
		status: "success",
		module: "governance",
		target_type: "access_review",
		target_id: review.$id,
		target_label: review.name,
	});
}

export async function getReviewForOrg(
	reviewId: string,
	orgId: string,
): Promise<AccessReview> {
	try {
		const { tablesDB } = await createAdminClient();
		const row = (await tablesDB.getRow({
			databaseId: databaseId(),
			tableId: reviewsTable(),
			rowId: reviewId,
		})) as unknown as AccessReview;
		if (row?.orgId === orgId) return row;
	} catch {
		// fall through to not found
	}
	throw new GovernanceError(404, "Access review not found");
}

export async function listReviewItems(
	reviewId: string,
	orgId: string,
): Promise<ReviewItem[]> {
	const { tablesDB } = await createAdminClient();
	const rows = await listAllRows<ReviewItem & { orgId: string }>(tablesDB, {
		databaseId: databaseId(),
		tableId: itemsTable(),
		queries: [Query.equal("reviewId", reviewId), Query.equal("orgId", orgId)],
	});
	return rows.map((r) => ({
		$id: r.$id,
		userId: r.userId,
		userName: r.userName ?? null,
		roleId: r.roleId,
		roleName: r.roleName ?? null,
		viaGroupId: r.viaGroupId || null,
		decision: parseDecision(r.decision) ?? "pending",
		reviewerId: r.reviewerId ?? null,
		decidedAt: r.decidedAt ?? null,
		note: r.note ?? null,
		appliedAt: r.appliedAt ?? null,
	}));
}

export async function listAccessReviews(orgId: string) {
	const { tablesDB } = await createAdminClient();
	const reviews = await listAllRows<AccessReview>(tablesDB, {
		databaseId: databaseId(),
		tableId: reviewsTable(),
		queries: [Query.equal("orgId", orgId)],
	});
	const items = await listAllRows<ReviewItem & { reviewId: string }>(tablesDB, {
		databaseId: databaseId(),
		tableId: itemsTable(),
		queries: [
			Query.equal("orgId", orgId),
			Query.select(["$id", "reviewId", "decision", "appliedAt"]),
		],
	});
	return reviews
		.map((r) => ({
			...r,
			summary: summarizeReview(
				items
					.filter((i) => i.reviewId === r.$id)
					.map((i) => ({
						decision: parseDecision(i.decision) ?? "pending",
						appliedAt: i.appliedAt,
					})),
			),
		}))
		.sort((a, b) => String(b.$createdAt).localeCompare(String(a.$createdAt)));
}

/**
 * Indicative holder counts for the start-review picker. The authoritative
 * snapshot is still taken when the review is created.
 */
export async function loadPermissionHolderCounts(orgId: string): Promise<{
	counts: Record<string, number>;
	holderIds: Record<string, string[]>;
}> {
	const snapshot = await loadOrgAccessSnapshot(orgId);
	const heldRoleIds = [
		...new Set([
			...snapshot.direct.map((d) => d.roleId),
			...snapshot.groupRoles.map((g) => g.roleId),
		]),
	];
	const keysByRole = await getPermissionKeysByRole(heldRoleIds);
	const holderIds = holdersByPermission(
		snapshot,
		keysByRole,
		ALL_PERMISSIONS,
	);
	const counts: Record<string, number> = {};
	for (const [key, ids] of Object.entries(holderIds)) {
		counts[key] = ids.length;
	}
	return { counts, holderIds };
}

/** Start a review: snapshot every holder of roles that carry the permissions. */
export async function createAccessReview(input: {
	orgId: string;
	name: unknown;
	permissionKeys: unknown;
	dueAt?: unknown;
	actor: AuditActor;
}): Promise<AccessReview> {
	const name = typeof input.name === "string" ? input.name.trim() : "";
	if (!name) throw new GovernanceError(400, "Give the review a name.");
	if (name.length > 160) {
		throw new GovernanceError(
			400,
			"Review names can be at most 160 characters.",
		);
	}
	const keys = Array.isArray(input.permissionKeys)
		? [
				...new Set(
					input.permissionKeys.filter(
						(k): k is string =>
							typeof k === "string" && ALL_PERMISSIONS.includes(k),
					),
				),
			]
		: [];
	if (keys.length === 0) {
		throw new GovernanceError(400, "Pick at least one permission to review.");
	}
	let dueAt: string | null = null;
	if (input.dueAt) {
		const time = Date.parse(String(input.dueAt));
		if (!Number.isFinite(time)) {
			throw new GovernanceError(400, "Choose a valid due date.");
		}
		dueAt = new Date(time).toISOString();
	}

	// Look at every role actually held in the org (direct or through groups)
	const snapshot = await loadOrgAccessSnapshot(input.orgId);
	const heldRoleIds = [
		...new Set([
			...snapshot.direct.map((d) => d.roleId),
			...snapshot.groupRoles.map((g) => g.roleId),
		]),
	];
	const keysByRole = await getPermissionKeysByRole(heldRoleIds);
	const roleIds = rolesGrantingAny(keysByRole, keys);
	const drafts = buildReviewItems(snapshot, roleIds);
	if (drafts.length === 0) {
		throw new GovernanceError(
			400,
			"Nobody in your organization holds these permissions right now.",
		);
	}
	if (drafts.length > MAX_REVIEW_ITEMS) {
		throw new GovernanceError(
			400,
			`This review would cover ${drafts.length} assignments. Pick fewer permissions (limit ${MAX_REVIEW_ITEMS}).`,
		);
	}

	const roleNames = new Map(
		(await Promise.all([...roleIds].map((id) => getRole(id))))
			.filter((r): r is NonNullable<typeof r> => Boolean(r))
			.map((r) => [r.$id, r.name]),
	);
	const profiles = await getUserProfiles(drafts.map((d) => d.userId));
	const { tablesDB } = await createAdminClient();
	const review = (await tablesDB.createRow({
		databaseId: databaseId(),
		tableId: reviewsTable(),
		rowId: ID.unique(),
		data: {
			orgId: input.orgId,
			name,
			status: "open",
			permissionKeys: keys,
			dueAt,
			createdBy: input.actor.id,
		},
	})) as unknown as AccessReview;

	for (const draft of drafts) {
		await tablesDB.createRow({
			databaseId: databaseId(),
			tableId: itemsTable(),
			rowId: ID.unique(),
			data: {
				reviewId: review.$id,
				orgId: input.orgId,
				userId: draft.userId,
				userName: profiles[draft.userId]?.name || null,
				roleId: draft.roleId,
				roleName: roleNames.get(draft.roleId) ?? null,
				viaGroupId: draft.viaGroupId,
				decision: "pending",
			},
		});
	}

	await auditReview(input.actor, review, {
		event_id: "access_review_created",
		event_title: "Access review started",
		action: "create",
		summary: `${input.actor.name} started access review "${name}" covering ${drafts.length} assignments`,
		changes: [
			{ field: "permissionKeys", before: null, after: keys.join(", ") },
		],
		metadata: { itemCount: drafts.length, roleIds: [...roleIds] },
	});
	return review;
}

/** Holder escalates their own row to the campaign owner to decide. */
export async function escalateSelfReviewItem(input: {
	orgId: string;
	reviewId: string;
	itemId: string;
	actor: AuditActor;
	reviewerIds: Array<string | null | undefined>;
}): Promise<void> {
	const review = await getReviewForOrg(input.reviewId, input.orgId);
	if (review.status !== "open") {
		throw new GovernanceError(409, "This review is closed.");
	}
	const items = await listReviewItems(review.$id, input.orgId);
	const item = items.find((i) => i.$id === input.itemId);
	if (!item) throw new GovernanceError(404, "Review item not found");
	if (!isSelfReview(item, input.reviewerIds)) {
		throw new GovernanceError(403, "Only the holder can escalate their own row.");
	}
	if (item.decision !== "pending") {
		throw new GovernanceError(409, "This row already has a decision.");
	}
	if (isSelfReviewEscalated(item)) {
		return;
	}
	const { tablesDB } = await createAdminClient();
	await tablesDB.updateRow({
		databaseId: databaseId(),
		tableId: itemsTable(),
		rowId: item.$id,
		data: { note: SELF_REVIEW_ESCALATION_NOTE },
	});
	await auditReview(input.actor, review, {
		event_id: "access_review_self_escalated",
		event_title: "Self-review escalated",
		action: "update",
		summary: `${input.actor.name} asked the campaign owner to decide their access in "${review.name}"`,
		metadata: { itemId: item.$id, userId: item.userId, roleId: item.roleId },
	});
}

/** Record keep or revoke decisions. The reviewer cannot decide their own access. */
export async function decideReviewItems(input: {
	orgId: string;
	reviewId: string;
	decisions: unknown;
	actor: AuditActor;
	reviewerIds: Array<string | null | undefined>;
}): Promise<number> {
	const review = await getReviewForOrg(input.reviewId, input.orgId);
	if (review.status !== "open") {
		throw new GovernanceError(409, "This review is closed.");
	}
	if (!Array.isArray(input.decisions) || input.decisions.length === 0) {
		throw new GovernanceError(400, "No decisions to save.");
	}
	const items = new Map(
		(await listReviewItems(review.$id, input.orgId)).map((i) => [i.$id, i]),
	);
	const { tablesDB } = await createAdminClient();
	const changes: Array<{ field: string; before: string; after: string }> = [];
	const now = new Date().toISOString();

	for (const raw of input.decisions as Array<Record<string, unknown>>) {
		const item = items.get(String(raw?.itemId ?? ""));
		if (!item) throw new GovernanceError(404, "Review item not found");
		const decision = parseDecision(raw.decision);
		if (!decision || decision === "pending") {
			throw new GovernanceError(400, "Decision must be keep or revoke.");
		}
		if (decision === "revoke") {
			const noteTrimmed =
				typeof raw.note === "string" ? raw.note.trim() : "";
			if (!noteTrimmed) {
				throw new GovernanceError(
					400,
					"Add a short reason when you revoke access.",
				);
			}
		}
		if (item.appliedAt) {
			throw new GovernanceError(
				409,
				"That access was already revoked and cannot be changed.",
			);
		}
		if (isSelfReview(item, input.reviewerIds)) {
			throw new GovernanceError(
				403,
				"You cannot review your own access. Ask another reviewer.",
			);
		}
		const note =
			typeof raw.note === "string" ? raw.note.trim().slice(0, 512) : null;
		if (decision === item.decision && (note ?? null) === (item.note ?? null)) {
			continue;
		}
		await tablesDB.updateRow({
			databaseId: databaseId(),
			tableId: itemsTable(),
			rowId: item.$id,
			data: {
				decision,
				note,
				reviewerId: decision === "pending" ? null : input.actor.id,
				decidedAt: decision === "pending" ? null : now,
			},
		});
		changes.push({
			field: `item:${item.userId}:${item.roleId}`,
			before: item.decision,
			after: decision,
		});
	}

	if (changes.length > 0) {
		await auditReview(input.actor, review, {
			event_id: "access_review_decided",
			event_title: "Access review decisions recorded",
			action: "update",
			summary: `${input.actor.name} recorded ${changes.length} ${changes.length === 1 ? "decision" : "decisions"} in "${review.name}"`,
			changes,
		});
	}
	return changes.length;
}

/** Remove access for every revoke decision not yet applied. */
export async function applyReviewRevocations(input: {
	orgId: string;
	reviewId: string;
	actor: AuditActor;
}): Promise<number> {
	const review = await getReviewForOrg(input.reviewId, input.orgId);
	if (review.status !== "open") {
		throw new GovernanceError(409, "This review is closed.");
	}
	const toApply = (await listReviewItems(review.$id, input.orgId)).filter(
		(i) => i.decision === "revoke" && !i.appliedAt,
	);
	if (toApply.length === 0) return 0;

	const before = await loadOrgAccessSnapshot(input.orgId);
	const after = snapshotAfterRevocations(before, toApply);
	if (
		await wouldLockOutOrg({
			before: effectiveAssignmentsFromSnapshot(before),
			after: effectiveAssignmentsFromSnapshot(after),
		})
	) {
		throw new GovernanceError(409, LAST_ADMIN_ERROR);
	}

	const { tablesDB } = await createAdminClient();
	const groupNames = new Map(
		(await listGroupsForOrg(input.orgId)).map((g) => [g.$id, g.name]),
	);
	const now = new Date().toISOString();
	for (const item of toApply) {
		if (item.viaGroupId) {
			const rows = await listAllRows<{ $id: string }>(tablesDB, {
				databaseId: databaseId(),
				tableId: GROUP_TABLES.members(),
				queries: [
					Query.equal("groupId", item.viaGroupId),
					Query.equal("userId", item.userId),
					Query.equal("orgId", input.orgId),
				],
			});
			for (const row of rows) {
				await tablesDB.deleteRow({
					databaseId: databaseId(),
					tableId: GROUP_TABLES.members(),
					rowId: row.$id,
				});
			}
		} else {
			const rows = await listAllRows<{ $id: string }>(tablesDB, {
				databaseId: databaseId(),
				tableId: "user_roles",
				queries: [
					Query.equal("userId", item.userId),
					Query.equal("roleId", item.roleId),
					Query.equal("orgId", input.orgId),
				],
			});
			for (const row of rows) {
				await tablesDB.deleteRow({
					databaseId: databaseId(),
					tableId: "user_roles",
					rowId: row.$id,
				});
			}
		}
		await tablesDB.updateRow({
			databaseId: databaseId(),
			tableId: itemsTable(),
			rowId: item.$id,
			data: { appliedAt: now },
		});
		const via = item.viaGroupId
			? `membership in group "${groupNames.get(item.viaGroupId) ?? item.viaGroupId}"`
			: `role "${item.roleName ?? item.roleId}"`;
		await auditReview(input.actor, review, {
			event_id: "access_review_revoked",
			event_title: "Access revoked by review",
			action: "delete",
			summary: `${input.actor.name} revoked ${item.userName || item.userId}'s ${via} (access review "${review.name}")`,
			changes: item.viaGroupId
				? [
						{
							field: `member:${item.userId}`,
							before: item.viaGroupId,
							after: null,
						},
					]
				: [{ field: `role:${item.userId}`, before: item.roleId, after: null }],
			metadata: {
				itemId: item.$id,
				userId: item.userId,
				roleId: item.roleId,
				viaGroupId: item.viaGroupId,
			},
		});
	}
	await CacheManager.invalidateRBAC();
	return toApply.length;
}

export async function closeAccessReview(input: {
	orgId: string;
	reviewId: string;
	actor: AuditActor;
}): Promise<void> {
	const review = await getReviewForOrg(input.reviewId, input.orgId);
	if (review.status !== "open") {
		throw new GovernanceError(409, "This review is already closed.");
	}
	const summary = summarizeReview(
		await listReviewItems(review.$id, input.orgId),
	);
	const blocker = closeBlocker(summary);
	if (blocker) throw new GovernanceError(409, blocker);
	const { tablesDB } = await createAdminClient();
	await tablesDB.updateRow({
		databaseId: databaseId(),
		tableId: reviewsTable(),
		rowId: review.$id,
		data: {
			status: "closed",
			closedAt: new Date().toISOString(),
			closedBy: input.actor.id,
		},
	});
	await auditReview(input.actor, review, {
		event_id: "access_review_closed",
		event_title: "Access review closed",
		action: "update",
		summary: `${input.actor.name} closed access review "${review.name}" (${summary.keep} kept, ${summary.revoke} revoked)`,
		changes: [{ field: "status", before: "open", after: "closed" }],
		metadata: summary,
	});
}

export async function auditReviewExport(
	actor: AuditActor,
	review: AccessReview,
	format: "csv" | "pdf" | "xlsx",
	itemCount: number,
) {
	const label =
		format === "xlsx" ? "Excel" : format === "pdf" ? "PDF" : "CSV";
	await auditReview(actor, review, {
		event_id: "access_review_exported",
		event_title: "Access review evidence exported",
		action: "export",
		summary: `${actor.name} exported access review "${review.name}" as ${label} (${itemCount} items)`,
		metadata: { format, itemCount },
	});
}
