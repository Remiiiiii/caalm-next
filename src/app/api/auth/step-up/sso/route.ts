import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { findConnectionByDomain } from "@/lib/sso/connections";
import { resolveSsoRequirement } from "@/lib/sso/enforcement";
import { emailDomain } from "@/lib/sso/return-path";
import { createSsoReadyClient } from "@/lib/sso/ssoready-client";
import { SSO_STEP_UP_STATE } from "@/lib/sso/step-up";

const START_FAILED = "We couldn't open your company sign-in. Please try again.";

/**
 * Signed-in SSO users: return the identity provider URL for confirming a
 * sensitive action. The callback grants step-up only if the same person
 * signs in.
 */
export async function POST(_request: NextRequest) {
	try {
		const user = (await getCurrentUser()) as { email?: string } | null;
		if (!user?.email) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const sso = await resolveSsoRequirement(user.email);
		const domain = emailDomain(user.email);
		const connection =
			sso.required && domain ? await findConnectionByDomain(domain) : null;
		if (!connection) {
			return NextResponse.json(
				{ error: "Single sign-on isn't required for your account." },
				{ status: 400 },
			);
		}
		const redirectUrl = await createSsoReadyClient().getSamlRedirectUrl(
			{
				organizationId: connection.ssoreadyOrganizationId,
				organizationExternalId: connection.ssoreadyExternalId,
			},
			SSO_STEP_UP_STATE,
		);
		return NextResponse.json({ success: true, redirectUrl });
	} catch (error) {
		console.error("[SERVER] auth/step-up/sso POST:", error);
		return NextResponse.json({ error: START_FAILED }, { status: 500 });
	}
}
