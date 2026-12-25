import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sealStorageId, signPdfSeal, verifyPdfSeal } from "@/lib/esign/seal";

describe("esign PDF integrity seal", () => {
	const { privateKey, publicKey } = generateKeyPairSync("rsa", {
		modulusLength: 2048,
	});
	const privatePem = privateKey
		.export({ type: "pkcs1", format: "pem" })
		.toString();
	const publicPem = publicKey
		.export({ type: "pkcs1", format: "pem" })
		.toString();

	beforeEach(() => {
		process.env.ESIGN_SEAL_PRIVATE_KEY = privatePem;
		process.env.ESIGN_SEAL_PUBLIC_KEY = publicPem;
	});

	afterEach(() => {
		delete process.env.ESIGN_SEAL_PRIVATE_KEY;
		delete process.env.ESIGN_SEAL_PUBLIC_KEY;
	});

	it("is a no-op when no signing key is configured", () => {
		delete process.env.ESIGN_SEAL_PRIVATE_KEY;
		expect(signPdfSeal(Buffer.from("pdf bytes"))).toBeNull();
	});

	it("signs and verifies the exact bytes", () => {
		const bytes = Buffer.from("pdf bytes");
		const seal = signPdfSeal(bytes);
		expect(seal).not.toBeNull();
		expect(verifyPdfSeal(bytes, seal!)).toBe(true);
	});

	it("fails verification when the document is tampered with", () => {
		const seal = signPdfSeal(Buffer.from("pdf bytes"))!;
		expect(verifyPdfSeal(Buffer.from("tampered bytes"), seal)).toBe(false);
	});

	it("fails verification when the signature itself is tampered with", () => {
		const seal = signPdfSeal(Buffer.from("pdf bytes"))!;
		expect(
			verifyPdfSeal(Buffer.from("pdf bytes"), {
				...seal,
				signature: `${seal.signature.slice(0, -4)}abcd`,
			}),
		).toBe(false);
	});

	it("derives a deterministic, length-bounded storage id", () => {
		expect(sealStorageId("abc123")).toBe("seal_abc123");
		expect(sealStorageId("a".repeat(40)).length).toBeLessThanOrEqual(36);
	});

	it("never collides two different long ids on the same truncated id", () => {
		const a = sealStorageId(`${"a".repeat(40)}-one`);
		const b = sealStorageId(`${"a".repeat(40)}-two`);
		expect(a).not.toBe(b);
	});

	it("is deterministic for the same id", () => {
		const id = "a".repeat(40);
		expect(sealStorageId(id)).toBe(sealStorageId(id));
	});
});
