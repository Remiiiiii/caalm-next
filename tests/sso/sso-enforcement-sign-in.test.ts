import { beforeEach, describe, expect, it, vi } from "vitest";

const { resolveSsoRequirement, listRows, updateRow, createSession, logAudit } =
	vi.hoisted(() => ({
		resolveSsoRequirement: vi.fn(),
		listRows: vi.fn(),
		updateRow: vi.fn(),
		createSession: vi.fn(),
		logAudit: vi.fn(),
	}));

vi.mock("@/lib/sso/enforcement", () => ({
	resolveSsoRequirement,
	SSO_REQUIRED_MESSAGE:
		"Your company requires single sign-on for CAALM. Sign in with SSO instead.",
}));
vi.mock("@/lib/auth/attempt-lockout", () => ({
	clearAuthFailures: vi.fn(),
	getAuthLockoutStatus: vi.fn().mockResolvedValue({ locked: false }),
	recordAuthFailure: vi.fn().mockResolvedValue({ locked: false }),
	LOCKOUT_USER_MESSAGE: "Too many attempts",
}));
vi.mock("@/lib/auth/security-lockout-actions", () => ({
	runLockoutSideEffects: vi.fn(),
}));
vi.mock("@/lib/config/demo-mode", () => ({
	isDemoMode: () => false,
	getDemoOtpCode: () => "123456",
}));
vi.mock("@/lib/services/cache-manager", () => ({
	default: {
		withCache: (_ns: string, _key: string, fn: () => unknown) => fn(),
		invalidateUsers: vi.fn(),
	},
}));
vi.mock("@/lib/services/audit-logger", () => ({ logAuditEvent: logAudit }));
vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({ tablesDB: { listRows, updateRow } }),
	createSessionClient: vi.fn(),
}));
vi.mock("next/headers", () => ({
	cookies: async () => ({ get: () => undefined, set: vi.fn() }),
}));
vi.mock("node-appwrite", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node-appwrite")>();
	class Users {
		createSession = createSession;
		list = vi.fn().mockResolvedValue({ total: 0, users: [] });
	}
	return { ...actual, Users };
});

import { signInUser, verifyOTP } from "@/lib/actions/user.actions";

const USER_ROW = { $id: "u1", email: "jo@acme.com", accountId: "acc_jo" };
const OTP_ROW = {
	$id: "otp1",
	expiresAt: new Date(Date.now() + 60_000).toISOString(),
};

function tableOf(args: { tableId: string }) {
	return args.tableId;
}

beforeEach(() => {
	vi.stubGlobal(
		"fetch",
		vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
	);
	resolveSsoRequirement.mockReset().mockResolvedValue({ required: false });
	createSession.mockReset().mockResolvedValue({ secret: "s" });
	logAudit.mockReset();
	updateRow.mockReset().mockResolvedValue({});
	listRows.mockReset().mockImplementation(async (args: { tableId: string }) => {
		if (/otp/i.test(tableOf(args))) return { total: 1, rows: [OTP_ROW] };
		return { total: 1, rows: [USER_ROW] };
	});
});

describe("signInUser with SSO enforcement", () => {
	it("returns ssoRequired and sends no email code", async () => {
		resolveSsoRequirement.mockResolvedValue({
			required: true,
			orgId: "org_acme",
		});
		const res = await signInUser({ email: "jo@acme.com" });
		expect(res).toEqual({ accountId: null, ssoRequired: true });
		expect(listRows).not.toHaveBeenCalled();
	});

	it("fails closed with a friendly error when the check errors", async () => {
		resolveSsoRequirement.mockRejectedValue(new Error("boom"));
		const res = await signInUser({ email: "jo@acme.com" });
		expect(res.accountId).toBeNull();
		expect("error" in res && res.error).toBeTruthy();
		expect(listRows).not.toHaveBeenCalled();
	});
});

describe("verifyOTP with SSO enforcement", () => {
	it("refuses a sign-in session when SSO is required, without using the code", async () => {
		resolveSsoRequirement.mockResolvedValue({
			required: true,
			orgId: "org_acme",
		});
		await expect(
			verifyOTP({ email: "jo@acme.com", otp: "111111", accountId: "acc_jo" }),
		).rejects.toThrow(/requires single sign-on/);
		expect(updateRow).not.toHaveBeenCalled();
		expect(createSession).not.toHaveBeenCalled();
	});

	it("refuses an accountId that doesn't belong to the email", async () => {
		await expect(
			verifyOTP({
				email: "jo@acme.com",
				otp: "111111",
				accountId: "acc_someone_else",
			}),
		).rejects.toThrow(/Invalid verification code/);
		expect(createSession).not.toHaveBeenCalled();
		expect(resolveSsoRequirement).not.toHaveBeenCalled();
	});

	it("signs in a break-glass account and audits it", async () => {
		resolveSsoRequirement.mockResolvedValue({
			required: false,
			breakGlass: true,
			orgId: "org_acme",
		});
		const res = await verifyOTP({
			email: "jo@acme.com",
			otp: "111111",
			accountId: "acc_jo",
		});
		expect(res).toEqual({ success: true, accountId: "acc_jo" });
		expect(createSession).toHaveBeenCalledWith({ userId: "acc_jo" });
		expect(logAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				event_id: "sso_break_glass_login",
				orgId: "org_acme",
			}),
		);
	});

	it("leaves code checks without a sign-in (no accountId) alone", async () => {
		resolveSsoRequirement.mockResolvedValue({
			required: true,
			orgId: "org_acme",
		});
		const res = await verifyOTP({ email: "jo@acme.com", otp: "111111" });
		expect(res).toEqual({ success: true });
		expect(resolveSsoRequirement).not.toHaveBeenCalled();
	});
});
