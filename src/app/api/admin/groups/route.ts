import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { isAssignmentActive } from "@/lib/rbac/access-expiry";
import {
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { createGroup } from "@/lib/rbac/group-admin";
import {
	listGroupsForOrg,
	listOrgGroupMemberships,
	listOrgGroupRoles,
} from "@/lib/rbac/groups";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

/** Groups in the caller's org with member counts and granted role ids. */
export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);

		const [groups, memberships, groupRoles] = await Promise.all([
			listGroupsForOrg(orgId),
			listOrgGroupMemberships(orgId),
			listOrgGroupRoles(orgId),
		]);
		const data = groups
			.map((g) => ({
				$id: g.$id,
				name: g.name,
				description: g.description ?? "",
				source: g.source ?? "manual",
				memberCount: new Set(
					memberships
						.filter(
							(m) => m.groupId === g.$id && isAssignmentActive(m.expiresAt),
						)
						.map((m) => m.userId),
				).size,
				roleIds: [
					...new Set(
						groupRoles.filter((r) => r.groupId === g.$id).map((r) => r.roleId),
					),
				],
			}))
			.sort((a, b) => a.name.localeCompare(b.name));

		return NextResponse.json({ success: true, data });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to load groups");
	}
}

export async function POST(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.MANAGE,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;

		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const body = (await request.json().catch(() => ({}))) as {
			name?: unknown;
			description?: unknown;
		};
		const group = await createGroup({
			orgId,
			name: body.name,
			description: body.description,
			actor,
		});
		return NextResponse.json({ success: true, data: group }, { status: 201 });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to create group");
	}
}
