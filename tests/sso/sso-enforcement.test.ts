import { beforeEach, describe, expect, it, vi } from "vitest";

const { findConnectionByDomain, lookupOrganization, getSsoReadyConfig } =
	vi.hoisted(() => ({
		findConnectionByDomain: vi.fn(),
		lookupOrganization: vi.fn(),
		getSsoReadyConfig: vi.fn(),
	}));

vi.mock("@/lib/sso/connections", () => ({ findConnectionByDomain }));
vi.mock("@/lib/rbac/organizations", () => ({ lookupOrganization }));
vi.mock("@/lib/sso/ssoready-client", () => ({ getSsoReadyConfig }));

import {
	breakGlassEmailsForDomains,
	getBreakGlassEmails,
	isBreakGlassEmail,
	resolveSsoRequirement,
} from "@/lib/sso/enforcement";

const CONNECTION = {
	orgId: "org_acme",
	ssoreadyOrganizationId: "org_123",
	ssoreadyExternalId: null,
	enabled: true,
	scimEnabled: false,
	domains: ["acme.com"],
	groupRoleMap: [],
};

describe("break-glass emails", () => {
	it("parses a comma separated list, case-insensitively", () => {
		const env = {
			SSO_BREAK_GLASS_EMAILS: " Admin@Acme.com, ops@acme.com;bad ",
		} as unknown as NodeJS.ProcessEnv;
		expect(getBreakGlassEmails(env)).toEqual([
			"admin@acme.com",
			"ops@acme.com",
		]);
		expect(isBreakGlassEmail("ADMIN@acme.com", env)).toBe(true);
		expect(isBreakGlassEmail("someone@acme.com", env)).toBe(false);
		expect(isBreakGlassEmail("", env)).toBe(false);
	});

	it("only lists emails inside the org's domains", () => {
		const env = {
			SSO_BREAK_GLASS_EMAILS: "admin@acme.com,root@other.com",
		} as unknown as NodeJS.ProcessEnv;
		expect(breakGlassEmailsForDomains(["acme.com"], env)).toEqual([
			"admin@acme.com",
		]);
	});
});

describe("resolveSsoRequirement", () => {
	beforeEach(() => {
		vi.unstubAllEnvs();
		findConnectionByDomain.mockReset().mockResolvedValue(CONNECTION);
		lookupOrganization.mockReset().mockResolvedValue({
			reason: "ok",
			org: { subscriptionTier: "enterprise" },
		});
		getSsoReadyConfig
			.mockReset()
			.mockReturnValue({ apiKey: "k", baseUrl: "https://x" });
	});

	it("requires SSO for an enabled Enterprise connection", async () => {
		await expect(resolveSsoRequirement("jo@acme.com")).resolves.toEqual({
			required: true,
			orgId: "org_acme",
		});
		expect(findConnectionByDomain).toHaveBeenCalledWith("acme.com");
	});

	it("lets break-glass emails through and says so", async () => {
		vi.stubEnv("SSO_BREAK_GLASS_EMAILS", "jo@acme.com");
		await expect(resolveSsoRequirement("Jo@Acme.com")).resolves.toEqual({
			required: false,
			breakGlass: true,
			orgId: "org_acme",
		});
	});

	it("does not require SSO when no connection owns the domain", async () => {
		findConnectionByDomain.mockResolvedValue(null);
		await expect(resolveSsoRequirement("jo@gmail.com")).resolves.toEqual({
			required: false,
		});
	});

	it("does not require SSO without an SSOReady org on the connection", async () => {
		findConnectionByDomain.mockResolvedValue({
			...CONNECTION,
			ssoreadyOrganizationId: null,
		});
		await expect(resolveSsoRequirement("jo@acme.com")).resolves.toEqual({
			required: false,
		});
	});

	it("does not require SSO when the org is not on Enterprise", async () => {
		lookupOrganization.mockResolvedValue({
			reason: "ok",
			org: { subscriptionTier: "growth" },
		});
		await expect(resolveSsoRequirement("jo@acme.com")).resolves.toEqual({
			required: false,
		});
	});

	it("does not require SSO when SSOReady isn't configured here", async () => {
		getSsoReadyConfig.mockReturnValue(null);
		await expect(resolveSsoRequirement("jo@acme.com")).resolves.toEqual({
			required: false,
		});
		expect(findConnectionByDomain).not.toHaveBeenCalled();
	});

	it("fails closed when the org can't be looked up", async () => {
		lookupOrganization.mockResolvedValue({ reason: "unavailable", org: null });
		await expect(resolveSsoRequirement("jo@acme.com")).rejects.toThrow();
	});

	it("fails closed when the connection lookup errors", async () => {
		findConnectionByDomain.mockRejectedValue(new Error("db down"));
		await expect(resolveSsoRequirement("jo@acme.com")).rejects.toThrow();
	});

	it("ignores malformed emails", async () => {
		await expect(resolveSsoRequirement("not-an-email")).resolves.toEqual({
			required: false,
		});
	});
});
