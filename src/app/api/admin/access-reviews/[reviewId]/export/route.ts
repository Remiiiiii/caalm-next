import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import {
	buildAccessReviewCsv,
	summarizeReview,
} from "@/lib/rbac/access-review-logic";
import { buildAccessReviewPdf } from "@/lib/rbac/access-review-pdf";
import { buildAccessReviewXlsx } from "@/lib/rbac/access-review-xlsx";
import { xlsxResponse } from "@/lib/export/xlsx-response";
import {
	auditReviewExport,
	getReviewForOrg,
	listReviewItems,
} from "@/lib/rbac/access-reviews";
import {
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { listGroupsForOrg } from "@/lib/rbac/groups";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { getOrganization } from "@/lib/rbac/organizations";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

type Params = { params: Promise<{ reviewId: string }> };

/** Download evidence: ?format=csv (default) or ?format=pdf */
export async function GET(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ACCESS_REVIEWS.MANAGE,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const { reviewId } = await params;
		const formatParam = request.nextUrl.searchParams.get("format");
		const format =
			formatParam === "pdf"
				? "pdf"
				: formatParam === "xlsx"
					? "xlsx"
					: "csv";

		const review = await getReviewForOrg(reviewId, orgId);
		const items = await listReviewItems(review.$id, orgId);
		const [groups, reviewers] = await Promise.all([
			listGroupsForOrg(orgId),
			getUserProfiles(
				items.map((i) => i.reviewerId).filter((id): id is string => !!id),
			),
		]);
		const groupNames = Object.fromEntries(groups.map((g) => [g.$id, g.name]));
		const reviewerNames = Object.fromEntries(
			Object.entries(reviewers).map(([id, p]) => [id, p.name || id]),
		);
		const reviewInfo = {
			name: review.name,
			status: review.status,
			permissionKeys: review.permissionKeys ?? [],
			createdAt: review.$createdAt,
			closedAt: review.closedAt ?? null,
		};
		const safeName =
			review.name.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") ||
			"access-review";

		await auditReviewExport(actor, review, format, items.length);

		if (format === "xlsx") {
			return xlsxResponse(
				`${safeName}.xlsx`,
				buildAccessReviewXlsx({
					review: reviewInfo,
					items,
					groupNames,
					reviewerNames,
				}),
			);
		}

		if (format === "pdf") {
			const org = await getOrganization(orgId).catch(() => null);
			const bytes = await buildAccessReviewPdf({
				review: reviewInfo,
				orgName: (org as { name?: string } | null)?.name,
				summary: summarizeReview(items),
				items,
				groupNames,
				reviewerNames,
			});
			return new NextResponse(Buffer.from(bytes), {
				headers: {
					"Content-Type": "application/pdf",
					"Content-Disposition": `attachment; filename="${safeName}.pdf"`,
					"Cache-Control": "no-store",
				},
			});
		}

		const csv = buildAccessReviewCsv({
			review: reviewInfo,
			items,
			groupNames,
			reviewerNames,
		});
		return new NextResponse(csv, {
			headers: {
				"Content-Type": "text/csv; charset=utf-8",
				"Content-Disposition": `attachment; filename="${safeName}.csv"`,
				"Cache-Control": "no-store",
			},
		});
	} catch (error) {
		return governanceErrorResponse(error, "Failed to export access review");
	}
}
