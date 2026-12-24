import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import {
	governanceErrorResponse,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { loadScopePickerOptions } from "@/lib/rbac/scope-rules";

/**
 * Department and jurisdiction lists for the scope-rule tag pickers.
 * Org-scoped. Unknown typed values cannot be added as chips.
 */
export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const data = await loadScopePickerOptions(orgId);
		return NextResponse.json({ success: true, data });
	} catch (error) {
		return governanceErrorResponse(
			error,
			"Could not load department and jurisdiction lists",
		);
	}
}
