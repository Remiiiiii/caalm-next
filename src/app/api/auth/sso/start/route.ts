import { type NextRequest, NextResponse } from "next/server";
import { getOrganization } from "@/lib/rbac/organizations";
import { findConnectionByDomain } from "@/lib/sso/connections";
import { canUseEnterpriseSso } from "@/lib/sso/entitlement";
import { emailDomain, safeReturnPath } from "@/lib/sso/return-path";
import {
	createSsoReadyClient,
	SsoReadyConfigError,
} from "@/lib/sso/ssoready-client";

const NOT_AVAILABLE =
	"Single sign-on isn't set up for that email address. Sign in with your email instead.";

/**
 * Public: find the SSO connection for a work email and return the identity
 * provider URL. Body: { email, returnTo? }
 */
export async function POST(request: NextRequest) {
	try {
		const body = (await request.json().catch(() => ({}))) as {
			email?: unknown;
			returnTo?: unknown;
		};
		const domain = emailDomain(body.email);
		if (!domain) {
			return NextResponse.json(
				{ success: false, error: "Enter your work email address." },
				{ status: 400 },
			);
		}
		const connection = await findConnectionByDomain(domain);
		if (!connection) {
			return NextResponse.json(
				{ success: false, error: NOT_AVAILABLE },
				{ status: 404 },
			);
		}
		const org = await getOrganization(connection.orgId);
		if (!org || !canUseEnterpriseSso(org.subscriptionTier)) {
			return NextResponse.json(
				{ success: false, error: NOT_AVAILABLE },
				{ status: 404 },
			);
		}
		const client = createSsoReadyClient();
		const redirectUrl = await client.getSamlRedirectUrl(
			{
				organizationId: connection.ssoreadyOrganizationId,
				organizationExternalId: connection.ssoreadyExternalId,
			},
			safeReturnPath(body.returnTo),
		);
		return NextResponse.json({ success: true, redirectUrl });
	} catch (error) {
		if (error instanceof SsoReadyConfigError) {
			return NextResponse.json(
				{ success: false, error: NOT_AVAILABLE },
				{ status: 503 },
			);
		}
		console.error("[sso/start] Failed:", error);
		return NextResponse.json(
			{
				success: false,
				error: "We couldn't start single sign-on. Please try again.",
			},
			{ status: 500 },
		);
	}
}
