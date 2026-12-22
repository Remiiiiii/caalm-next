import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", () => ({
	createAdminClient: vi.fn(),
}));

vi.mock("@/lib/timezone/org", () => ({
	getOrganizationTimezone: vi.fn().mockResolvedValue("America/New_York"),
}));

import { createAdminClient } from "@/lib/appwrite";
import {
	generateContractRenewalPrepNotes,
	generateLicenseRenewalPrepNotes,
} from "@/lib/renewals/renewal-prep";

describe("generateLicenseRenewalPrepNotes", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("skips licenses outside their own notice window instead of writing a note", async () => {
		const farFuture = new Date();
		farFuture.setDate(farFuture.getDate() + 365);

		const listRows = vi.fn().mockResolvedValue({
			rows: [
				{
					$id: "lic1",
					licenseName: "Test License",
					licenseExpiryDate: farFuture.toISOString().slice(0, 10),
					status: "active",
					orgId: "org1",
				},
			],
		});
		const updateRow = vi.fn();
		vi.mocked(createAdminClient).mockResolvedValue({
			tablesDB: { listRows, updateRow },
		} as never);

		const result = await generateLicenseRenewalPrepNotes();

		expect(result).toEqual({ scanned: 1, updated: 0 });
		expect(updateRow).not.toHaveBeenCalled();
	});

	it("skips already-expired licenses entirely", async () => {
		const listRows = vi.fn().mockResolvedValue({
			rows: [
				{
					$id: "lic2",
					licenseName: "Expired License",
					licenseExpiryDate: "2020-01-01",
					status: "expired",
					orgId: "org1",
				},
			],
		});
		const updateRow = vi.fn();
		vi.mocked(createAdminClient).mockResolvedValue({
			tablesDB: { listRows, updateRow },
		} as never);

		const result = await generateLicenseRenewalPrepNotes();

		expect(result).toEqual({ scanned: 1, updated: 0 });
		expect(updateRow).not.toHaveBeenCalled();
	});
});

describe("generateContractRenewalPrepNotes", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("skips contracts outside their own notice window instead of writing a note", async () => {
		const farFuture = new Date();
		farFuture.setDate(farFuture.getDate() + 365);

		const listRows = vi.fn().mockResolvedValue({
			rows: [
				{
					$id: "con1",
					contractName: "Test Contract",
					contractExpiryDate: farFuture.toISOString().slice(0, 10),
					orgId: "org1",
				},
			],
		});
		vi.mocked(createAdminClient).mockResolvedValue({
			tablesDB: { listRows },
		} as never);

		const result = await generateContractRenewalPrepNotes();

		expect(result).toEqual({ scanned: 1, updated: 0 });
		// Only the one listRows call for contracts — no metadata lookup/write attempted.
		expect(listRows).toHaveBeenCalledTimes(1);
	});
});
