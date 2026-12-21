/**
 * SSO enforcement: once an org turns SSO on, people with that org's email
 * domains must sign in through their identity provider. The email-code
 * sign-in is refused for them, so IdP MFA, conditional access and
 * offboarding can't be sidestepped.
 *
 * Break-glass: emails listed in SSO_BREAK_GLASS_EMAILS (comma separated)
 * may still use the email code, for when the identity provider or SSOReady
 * is down. It lives in the server environment, not in org settings, so a
 * compromised org admin can't add themselves. Every break-glass sign-in is
 * audited.
 */

import { lookupOrganization } from "@/lib/rbac/organizations";
import { findConnectionByDomain } from "@/lib/sso/connections";
import { canUseEnterpriseSso } from "@/lib/sso/entitlement";
import { emailDomain } from "@/lib/sso/return-path";
import { getSsoReadyConfig } from "@/lib/sso/ssoready-client";

export const SSO_REQUIRED_MESSAGE =
	"Your company requires single sign-on for CAALM. Sign in with SSO instead.";

export type SsoRequirement =
	| { required: false; breakGlass?: false }
	| { required: false; breakGlass: true; orgId: string }
	| { required: true; orgId: string };

export function getBreakGlassEmails(
	env: NodeJS.ProcessEnv = process.env,
): string[] {
	const raw = env.SSO_BREAK_GLASS_EMAILS ?? "";
	return raw
		.split(/[,;\s]+/)
		.map((value) => value.trim().toLowerCase())
		.filter((value) => value.includes("@"));
}

export function isBreakGlassEmail(
	email: string,
	env: NodeJS.ProcessEnv = process.env,
): boolean {
	const normalized = email.trim().toLowerCase();
	return Boolean(normalized) && getBreakGlassEmails(env).includes(normalized);
}

/** Break-glass emails that fall inside the given SSO domains (for the admin page). */
export function breakGlassEmailsForDomains(
	domains: readonly string[],
	env: NodeJS.ProcessEnv = process.env,
): string[] {
	const set = new Set(domains.map((domain) => domain.toLowerCase()));
	return getBreakGlassEmails(env).filter((email) => {
		const domain = emailDomain(email);
		return Boolean(domain && set.has(domain));
	});
}

/**
 * Whether this email must use SSO. True exactly when SSO sign-in could
 * start for it: an enabled connection owns the domain, it points at an
 * SSOReady org, the org is on Enterprise, and SSOReady is configured.
 * Lookup errors throw, so a database hiccup never opens the email path.
 */
export async function resolveSsoRequirement(
	email: string,
): Promise<SsoRequirement> {
	const domain = emailDomain(email);
	if (!domain) return { required: false };
	if (!getSsoReadyConfig()) return { required: false };

	const connection = await findConnectionByDomain(domain);
	if (!connection?.enabled) return { required: false };
	if (!connection.ssoreadyOrganizationId && !connection.ssoreadyExternalId) {
		return { required: false };
	}

	const lookup = await lookupOrganization(connection.orgId);
	if (lookup.reason === "unavailable") {
		throw new Error("[SERVER] resolveSsoRequirement: org lookup unavailable");
	}
	if (!lookup.org || !canUseEnterpriseSso(lookup.org.subscriptionTier)) {
		return { required: false };
	}

	if (isBreakGlassEmail(email)) {
		return { required: false, breakGlass: true, orgId: connection.orgId };
	}
	return { required: true, orgId: connection.orgId };
}
