import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { isAssignmentActive } from "@/lib/rbac/access-expiry";
import {
	GovernanceError,
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { deleteGroup, updateGroup } from "@/lib/rbac/group-admin";
import {
	getGroupForOrg,
	listGroupMemberRows,
	listGroupRoleRows,
} from "@/lib/rbac/groups";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { getRole } from "@/lib/rbac/roles";
import {
	getScopeRuleForSubject,
	loadMemberContractScopes,
} from "@/lib/rbac/scope-rules";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

type Params = { params: Promise<{ groupId: string }> };

/** One group with its members (and end dates), roles, and scope rule. */
export async function GET(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const { groupId } = await params;

		const group = await getGroupForOrg(groupId, orgId);
		if (!group) throw new GovernanceError(404, "Group not found");

		const [members, roleRows, scopeRule] = await Promise.all([
			listGroupMemberRows(groupId, orgId),
			listGroupRoleRows(groupId, orgId),
			getScopeRuleForSubject(orgId, "group", groupId),
		]);
		const memberIds = members.map((m) => m.userId);
		const [profiles, scopes] = await Promise.all([
			getUserProfiles(memberIds),
			loadMemberContractScopes(orgId, memberIds, groupId),
		]);
		const roles = (
			await Promise.all(
				[...new Set(roleRows.map((r) => r.roleId))].map((id) => getRole(id)),
			)
		)
			.filter((r): r is NonNullable<typeof r> => Boolean(r))
			.map((r) => ({ $id: r.$id, name: r.name, isSystemRole: r.isSystemRole }));

		return NextResponse.json({
			success: true,
			data: {
				group: {
					$id: group.$id,
					name: group.name,
					description: group.description ?? "",
					source: group.source ?? "manual",
				},
				members: members.map((m) => ({
					userId: m.userId,
					name: profiles[m.userId]?.name || "Unknown user",
					avatarUrl: profiles[m.userId]?.avatarUrl,
					jobTitle: profiles[m.userId]?.jobTitle || null,
					department: profiles[m.userId]?.department || null,
					expiresAt: m.expiresAt ?? null,
					active: isAssignmentActive(m.expiresAt),
					source: m.source ?? "manual",
					contractScope: scopes[m.userId] ?? null,
				})),
				roles,
				scopeRule,
			},
		});
	} catch (error) {
		return governanceErrorResponse(error, "Failed to load group");
	}
}

export async function PATCH(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.MANAGE,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const { groupId } = await params;
		const body = (await request.json().catch(() => ({}))) as {
			name?: unknown;
			description?: unknown;
		};
		const group = await updateGroup({
			orgId,
			groupId,
			name: body.name,
			description: body.description,
			actor,
		});
		return NextResponse.json({ success: true, data: group });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to update group");
	}
}

export async function DELETE(request: NextRequest, { params }: Params) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.MANAGE,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const { groupId } = await params;
		await deleteGroup({ orgId, groupId, actor });
		return NextResponse.json({ success: true });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to delete group");
	}
}
