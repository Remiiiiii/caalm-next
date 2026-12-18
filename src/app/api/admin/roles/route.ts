import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS, type PermissionKey } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import { getOrgIdFromRequest, requirePermission } from "@/lib/rbac/middleware";
import {
	assignPermissionsToRole,
	createRole,
	deleteRole,
	getPermissionKeysByRole,
	getRoleMemberIdsForOrg,
	listRoles,
} from "@/lib/rbac/roles";
import { getUserProfiles } from "@/lib/tickets/submitter-avatars";

export async function GET(request: NextRequest) {
	try {
		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});

		if (permissionCheck) {
			return permissionCheck;
		}

		const orgId = await getOrgIdFromRequest(request);
		const roles = await listRoles(orgId);
		const memberIds =
			orgId && String(orgId).trim()
				? await getRoleMemberIdsForOrg(String(orgId))
				: {};
		const permissionCounts = await getPermissionCountsForRoles(
			roles.map((role) => role.$id),
		);

		// `?include=details` adds each role's permission keys and members for the
		// Settings RBAC dashboard. Same permission check as the plain list.
		const includeDetails =
			new URL(request.url).searchParams.get("include") === "details";

		if (!includeDetails) {
			const data = roles.map((role) => ({
				...role,
				memberCount: memberIds[role.$id]?.length ?? 0,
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
		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.USERS.ASSIGN_ROLES,
		});

		if (permissionCheck) {
			return permissionCheck;
		}

		const stepUpCheck = await requireStepUpForSession(request);
		if (stepUpCheck) return stepUpCheck;

		const body = await request.json();
		const {
			name,
			description,
			orgId: orgIdBody,
			permissionKeys,
		} = body as {
			name?: string;
			description?: string;
			orgId?: string | null;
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

		const fromRequest = getOrgIdFromRequest(request);
		const fromBody =
			orgIdBody != null && String(orgIdBody).trim()
				? String(orgIdBody).trim()
				: undefined;
		const resolvedOrgId = fromRequest?.trim() || fromBody || null;

		const keys = (permissionKeys ?? []) as PermissionKey[];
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
			orgId: resolvedOrgId,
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
