import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	GovernanceError,
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { getOrganization } from "@/lib/rbac/organizations";
import { getSsoConnection, saveSsoConnection } from "@/lib/sso/connections";
import { breakGlassEmailsForDomains } from "@/lib/sso/enforcement";
import {
	canUseEnterpriseSso,
	SSO_UPGRADE_MESSAGE,
} from "@/lib/sso/entitlement";
import { getSsoReadyConfig } from "@/lib/sso/ssoready-client";

async function isEntitled(orgId: string): Promise<boolean> {
	const org = await getOrganization(orgId);
	return Boolean(org && canUseEnterpriseSso(org.subscriptionTier));
}

/** SSO and SCIM settings for the caller's org, plus whether the plan allows them. */
export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.SSO.MANAGE,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const entitled = await isEntitled(orgId);
		const connection = entitled ? await getSsoConnection(orgId) : null;
		return NextResponse.json({
			success: true,
			data: {
				entitled,
				serverConfigured: Boolean(getSsoReadyConfig()),
				connection,
				breakGlassEmails: connection
					? breakGlassEmailsForDomains(connection.domains)
					: [],
			},
		});
	} catch (error) {
		return governanceErrorResponse(error, "Failed to load SSO settings");
	}
}

export async function PUT(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.SSO.MANAGE,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		if (!(await isEntitled(orgId))) {
			throw new GovernanceError(403, SSO_UPGRADE_MESSAGE);
		}
		const actor = await requireAuditActor();
		const body = (await request.json().catch(() => ({}))) as Record<
			string,
			unknown
		>;
		const connection = await saveSsoConnection({
			orgId,
			body,
			actor,
			callerPermissions: context.permissions,
		});
		return NextResponse.json({ success: true, data: connection });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to save SSO settings");
	}
}
