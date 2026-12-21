import { type NextRequest, NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { getOrganization } from "@/lib/rbac/organizations";
import { validateUserOrgAccess } from "@/lib/rbac/permissions";
import { logAuditEvent } from "@/lib/services/audit-logger";
import { getAdminUsersApi } from "@/lib/sso/appwrite-users";
import { findConnectionForSsoReadyOrg } from "@/lib/sso/connections";
import { canUseEnterpriseSso } from "@/lib/sso/entitlement";
import { emailDomain, safeReturnPath } from "@/lib/sso/return-path";
import { createSsoReadyClient } from "@/lib/sso/ssoready-client";

const COOKIE_OPTS = {
	path: "/",
	httpOnly: true,
	sameSite: "lax" as const,
	secure: process.env.NODE_ENV === "production",
};

function fail(request: NextRequest, reason: string) {
	return NextResponse.redirect(
		new URL(`/sign-in/sso?error=${encodeURIComponent(reason)}`, request.url),
	);
}

/** Record refused SSO sign-ins for orgs we could identify, so admins can see them. */
async function auditRefused(
	orgId: string,
	email: string,
	reason: string,
	userId = "unknown",
) {
	try {
		await logAuditEvent({
			event_id: "sso_login_refused",
			event_title: "Single sign-on refused",
			action: "login",
			source: "caalm",
			user_id: userId,
			user_email: email,
			user_name: email,
			orgId,
			status: "failed",
			module: "auth",
			target_type: "user",
			target_label: email,
			summary: `Single sign-on was refused for ${email}`,
			metadata: { reason },
		});
	} catch (error) {
		console.error("[sso/callback] Audit failed:", error);
	}
}

/**
 * Public: SSOReady sends people here after the identity provider signs them
 * in. Redeem the one-time code, match an active CAALM member of that org,
 * and start an Appwrite session. Accounts are never created here.
 */
export async function GET(request: NextRequest) {
	const code = request.nextUrl.searchParams.get("saml_access_code");
	if (!code) return fail(request, "missing_code");

	try {
		const login = await createSsoReadyClient().redeemSamlAccessCode(code);
		const email = login.email?.trim().toLowerCase();
		if (!email) return fail(request, "no_email");

		const connection = await findConnectionForSsoReadyOrg({
			organizationId: login.organizationId,
			organizationExternalId: login.organizationExternalId,
		});
		if (!connection?.enabled) return fail(request, "not_enabled");
		const org = await getOrganization(connection.orgId);
		if (!org || !canUseEnterpriseSso(org.subscriptionTier)) {
			return fail(request, "not_enabled");
		}
		const domain = emailDomain(email);
		if (!domain || !connection.domains.includes(domain)) {
			await auditRefused(connection.orgId, email, "wrong_domain");
			return fail(request, "wrong_domain");
		}

		const { tablesDB } = await createAdminClient();
		const found = await tablesDB.listRows({
			databaseId: appwriteConfig.databaseId || "default-db",
			tableId: appwriteConfig.usersCollectionId || "users",
			queries: [Query.equal("email", email), Query.limit(1)],
		});
		const user = found.rows[0] as unknown as
			| {
					$id: string;
					accountId?: string;
					status?: string;
					fullName?: string;
			  }
			| undefined;
		if (!user?.accountId) {
			await auditRefused(connection.orgId, email, "no_account");
			return fail(request, "no_account");
		}
		if (user.status === "inactive" || user.status === "suspended") {
			await auditRefused(connection.orgId, email, "inactive", user.$id);
			return fail(request, "inactive");
		}
		if (!(await validateUserOrgAccess(user.$id, connection.orgId))) {
			await auditRefused(connection.orgId, email, "no_account", user.$id);
			return fail(request, "no_account");
		}

		const session = await getAdminUsersApi().createSession({
			userId: user.accountId,
		});
		await logAuditEvent({
			event_id: "sso_login",
			event_title: "Signed in with single sign-on",
			action: "login",
			source: "caalm",
			user_id: user.$id,
			user_name: user.fullName || email,
			user_email: email,
			orgId: connection.orgId,
			status: "success",
			module: "auth",
			target_type: "user",
			target_id: user.$id,
			target_label: email,
			summary: `${user.fullName || email} signed in with single sign-on`,
			metadata: { samlFlowId: login.samlFlowId },
		});

		const response = NextResponse.redirect(
			new URL(safeReturnPath(login.state), request.url),
		);
		response.cookies.set("appwrite-session", session.secret, COOKIE_OPTS);
		// The identity provider enforces MFA for SSO sign-ins
		response.cookies.set("2fa_completed", "true", {
			...COOKIE_OPTS,
			maxAge: 60 * 60 * 24 * 30,
		});
		response.cookies.set("2fa_user_id", user.$id, {
			...COOKIE_OPTS,
			maxAge: 60 * 60 * 24 * 30,
		});
		return response;
	} catch (error) {
		console.error("[sso/callback] Failed:", error);
		return fail(request, "failed");
	}
}
