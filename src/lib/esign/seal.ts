import { createHash, createSign, createVerify } from "node:crypto";

export type PdfSeal = {
	sha256: string;
	signature: string;
	algorithm: "RSA-SHA256";
	signedAt: string;
};

function normalizePem(key: string): string {
	return key.includes("\\n") ? key.replace(/\\n/g, "\n") : key;
}

function privateKey(): string | null {
	const key = process.env.ESIGN_SEAL_PRIVATE_KEY;
	return key ? normalizePem(key) : null;
}

function publicKey(): string | null {
	const key = process.env.ESIGN_SEAL_PUBLIC_KEY;
	return key ? normalizePem(key) : null;
}

/**
 * Cryptographically seal the final sealed-PDF bytes: a SHA-256 hash signed
 * with an RSA private key, independently verifiable by anyone holding the
 * public key. Returns null (no-op) when no signing key is configured.
 */
export function signPdfSeal(bytes: Buffer): PdfSeal | null {
	const key = privateKey();
	if (!key) return null;

	const sha256 = createHash("sha256").update(bytes).digest("hex");
	const signer = createSign("RSA-SHA256");
	signer.update(bytes);
	const signature = signer.sign(key, "base64");
	return {
		sha256,
		signature,
		algorithm: "RSA-SHA256",
		signedAt: new Date().toISOString(),
	};
}

/** Verify a seal against the exact bytes it was computed over. */
export function verifyPdfSeal(bytes: Buffer, seal: PdfSeal): boolean {
	const key = publicKey();
	if (!key) return false;
	if (createHash("sha256").update(bytes).digest("hex") !== seal.sha256) {
		return false;
	}
	const verifier = createVerify("RSA-SHA256");
	verifier.update(bytes);
	try {
		return verifier.verify(key, seal.signature, "base64");
	} catch {
		return false;
	}
}

/**
 * Deterministic seal-record file id for a sealed PDF's own file id.
 * Appwrite custom ids are capped at 36 chars; truncating a long id risks two
 * different ids colliding on the same cut-off string, so fall back to a hash
 * instead of chopping when the prefixed id wouldn't fit.
 */
export function sealStorageId(sealedDocumentFileId: string): string {
	const prefixed = `seal_${sealedDocumentFileId}`;
	if (prefixed.length <= 36) return prefixed;
	return `seal_${createHash("sha256").update(sealedDocumentFileId).digest("hex").slice(0, 31)}`;
}
