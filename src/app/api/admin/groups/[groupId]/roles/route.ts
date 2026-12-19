import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	GovernanceError,
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { setGroupRoles } from "@/lib/rbac/group-admin";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";

type Params = { params: Promise<{ groupId: string }> };

/** Replace the roles a group grants. Body: { roleIds: string[] } */
export async function PUT(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.MANAGE,
		});
		if (denied) return denied;
		// Granting a role to a group assigns it to every member
		if (
			!permissionSatisfied(context.permissions, PERMISSIONS.USERS.ASSIGN_ROLES)
		) {
			throw new GovernanceError(
				403,
				"You need permission to assign roles before you can change a group's roles.",
			);
		}
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const { groupId } = await params;
		const body = (await request.json().catch(() => ({}))) as {
			roleIds?: unknown;
		};
		const roleIds = await setGroupRoles({
			orgId,
			groupId,
			roleIds: body.roleIds,
			actor,
			callerPermissions: context.permissions,
		});
		return NextResponse.json({ success: true, data: { roleIds } });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to update group roles");
	}
}
