import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { loadPermissionHolderCounts } from "@/lib/rbac/access-reviews";
import {
	governanceErrorResponse,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

/**
 * Indicative holder counts for the start-review picker.
 * Org-scoped. The review snapshot on Start stays the source of truth.
 */
export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ACCESS_REVIEWS.MANAGE,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const data = await loadPermissionHolderCounts(orgId);
		return NextResponse.json({ success: true, data });
	} catch (error) {
		return governanceErrorResponse(
			error,
			"Could not load how many people hold each permission",
		);
	}
}
