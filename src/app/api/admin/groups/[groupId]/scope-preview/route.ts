import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import {
	GovernanceError,
	governanceErrorResponse,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { getGroupForOrg } from "@/lib/rbac/groups";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { previewScopeRule } from "@/lib/rbac/scope-rules";

type Params = { params: Promise<{ groupId: string }> };

/**
 * Indicative count of contracts this group would see under a candidate rule.
 * Does not save. Gated on roles.view so a reader can still see the estimate.
 */
export async function POST(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const { groupId } = await params;
		const group = await getGroupForOrg(groupId, orgId);
		if (!group) throw new GovernanceError(404, "Group not found");
		const body = (await request.json().catch(() => ({}))) as Record<
			string,
			unknown
		>;
		const data = await previewScopeRule({
			orgId,
			subjectType: "group",
			subjectId: groupId,
			body,
		});
		return NextResponse.json({ success: true, data });
	} catch (error) {
		return governanceErrorResponse(
			error,
			"Could not estimate how many contracts this rule would show",
		);
	}
}
