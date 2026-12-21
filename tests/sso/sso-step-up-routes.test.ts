import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	getCurrentUser: vi.fn(),
	sendEmailOTP: vi.fn(),
	resolveSsoRequirement: vi.fn(),
	findConnectionByDomain: vi.fn(),
	findConnectionForSsoReadyOrg: vi.fn(),
	getOrganization: vi.fn(),
	validateUserOrgAccess: vi.fn(),
	listRows: vi.fn(),
	createSession: vi.fn(),
	getSamlRedirectUrl: vi.fn(),
	redeemSamlAccessCode: vi.fn(),
	logAuditEvent: vi.fn(),
}));

vi.mock("@/lib/actions/user.actions", () => ({
	getCurrentUser: m.getCurrentUser,
	sendEmailOTP: m.sendEmailOTP,
}));
vi.mock("@/lib/sso/enforcement", () => ({
	resolveSsoRequirement: m.resolveSsoRequirement,
}));
vi.mock("@/lib/sso/connections", () => ({
	findConnectionByDomain: m.findConnectionByDomain,
	findConnectionForSsoReadyOrg: m.findConnectionForSsoReadyOrg,
}));
vi.mock("@/lib/rbac/organizations", () => ({
	getOrganization: m.getOrganization,
}));
vi.mock("@/lib/rbac/permissions", () => ({
	validateUserOrgAccess: m.validateUserOrgAccess,
}));
vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({ tablesDB: { listRows: m.listRows } }),
}));
vi.mock("@/lib/sso/appwrite-users", () => ({
	getAdminUsersApi: () => ({ createSession: m.createSession }),
}));
vi.mock("@/lib/sso/ssoready-client", () => ({
	createSsoReadyClient: () => ({
		getSamlRedirectUrl: m.getSamlRedirectUrl,
		redeemSamlAccessCode: m.redeemSamlAccessCode,
	}),
	SsoReadyConfigError: class extends Error {},
}));
vi.mock("@/lib/services/audit-logger", () => ({
	logAuditEvent: m.logAuditEvent,
}));

import { GET as callback } from "@/app/api/auth/sso/callback/route";
import { POST as requestCode } from "@/app/api/auth/step-up/request/route";
import { POST as startSsoStepUp } from "@/app/api/auth/step-up/sso/route";
import { GET as status } from "@/app/api/auth/step-up/status/route";
import { STEP_UP_COOKIE } from "@/lib/auth/step-up";
import { SSO_STEP_UP_STATE } from "@/lib/sso/step-up";

const ME = { $id: "u1", email: "jo@acme.com", accountId: "acc_jo" };
const CONNECTION = {
	orgId: "org_acme",
	ssoreadyOrganizationId: "org_123",
	ssoreadyExternalId: null,
	enabled: true,
	domains: ["acme.com"],
};
const req = (url: string, init?: { method?: string }) =>
	new NextRequest(new URL(url, "https://app.test"), init);

beforeEach(() => {
	vi.stubEnv("STEP_UP_SECRET", "test-secret");
	for (const fn of Object.values(m)) fn.mockReset();
	m.getCurrentUser.mockResolvedValue(ME);
	m.resolveSsoRequirement.mockResolvedValue({
		required: true,
		orgId: "org_acme",
	});
	m.findConnectionByDomain.mockResolvedValue(CONNECTION);
	m.findConnectionForSsoReadyOrg.mockResolvedValue(CONNECTION);
	m.getOrganization.mockResolvedValue({ subscriptionTier: "enterprise" });
	m.validateUserOrgAccess.mockResolvedValue(true);
	m.listRows.mockResolvedValue({ rows: [{ ...ME, status: "active" }] });
	m.getSamlRedirectUrl.mockResolvedValue("https://idp.test/saml");
	m.redeemSamlAccessCode.mockResolvedValue({
		email: "jo@acme.com",
		organizationId: "org_123",
		state: SSO_STEP_UP_STATE,
	});
});

describe("step-up for SSO accounts", () => {
	it("reports the sso method in status", async () => {
		const res = await status(req("/api/auth/step-up/status"));
		expect((await res.json()).method).toBe("sso");
	});

	it("reports the email method for non-SSO accounts", async () => {
		m.resolveSsoRequirement.mockResolvedValue({ required: false });
		const res = await status(req("/api/auth/step-up/status"));
		expect((await res.json()).method).toBe("email");
	});

	it("never emails a step-up code to an SSO account", async () => {
		const res = await requestCode(
			req("/api/auth/step-up/request", { method: "POST" }),
		);
		expect(res.status).toBe(403);
		expect(m.sendEmailOTP).not.toHaveBeenCalled();
	});

	it("still emails a code to non-SSO accounts", async () => {
		m.resolveSsoRequirement.mockResolvedValue({ required: false });
		const res = await requestCode(
			req("/api/auth/step-up/request", { method: "POST" }),
		);
		expect(res.status).toBe(200);
		expect(m.sendEmailOTP).toHaveBeenCalledWith({ email: "jo@acme.com" });
	});

	it("starts SSO with the step-up marker", async () => {
		const res = await startSsoStepUp(
			req("/api/auth/step-up/sso", { method: "POST" }),
		);
		expect(await res.json()).toMatchObject({
			redirectUrl: "https://idp.test/saml",
		});
		expect(m.getSamlRedirectUrl).toHaveBeenCalledWith(
			expect.objectContaining({ organizationId: "org_123" }),
			SSO_STEP_UP_STATE,
		);
	});

	it("refuses to start SSO step-up for non-SSO accounts", async () => {
		m.resolveSsoRequirement.mockResolvedValue({ required: false });
		const res = await startSsoStepUp(
			req("/api/auth/step-up/sso", { method: "POST" }),
		);
		expect(res.status).toBe(400);
	});

	it("grants step-up on the SSO return when the same person signs in", async () => {
		const res = await callback(
			req("/api/auth/sso/callback?saml_access_code=abc"),
		);
		expect(res.headers.get("location")).toContain(
			"/sign-in/sso/confirmed?status=ok",
		);
		expect(res.cookies.get(STEP_UP_COOKIE)?.value).toBeTruthy();
		// No new session is started for step-up
		expect(m.createSession).not.toHaveBeenCalled();
		expect(res.cookies.get("appwrite-session")).toBeUndefined();
	});

	it("refuses step-up when someone else signs in at the identity provider", async () => {
		m.getCurrentUser.mockResolvedValue({ ...ME, $id: "someone_else" });
		const res = await callback(
			req("/api/auth/sso/callback?saml_access_code=abc"),
		);
		expect(res.headers.get("location")).toContain("status=mismatch");
		expect(res.cookies.get(STEP_UP_COOKIE)).toBeUndefined();
		expect(m.createSession).not.toHaveBeenCalled();
	});

	it("still signs in normally when the state isn't the step-up marker", async () => {
		m.redeemSamlAccessCode.mockResolvedValue({
			email: "jo@acme.com",
			organizationId: "org_123",
			state: "/dashboard",
		});
		m.createSession.mockResolvedValue({ secret: "s" });
		const res = await callback(
			req("/api/auth/sso/callback?saml_access_code=abc"),
		);
		expect(res.headers.get("location")).toContain("/dashboard");
		expect(m.createSession).toHaveBeenCalled();
	});
});
