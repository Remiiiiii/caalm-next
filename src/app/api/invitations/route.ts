import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import {
	createInvitation,
	getCurrentUser,
	listPendingInvitations,
} from "@/lib/actions/user.actions";
import { getOrgIdFromRequest, requirePermission } from "@/lib/rbac/middleware";
import { validateUserOrgAccess } from "@/lib/rbac/permissions";

export async function GET(request: NextRequest) {
	const denied = await requirePermission(request, {
		permission: PERMISSIONS.USERS.VIEW,
	});
	if (denied) return denied;

	try {
		const orgId = getOrgIdFromRequest(request);
		if (!orgId) {
			return NextResponse.json(
				{ error: "Organization context required" },
				{ status: 400 },
			);
		}

		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}

		const hasOrgAccess = await validateUserOrgAccess(currentUser.$id, orgId);
		if (!hasOrgAccess) {
			return NextResponse.json(
				{ error: "Access denied to this organization" },
				{ status: 403 },
			);
		}

		const rows = await listPendingInvitations({ orgId });
		const data = rows.map((row) => {
			const rec = row as {
				$id?: string;
				name?: string;
				email?: string;
				role?: string;
				expiresAt?: string;
				status?: string;
			};
			return {
				$id: String(rec.$id || ""),
				name: String(rec.name || "").trim(),
				email: String(rec.email || "").trim(),
				role: String(rec.role || "").trim(),
				expiresAt: rec.expiresAt ? String(rec.expiresAt) : undefined,
				status: rec.status ? String(rec.status) : undefined,
			};
		});

		return NextResponse.json({ data });
	} catch (error) {
		console.error("[SERVER] GET /api/invitations:", error);
		return NextResponse.json(
			{ error: "Failed to load pending invitations" },
			{ status: 500 },
		);
	}
}

export async function POST(request: NextRequest) {
	try {
		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.USERS.INVITE,
		});
		if (permissionCheck) {
			return permissionCheck;
		}

		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}

		const body = await request.json();
		const { email, name, role, department, division, orgId, jobTitle } = body;

		if (!email || !name || !role || !department || !orgId) {
			return NextResponse.json(
				{
					error:
						"Missing required fields: email, name, role, department, orgId",
				},
				{ status: 400 },
			);
		}

		const hasOrgAccess = await validateUserOrgAccess(currentUser.$id, orgId);
		if (!hasOrgAccess) {
			return NextResponse.json(
				{ error: "Access denied to this organization" },
				{ status: 403 },
			);
		}

		const { getOrganization } = await import("@/lib/rbac/organizations");
		const {
			assertBillingWriteAccess,
			assertWithinLimit,
			getEffectiveLimits,
			BillingLimitError,
		} = await import("@/lib/billing/entitlements");
		const { countOrgMembers } = await import("@/lib/billing/usage");

		const org = await getOrganization(orgId);
		if (!org) {
			return NextResponse.json(
				{ error: "Organization not found" },
				{ status: 404 },
			);
		}

		try {
			assertBillingWriteAccess(org);
			const used = await countOrgMembers(orgId);
			assertWithinLimit({
				resource: "users",
				used,
				limits: getEffectiveLimits(org),
			});
		} catch (limitError) {
			if (limitError instanceof BillingLimitError) {
				return NextResponse.json(
					{ error: limitError.message, code: limitError.code },
					{ status: limitError.status },
				);
			}
			throw limitError;
		}

		const invitation = await createInvitation({
			email,
			name,
			role,
			department,
			division,
			orgId,
			invitedBy: currentUser.$id,
			jobTitle:
				typeof jobTitle === "string" ? jobTitle.trim().slice(0, 128) : undefined,
		});

		return NextResponse.json({ data: invitation });
	} catch (error) {
		console.error("Failed to create invitation:", error);
		const { isPlanLimitError } = await import("@/lib/billing/planLimits");
		if (isPlanLimitError(error)) {
			return NextResponse.json(
				{
					error: error.message,
					code: "PLAN_LIMIT_EXCEEDED",
					kind: error.kind,
					limit: error.limit,
					used: error.used,
					tier: error.tier,
				},
				{ status: 402 },
			);
		}

		return NextResponse.json(
			{
				error: "Failed to create invitation",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
