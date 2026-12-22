import { beforeEach, describe, expect, it, vi } from "vitest";

const { listRows, createRow, updateRow, sendOTPEmail, resolveSsoRequirement } =
	vi.hoisted(() => ({
		listRows: vi.fn(),
		createRow: vi.fn(),
		updateRow: vi.fn(),
		sendOTPEmail: vi.fn(),
		resolveSsoRequirement: vi.fn(),
	}));

vi.mock("@/lib/sso/enforcement", () => ({
	resolveSsoRequirement,
}));
vi.mock("@/lib/auth/attempt-lockout", () => ({
	clearAuthFailures: vi.fn(),
	getAuthLockoutStatus: vi.fn().mockResolvedValue({ locked: false }),
	recordAuthFailure: vi.fn().mockResolvedValue({ locked: false }),
	LOCKOUT_USER_MESSAGE: "Too many attempts",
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
vi.mock("@/lib/services/mailgun", () => ({
	mailgunService: { sendOTPEmail },
}));
vi.mock("@/lib/appwrite", () => ({
	createAdminClient: async () => ({
		tablesDB: { listRows, createRow, updateRow },
	}),
	createSessionClient: vi.fn(),
}));
vi.mock("next/headers", () => ({
	cookies: async () => ({ get: () => undefined, set: vi.fn() }),
}));
vi.mock("node-appwrite", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node-appwrite")>();
	class Users {
		list = vi.fn().mockResolvedValue({ total: 0, users: [] });
	}
	return { ...actual, Users };
});

import { sendEmailOTP, signInUser } from "@/lib/actions/user.actions";

const USER_ROW = {
	$id: "u1",
	email: "jo@acme.com",
	accountId: "acc_jo",
	fullName: "Jo Acme",
};

type OtpRow = {
	$id: string;
	$createdAt: string;
	email: string;
	otp: string;
	expiresAt: string;
	used: boolean;
};

let otpRows: OtpRow[] = [];
let otpSeq = 0;

function isOtpTable(tableId: string) {
	return /otp/i.test(tableId);
}

beforeEach(() => {
	otpRows = [];
	otpSeq = 0;
	resolveSsoRequirement.mockReset().mockResolvedValue({ required: false });
	sendOTPEmail.mockReset().mockResolvedValue({ success: true });
	updateRow.mockReset().mockImplementation(async (args: { rowId: string; data: { used?: boolean } }) => {
		const row = otpRows.find((item) => item.$id === args.rowId);
		if (row && args.data.used !== undefined) row.used = args.data.used;
		return row ?? {};
	});
	createRow.mockReset().mockImplementation(async (args: { tableId: string; data: Omit<OtpRow, "$id" | "$createdAt"> }) => {
		otpSeq += 1;
		const row: OtpRow = {
			$id: `otp${otpSeq}`,
			$createdAt: new Date(Date.now() + otpSeq).toISOString(),
			...args.data,
		};
		otpRows.push(row);
		return row;
	});
	listRows.mockReset().mockImplementation(async (args: { tableId: string }) => {
		if (isOtpTable(args.tableId)) {
			const unused = otpRows.filter((row) => !row.used);
			return { total: unused.length, rows: unused };
		}
		return { total: 1, rows: [USER_ROW] };
	});
});

describe("sendEmailOTP", () => {
	it("waits for Mailgun before returning", async () => {
		let release: () => void = () => {};
		sendOTPEmail.mockImplementation(
			() =>
				new Promise((resolve) => {
					release = () => resolve({ success: true });
				}),
		);

		let settled = false;
		const pending = sendEmailOTP({ email: "jo@acme.com" }).then(() => {
			settled = true;
		});
		await vi.waitFor(() => expect(sendOTPEmail).toHaveBeenCalledTimes(1));
		expect(settled).toBe(false);
		release();
		await pending;
		expect(settled).toBe(true);
	});

	it("sends only one email when two requests overlap", async () => {
		await Promise.all([
			sendEmailOTP({ email: "jo@acme.com" }),
			sendEmailOTP({ email: "jo@acme.com" }),
		]);
		expect(sendOTPEmail).toHaveBeenCalledTimes(1);
		expect(otpRows.filter((row) => !row.used)).toHaveLength(1);
	});
});

describe("signInUser OTP send", () => {
	it("does not finish sign-in until the code email is sent", async () => {
		let release: () => void = () => {};
		sendOTPEmail.mockImplementation(
			() =>
				new Promise((resolve) => {
					release = () => resolve({ success: true });
				}),
		);

		let settled = false;
		const pending = signInUser({ email: "jo@acme.com" }).then((res) => {
			settled = true;
			return res;
		});
		await vi.waitFor(() => expect(sendOTPEmail).toHaveBeenCalledTimes(1));
		expect(settled).toBe(false);
		release();
		await expect(pending).resolves.toEqual({ accountId: "acc_jo" });
	});
});
