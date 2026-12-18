import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS, type PermissionKey } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import {
	escalationErrorMessage,
	findUngrantablePermissions,
} from "@/lib/rbac/role-guards";
import {
	assignPermissionsToRole,
	createRole,
	deleteRole,
	getPermissionCountsForRoles,
	getPermissionKeysByRole,
	getRoleMemberIdsForOrg,
	listRoles,
} from "@/lib/rbac/roles";
import { logAuditEvent } from "@/lib/services/audit-logger";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});
		if (denied) return denied;

		const orgId = context.orgId;
		const roles = await listRoles(orgId);
		const [memberIds, permissionCounts] = await Promise.all([
			orgId && String(orgId).trim()
				? getRoleMemberIdsForOrg(String(orgId))
				: Promise.resolve({} as Record<string, string[]>),
			getPermissionCountsForRoles(roles.map((role) => role.$id)),
		]);

		// `?include=details` adds each role's permission keys and members for the
		// Settings RBAC dashboard. Same permission check as the plain list.
		const includeDetails =
			new URL(request.url).searchParams.get("include") === "details";

		if (!includeDetails) {
			const data = roles.map((role) => ({
				...role,
				memberCount: memberIds[role.$id]?.length ?? 0,
				permissionCount: permissionCounts[role.$id] ?? 0,
			}));
			return NextResponse.json({ success: true, data });
		}

		const [permissionKeys, profiles] = await Promise.all([
			getPermissionKeysByRole(roles.map((role) => role.$id)),
			getUserProfiles(Object.values(memberIds).flat()),
		]);

		const data = roles.map((role) => {
			const ids = memberIds[role.$id] ?? [];
			return {
				...role,
				memberCount: ids.length,
				permissionKeys: permissionKeys[role.$id] ?? [],
				members: ids.map((userId) => ({
					userId,
					name: profiles[userId]?.name || "Unknown user",
					...(profiles[userId]?.avatarUrl
						? { avatarUrl: profiles[userId].avatarUrl }
						: {}),
				})),
			};
		});

		return NextResponse.json({
			success: true,
			data,
		});
	} catch (error) {
		console.error("Error fetching roles:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to fetch roles" },
			{ status: 500 },
		);
	}
}

export async function POST(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});
		if (denied) return denied;

		const stepUpCheck = await requireStepUpForSession(request);
		if (stepUpCheck) return stepUpCheck;

		const body = await request.json();
		// body.orgId is ignored: roles are always created in the caller's verified org
		const { name, description, permissionKeys } = body as {
			name?: string;
			description?: string;
			permissionKeys?: string[];
		};

		if (!name?.trim()) {
			return NextResponse.json(
				{ success: false, error: "Role name is required" },
				{ status: 400 },
			);
		}

		const { getCurrentUser } = await import("@/lib/actions/user.actions");
		const currentUser = await getCurrentUser();

		if (!currentUser) {
			return NextResponse.json(
				{ success: false, error: "Authentication required" },
				{ status: 401 },
			);
		}

		const orgId = context.orgId?.trim();
		if (!orgId) {
			return NextResponse.json(
				{ success: false, error: "Organization context required" },
				{ status: 400 },
			);
		}

		const keys = [
			...new Set((permissionKeys ?? []).map((k) => String(k).trim())),
		].filter(Boolean) as PermissionKey[];

		const missing = findUngrantablePermissions(context.permissions, keys);
		if (missing.length > 0) {
			return NextResponse.json(
				{ success: false, error: escalationErrorMessage(missing) },
				{ status: 403 },
			);
		}

		const { validatePermissionsForSod } = await import(
			"@/lib/rbac/separation-of-duties"
		);
		const sod = validatePermissionsForSod(keys, { isSystemRole: false });
		if (!sod.ok) {
			return NextResponse.json(
				{ success: false, error: sod.message },
				{ status: 400 },
			);
		}

		const role = await createRole({
			name: name.trim(),
			description: description || "",
			orgId,
			isSystemRole: false,
			createdBy: currentUser.$id,
		});

		const assigned = await assignPermissionsToRole(role.$id, keys);

		if (!assigned) {
			try {
				await deleteRole(role.$id);
			} catch (cleanupError) {
				console.error(
					"[POST /api/admin/roles] Failed to roll back role after permission error:",
					cleanupError,
				);
			}
			return NextResponse.json(
				{ success: false, error: "Failed to assign permissions to role" },
				{ status: 500 },
			);
		}

		const CacheManager = (await import("@/lib/services/cache-manager")).default;
		await CacheManager.invalidateRBAC();

		const actorName =
			(currentUser as { fullName?: string }).fullName ||
			currentUser.email ||
			"unknown";
		await logAuditEvent({
			event_id: "rbac_role_created",
			event_title: "Role created",
			action: "create",
			source: "caalm",
			user_id: currentUser.$id,
			user_name: actorName,
			user_email: currentUser.email || "",
			orgId,
			status: "success",
			module: "governance",
			target_type: "role",
			target_id: role.$id,
			target_label: role.name,
			summary: `${actorName} created role "${role.name}" with ${keys.length} permission(s)`,
			changes: [
				{ field: "name", before: null, after: role.name },
				{ field: "permissions", before: null, after: keys.join(", ") },
			],
			metadata: { roleId: role.$id, addedPermissions: keys },
		});

		return NextResponse.json({
			success: true,
			data: role,
			sodWarnings: sod.warnings ?? [],
		});
	} catch (error) {
		console.error("Error creating role:", error);
		return NextResponse.json(
			{ success: false, error: "Failed to create role" },
			{ status: 500 },
		);
	}
}
