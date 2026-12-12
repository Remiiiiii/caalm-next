/**
 * Generates an RSA keypair for cryptographically sealing signed e-sign PDFs
 * (src/lib/esign/seal.ts). Zero-cost, local-only — no vendor account needed.
 *
 * Usage:
 *   node scripts/generate-esign-seal-key.mjs           # writes to .env.local
 *   node scripts/generate-esign-seal-key.mjs --force   # overwrite existing values
 *   node scripts/generate-esign-seal-key.mjs --print    # print only, don't write
 *
 * After writing, push to Vercel with:
 *   node scripts/sync-vercel-env-parity.mjs --apply
 */
import { generateKeyPairSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ENV_LOCAL_PATH = resolve(import.meta.dirname, "..", ".env.local");
const force = process.argv.includes("--force");
const printOnly = process.argv.includes("--print");

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
	modulusLength: 2048,
});

const toEnvLine = (name, pem) => `${name}="${pem.replace(/\n/g, "\\n")}"`;

const privateLine = toEnvLine(
	"ESIGN_SEAL_PRIVATE_KEY",
	privateKey.export({ type: "pkcs1", format: "pem" }).toString(),
);
const publicLine = toEnvLine(
	"ESIGN_SEAL_PUBLIC_KEY",
	publicKey.export({ type: "pkcs1", format: "pem" }).toString(),
);

if (printOnly) {
	console.log(privateLine);
	console.log();
	console.log(publicLine);
	process.exit(0);
}

const existing = existsSync(ENV_LOCAL_PATH)
	? readFileSync(ENV_LOCAL_PATH, "utf8")
	: "";

const hasKey = (name) => new RegExp(`^${name}=`, "m").test(existing);

if (
	(hasKey("ESIGN_SEAL_PRIVATE_KEY") || hasKey("ESIGN_SEAL_PUBLIC_KEY")) &&
	!force
) {
	console.log(
		"ESIGN_SEAL_PRIVATE_KEY / ESIGN_SEAL_PUBLIC_KEY already set in .env.local — not overwriting.\n" +
			"Re-run with --force to replace them (old sealed documents won't verify against a new key).",
	);
	process.exit(0);
}

function upsertLine(content, name, line) {
	const pattern = new RegExp(`^${name}=.*$`, "m");
	return pattern.test(content)
		? content.replace(pattern, line)
		: `${content.replace(/\n*$/, "")}\n${line}\n`;
}

let next = existing;
next = upsertLine(next, "ESIGN_SEAL_PRIVATE_KEY", privateLine);
next = upsertLine(next, "ESIGN_SEAL_PUBLIC_KEY", publicLine);
writeFileSync(ENV_LOCAL_PATH, next);

console.log(
	`Wrote ESIGN_SEAL_PRIVATE_KEY and ESIGN_SEAL_PUBLIC_KEY to ${ENV_LOCAL_PATH}`,
);
console.log(
	"Push to Vercel with: node scripts/sync-vercel-env-parity.mjs --apply",
);
