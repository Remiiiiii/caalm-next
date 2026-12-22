import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { runScimSync } from "@/lib/sso/scim-sync";

/** Run directory sync now (it also runs nightly). Enterprise only. */
export async function POST(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.SSO.MANAGE,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const result = await runScimSync({ orgId, actor });
		return NextResponse.json({ success: true, data: result });
	} catch (error) {
		return governanceErrorResponse(error, "Directory sync failed");
	}
}
