import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { requireStepUp } from "@/lib/auth/step-up";
import { requirePermission } from "@/lib/rbac/middleware";
import {
	orgPutRequiresStepUp,
	orgPutRequiresStepUpForRequire2fa,
	updateOrgSchema,
} from "@/lib/rbac/organization-profile.schema";
import { getOrganization, updateOrganization } from "@/lib/rbac/organizations";
import { getUserDefaultOrganization } from "@/lib/rbac/permissions";
import { logAuditEvent } from "@/lib/services/audit-logger";
import { CACHE_KEYS } from "@/lib/services/cache-keys";
import CacheManager from "@/lib/services/cache-manager";
import { formatOrgStreetAddress } from "@/lib/templates/org-letterhead";

export async function GET(request: NextRequest) {
	try {
		const user = await getCurrentUser();
		if (!user) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}

		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.SETTINGS.VIEW,
		});
		if (permissionCheck) return permissionCheck;

		const { searchParams } = new URL(request.url);
		const orgIdParam = searchParams.get("orgId");
		const defaultOrg = await getUserDefaultOrganization(user.$id);
		const orgId = orgIdParam || defaultOrg?.orgId;
		if (!orgId) {
			return NextResponse.json(
				{ error: "Organization not found" },
				{ status: 404 },
			);
		}

		const cacheKey = CACHE_KEYS.organizations.profile(orgId);
		const org = await CacheManager.withCache(
			"organizations/profile",
			cacheKey,
			async () => getOrganization(orgId),
		);
		if (!org) {
			return NextResponse.json(
				{ error: "Organization not found" },
				{ status: 404 },
			);
		}

		return NextResponse.json({ success: true, data: { organization: org } });
	} catch (error) {
		console.error("Organization GET error:", error);
		return NextResponse.json(
			{
				error:
					error instanceof Error
						? error.message
						: "Failed to fetch organization",
			},
			{ status: 500 },
		);
	}
}

export async function PUT(request: NextRequest) {
	try {
		const user = await getCurrentUser();
		if (!user) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}

		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.SETTINGS.EDIT,
		});
		if (permissionCheck) return permissionCheck;

		const { searchParams } = new URL(request.url);
		const orgIdParam = searchParams.get("orgId");
		const defaultOrg = await getUserDefaultOrganization(user.$id);
		const orgId = orgIdParam || defaultOrg?.orgId;
		if (!orgId) {
			return NextResponse.json(
				{ error: "Organization not found" },
				{ status: 404 },
			);
		}

		const existing = await getOrganization(orgId);
		if (!existing) {
			return NextResponse.json(
				{ error: "Organization not found" },
				{ status: 404 },
			);
		}

		const body = await request.json();

		if (orgPutRequiresStepUp(body) || orgPutRequiresStepUpForRequire2fa(body)) {
			const stepUpCheck = requireStepUp(request, user.$id);
			if (stepUpCheck) return stepUpCheck;
		}

		const validated = updateOrgSchema.parse(body);

		const { settingsFromTier, normalizePricingTier } = await import(
			"@/lib/billing/entitlements"
		);
		const caps = settingsFromTier(
			normalizePricingTier(existing.subscriptionTier),
		);

		const settings = validated.settings
			? {
					...existing.settings,
					maxUsers: caps.maxUsers,
					maxDepartments: caps.maxDepartments,
					features:
						validated.settings.features ?? existing.settings.features ?? [],
					...(validated.settings.timezone !== undefined
						? { timezone: validated.settings.timezone }
						: {}),
					...(validated.settings.websiteUrl !== undefined
						? {
								websiteUrl:
									validated.settings.websiteUrl === null
										? ""
										: validated.settings.websiteUrl,
							}
						: {}),
					...(validated.settings.address !== undefined
						? {
								address:
									validated.settings.address === null
										? ""
										: validated.settings.address,
							}
						: {}),
					...(validated.settings.street !== undefined
						? {
								street:
									validated.settings.street === null
										? ""
										: validated.settings.street,
							}
						: {}),
					...(validated.settings.city !== undefined
						? {
								city:
									validated.settings.city === null
										? ""
										: validated.settings.city,
							}
						: {}),
					...(validated.settings.state !== undefined
						? {
								state:
									validated.settings.state === null
										? ""
										: validated.settings.state,
							}
						: {}),
					...(validated.settings.zipcode !== undefined
						? {
								zipcode:
									validated.settings.zipcode === null
										? ""
										: validated.settings.zipcode,
							}
						: {}),
					...(validated.settings.phone !== undefined
						? {
								phone:
									validated.settings.phone === null
										? ""
										: validated.settings.phone,
							}
						: {}),
					...(validated.settings.email !== undefined
						? {
								email:
									validated.settings.email === null
										? ""
										: validated.settings.email,
							}
						: {}),
					...(validated.settings.managerUserId_source !== undefined
						? {
								managerUserId_source: validated.settings.managerUserId_source,
							}
						: {}),
					...(validated.settings.departmentComplianceTarget !== undefined
						? {
								departmentComplianceTarget:
									validated.settings.departmentComplianceTarget,
							}
						: {}),
					...(validated.settings.require2fa !== undefined
						? { require2fa: validated.settings.require2fa }
						: {}),
				}
			: {
					...existing.settings,
					maxUsers: caps.maxUsers,
					maxDepartments: caps.maxDepartments,
				};

		if (validated.settings) {
			settings.address = formatOrgStreetAddress(settings);
		}

		const updated = await updateOrganization(orgId, {
			name: validated.name,
			domain: validated.domain === null ? undefined : validated.domain,
			settings,
		});

		await CacheManager.invalidateOrganization(orgId).catch(() => undefined);

		await logAuditEvent({
			event_id: `org_update_${orgId}`,
			event_title: `Organization updated: ${updated?.name || orgId}`,
			action: "update",
			source: "caalm",
			user_id: user.$id,
			user_name:
				(user as { fullName?: string }).fullName || user.email || "unknown",
			user_email: user.email || "",
			status: "success",
			orgId,
			module: "system",
			target_type: "organization",
			target_id: orgId,
			target_label: updated?.name,
			summary: `${(user as { fullName?: string }).fullName || user.email} updated organization settings`,
		}).catch(() => undefined);

		return NextResponse.json({
			success: true,
			data: { organization: updated },
		});
	} catch (error) {
		console.error("Organization PUT error:", error);
		return NextResponse.json(
			{
				error:
					error instanceof z.ZodError
						? error.issues.map((issue) => issue.message).join("; ")
						: error instanceof Error
							? error.message
							: "Failed to update organization",
			},
			{ status: error instanceof z.ZodError ? 400 : 500 },
		);
	}
}
