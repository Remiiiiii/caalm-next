import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import {
	governanceErrorResponse,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { previewScopeRule } from "@/lib/rbac/scope-rules";

type Params = { params: Promise<{ roleId: string }> };

/**
 * Indicative count of contracts this role would see under a candidate rule.
 * Same job as the group preview; the shared editor needs both.
 */
export async function POST(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const { roleId } = await params;
		const body = (await request.json().catch(() => ({}))) as Record<
			string,
			unknown
		>;
		const data = await previewScopeRule({
			orgId,
			subjectType: "role",
			subjectId: roleId,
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
