import { afterEach, describe, expect, it, vi } from "vitest";
import {
	assertMailAttachmentsSafe,
	isClamAvScanConfigured,
	sanitizeAttachmentFilename,
	scanMailAttachmentWithClamAv,
	validateMailAttachment,
	validateMailAttachmentPayloads,
} from "./attachment-security";

describe("attachment-security", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it("sanitizes path tricks in filenames", () => {
		expect(sanitizeAttachmentFilename("../../etc/passwd.pdf")).toBe(
			"passwd.pdf",
		);
	});

	it("accepts a real PNG", () => {
		const png = new Uint8Array([
			0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
		]);
		const result = validateMailAttachment({
			filename: "shot.png",
			mimeType: "image/png",
			bytes: png,
		});
		expect(result.ok).toBe(true);
	});

	it("blocks executables disguised as PDF", () => {
		const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
		const result = validateMailAttachment({
			filename: "invoice.pdf",
			mimeType: "application/pdf",
			bytes: exe,
		});
		expect(result.ok).toBe(false);
	});

	it("blocks macro-enabled Office extensions", () => {
		const result = validateMailAttachment({
			filename: "macro.xlsm",
			mimeType: "application/vnd.ms-excel.sheet.macroEnabled.12",
			bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
		});
		expect(result.ok).toBe(false);
	});

	it("rejects bad base64 in payload batch", () => {
		const result = validateMailAttachmentPayloads([
			{
				filename: "a.png",
				mimeType: "image/png",
				contentBase64: "%%%not-base64%%%",
			},
		]);
		expect(result.ok).toBe(false);
	});

	it("treats ClamAV as configured when REST URL is set", () => {
		vi.stubEnv("MAIL_ATTACHMENT_CLAMAV_URL", "http://127.0.0.1:9000");
		vi.stubEnv("MAIL_ATTACHMENT_CLAMSCAN", "");
		expect(isClamAvScanConfigured()).toBe(true);
	});

	it("blocks infected files from ClamAV REST", async () => {
		vi.stubEnv("MAIL_ATTACHMENT_CLAMAV_URL", "http://clamav.test");
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				new Response(
					JSON.stringify([
						{
							Status: "FOUND",
							Description: "Eicar-Test-Signature",
							FileName: "eicar.txt",
						},
					]),
					{ status: 406 },
				),
			),
		);

		const result = await scanMailAttachmentWithClamAv(
			new Uint8Array([1, 2, 3]),
			"eicar.txt",
		);
		expect(result.ok).toBe(false);
	});

	it("passes clean files from ClamAV REST through assertMailAttachmentsSafe", async () => {
		vi.stubEnv("MAIL_ATTACHMENT_CLAMAV_URL", "http://clamav.test");
		vi.stubGlobal(
			"fetch",
			vi.fn(async () =>
				new Response(
					JSON.stringify([
						{ Status: "OK", Description: "", FileName: "shot.png" },
					]),
					{ status: 200 },
				),
			),
		);

		const png = Buffer.from([
			0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
		]).toString("base64");
		const result = await assertMailAttachmentsSafe([
			{
				filename: "shot.png",
				mimeType: "image/png",
				contentBase64: png,
			},
		]);
		expect(result.ok).toBe(true);
	});
});
