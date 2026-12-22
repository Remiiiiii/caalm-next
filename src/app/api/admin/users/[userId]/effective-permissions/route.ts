import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { getUserRoles, validateUserOrgAccess } from "@/lib/rbac/permissions";
import { explainEffectivePermissions } from "@/lib/rbac/role-admin-helpers";
import { getPermissionKeysByRole, getRole } from "@/lib/rbac/roles";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

/**
 * Effective permissions for a member of the caller's org, with the role or
 * implied permission that grants each one. Read-only.
 */
export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ userId: string }> },
) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;

		const orgId = context.orgId;
		if (!orgId) {
			return NextResponse.json(
				{ success: false, error: "Organization context required" },
				{ status: 400 },
			);
		}

		const { userId } = await params;
		if (!(await validateUserOrgAccess(userId, orgId))) {
			return NextResponse.json(
				{ success: false, error: "User not found in this organization" },
				{ status: 404 },
			);
		}

		const assignments = await getUserRoles(userId, orgId);
		const roleIds = [...new Set(assignments.map((a) => a.roleId))];
		const [keysByRole, roles, profiles] = await Promise.all([
			getPermissionKeysByRole(roleIds),
			Promise.all(roleIds.map((id) => getRole(id))),
			getUserProfiles([userId]),
		]);

		const roleSummaries = roleIds.map((roleId, i) => ({
			roleId,
			roleName: roles[i]?.name || "Unknown role",
			permissionKeys: keysByRole[roleId] ?? [],
		}));

		return NextResponse.json({
			success: true,
			data: {
				user: {
					userId,
					name: profiles[userId]?.name || "Unknown user",
					...(profiles[userId]?.avatarUrl
						? { avatarUrl: profiles[userId].avatarUrl }
						: {}),
				},
				roles: roleSummaries.map(({ roleId, roleName }) => ({
					roleId,
					roleName,
				})),
				permissions: explainEffectivePermissions(roleSummaries),
			},
		});
	} catch (error) {
		console.error("Error loading effective permissions:", error);
		return NextResponse.json(
			{
				success: false,
				error: toUserFacingErrorMessage(
					error,
					"Could not load this person's permissions",
				),
			},
			{ status: 500 },
		);
	}
}
