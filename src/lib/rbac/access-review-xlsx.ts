import type { StyledXlsxInput } from "@/lib/export/styled-xlsx";
import type { ReviewItem } from "@/lib/rbac/access-review-logic";

/** Excel export for access-review evidence (same columns as CSV). */
export function buildAccessReviewXlsx(input: {
	review: {
		name: string;
		status: string;
		permissionKeys: readonly string[];
	};
	items: ReadonlyArray<ReviewItem>;
	groupNames?: Record<string, string>;
	reviewerNames?: Record<string, string>;
}): StyledXlsxInput {
	const rows = input.items.map((item) => [
		item.userName || "",
		item.roleName || item.roleId,
		item.decision === "keep"
			? "Keep"
			: item.decision === "revoke"
				? "Revoke"
				: "Pending",
		item.viaGroupId
			? `Group: ${input.groupNames?.[item.viaGroupId] ?? item.viaGroupId}`
			: "Direct assignment",
		item.note || "",
		item.decidedAt || "",
		item.appliedAt || "",
		item.reviewerId
			? (input.reviewerNames?.[item.reviewerId] ?? item.reviewerId)
			: "",
	]);

	return {
		sheetName: "Access review",
		title: input.review.name,
		subtitle: `Status: ${input.review.status} · ${input.review.permissionKeys.length} permissions reviewed · Generated ${new Date().toISOString().slice(0, 10)}`,
		columns: [
			{ header: "Person", width: 28 },
			{ header: "Role", width: 24 },
			{ header: "Decision", type: "status", width: 14 },
			{ header: "Granted through", width: 22 },
			{ header: "Note", width: 32 },
			{ header: "Decided at", width: 20 },
			{ header: "Revoked at", width: 20 },
			{ header: "Reviewer", width: 22 },
		],
		isPositiveStatus: (v) => v === "Keep",
		rows,
	};
}