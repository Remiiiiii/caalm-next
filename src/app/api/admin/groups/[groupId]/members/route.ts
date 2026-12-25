import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	GovernanceError,
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { addGroupMembers, removeGroupMember } from "@/lib/rbac/group-admin";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

type Params = { params: Promise<{ groupId: string }> };

/** Add people to a group, optionally until an end date. */
export async function POST(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const { groupId } = await params;
		const body = (await request.json().catch(() => ({}))) as {
			userIds?: unknown;
			expiresAt?: unknown;
		};
		await addGroupMembers({
			orgId,
			groupId,
			userIds: body.userIds,
			expiresAt: body.expiresAt,
			actor,
			callerPermissions: context.permissions,
		});
		return NextResponse.json({ success: true });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to add group members");
	}
}

function parseRemoveUserIds(body: {
	userId?: unknown;
	userIds?: unknown;
}): string[] {
	if (Array.isArray(body.userIds)) {
		return [
			...new Set(
				body.userIds
					.filter(
						(id): id is string =>
							typeof id === "string" && id.trim().length > 0,
					)
					.map((id) => id.trim()),
			),
		];
	}
	if (typeof body.userId === "string" && body.userId.trim()) {
		return [body.userId.trim()];
	}
	return [];
}

/** Remove one person, or several, from a group. Body: { userId } or { userIds } */
export async function DELETE(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const { groupId } = await params;
		const body = (await request.json().catch(() => ({}))) as {
			userId?: unknown;
			userIds?: unknown;
		};
		const userIds = parseRemoveUserIds(body);
		if (userIds.length === 0) {
			throw new GovernanceError(400, "Pick at least one person to remove.");
		}
		for (const userId of userIds) {
			await removeGroupMember({ orgId, groupId, userId, actor });
		}
		return NextResponse.json({ success: true });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to remove group member");
	}
}
