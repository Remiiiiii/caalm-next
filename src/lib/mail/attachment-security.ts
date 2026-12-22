/**
 * Outgoing mail attachment policy (OWASP upload + mail intake patterns):
 * size limit, extension allowlist, blocked high-risk types, magic-byte check,
 * safe filename. Optional ClamAV via REST (MAIL_ATTACHMENT_CLAMAV_URL) or local
 * clamscan (MAIL_ATTACHMENT_CLAMSCAN=1). Prefer the Docker REST service
 * (docker-compose.clamav.yml) so Vercel can call a private host.
 */

export const MAIL_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const MAIL_ATTACHMENTS_MAX_TOTAL_BYTES = 25 * 1024 * 1024;
export const MAIL_ATTACHMENTS_MAX_COUNT = 10;

/** Allowed extensions (lowercase, no dot). */
const ALLOWED_EXTENSIONS = new Set([
	"pdf",
	"png",
	"jpg",
	"jpeg",
	"gif",
	"webp",
	"txt",
	"csv",
	"md",
	"doc",
	"docx",
	"xls",
	"xlsx",
	"ppt",
	"pptx",
	"eml",
	"ics",
]);

/** Never allow these even if somehow mapped. */
const BLOCKED_EXTENSIONS = new Set([
	"exe",
	"bat",
	"cmd",
	"com",
	"scr",
	"msi",
	"dll",
	"js",
	"jse",
	"vbs",
	"vbe",
	"wsf",
	"wsh",
	"ps1",
	"psm1",
	"jar",
	"hta",
	"cpl",
	"lnk",
	"reg",
	"docm",
	"xlsm",
	"pptm",
	"dotm",
	"xltm",
	"potm",
	"iso",
	"img",
	"dmg",
	"apk",
]);

const EXT_TO_MIME: Record<string, string[]> = {
	pdf: ["application/pdf"],
	png: ["image/png"],
	jpg: ["image/jpeg", "image/jpg"],
	jpeg: ["image/jpeg", "image/jpg"],
	gif: ["image/gif"],
	webp: ["image/webp"],
	txt: ["text/plain"],
	csv: ["text/csv", "text/plain", "application/vnd.ms-excel"],
	md: ["text/markdown", "text/plain"],
	doc: ["application/msword"],
	docx: [
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		"application/zip",
	],
	xls: ["application/vnd.ms-excel"],
	xlsx: [
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		"application/zip",
	],
	ppt: ["application/vnd.ms-powerpoint"],
	pptx: [
		"application/vnd.openxmlformats-officedocument.presentationml.presentation",
		"application/zip",
	],
	eml: ["message/rfc822", "text/plain"],
	ics: ["text/calendar", "application/ics", "text/plain"],
};

type SignatureCheck = (bytes: Uint8Array) => boolean;

const SIGNATURE_CHECKS: Record<string, SignatureCheck> = {
	pdf: (b) =>
		b.length >= 4 &&
		b[0] === 0x25 &&
		b[1] === 0x50 &&
		b[2] === 0x44 &&
		b[3] === 0x46,
	png: (b) =>
		b.length >= 8 &&
		b[0] === 0x89 &&
		b[1] === 0x50 &&
		b[2] === 0x4e &&
		b[3] === 0x47,
	jpg: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
	jpeg: (b) =>
		b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
	gif: (b) =>
		b.length >= 4 &&
		b[0] === 0x47 &&
		b[1] === 0x49 &&
		b[2] === 0x46 &&
		b[3] === 0x38,
	webp: (b) =>
		b.length >= 12 &&
		b[0] === 0x52 &&
		b[1] === 0x49 &&
		b[2] === 0x46 &&
		b[3] === 0x46 &&
		b[8] === 0x57 &&
		b[9] === 0x45 &&
		b[10] === 0x42 &&
		b[11] === 0x50,
	// ZIP-based Office Open XML
	docx: (b) => isZip(b),
	xlsx: (b) => isZip(b),
	pptx: (b) => isZip(b),
	// Legacy OLE compound (doc/xls/ppt)
	doc: (b) => isOle(b),
	xls: (b) => isOle(b),
	ppt: (b) => isOle(b),
};

function isZip(b: Uint8Array): boolean {
	return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b;
}

function isOle(b: Uint8Array): boolean {
	return (
		b.length >= 8 &&
		b[0] === 0xd0 &&
		b[1] === 0xcf &&
		b[2] === 0x11 &&
		b[3] === 0xe0
	);
}

function isMzExecutable(b: Uint8Array): boolean {
	return b.length >= 2 && b[0] === 0x4d && b[1] === 0x5a;
}

function extensionOf(filename: string): string {
	const base = filename.split(/[/\\]/).pop() || filename;
	const dot = base.lastIndexOf(".");
	if (dot <= 0 || dot === base.length - 1) return "";
	return base.slice(dot + 1).toLowerCase();
}

/** Keep a display/store name that cannot escape paths or confuse clients. */
export function sanitizeAttachmentFilename(raw: string): string {
	const base = (raw.split(/[/\\]/).pop() || "file")
		.replace(/[<>:"|?*\u0000-\u001f]/g, "_")
		.replace(/^\.+/, "")
		.trim()
		.slice(0, 120);
	return base || "file";
}

function looksLikeText(bytes: Uint8Array): boolean {
	const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
	for (const byte of sample) {
		if (byte === 0) return false;
	}
	return true;
}

export type MailAttachmentCheckInput = {
	filename: string;
	mimeType?: string;
	bytes: Uint8Array;
};

export type MailAttachmentCheckResult =
	| { ok: true; filename: string; mimeType: string }
	| { ok: false; reason: string };

export function validateMailAttachment(
	input: MailAttachmentCheckInput,
): MailAttachmentCheckResult {
	const filename = sanitizeAttachmentFilename(input.filename);
	const ext = extensionOf(filename);
	if (!ext) {
		return { ok: false, reason: "Attachments need a file extension." };
	}
	if (BLOCKED_EXTENSIONS.has(ext)) {
		return {
			ok: false,
			reason: `File type .${ext} is blocked for security.`,
		};
	}
	if (!ALLOWED_EXTENSIONS.has(ext)) {
		return {
			ok: false,
			reason: `File type .${ext} is not allowed. Use PDF, images, Office, text, CSV, or .eml.`,
		};
	}
	if (input.bytes.length === 0) {
		return { ok: false, reason: "That file is empty." };
	}
	if (input.bytes.length > MAIL_ATTACHMENT_MAX_BYTES) {
		return {
			ok: false,
			reason: `Each file must be under ${MAIL_ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB.`,
		};
	}
	if (isMzExecutable(input.bytes)) {
		return { ok: false, reason: "Executable files are not allowed." };
	}

	const claimed = (input.mimeType || "").trim().toLowerCase();
	const allowedMimes = EXT_TO_MIME[ext] || [];
	const mimeType =
		claimed && allowedMimes.includes(claimed)
			? claimed
			: allowedMimes[0] || "application/octet-stream";

	const signature = SIGNATURE_CHECKS[ext];
	if (signature) {
		if (!signature(input.bytes)) {
			return {
				ok: false,
				reason: "File contents do not match the file type.",
			};
		}
	} else if (ext === "txt" || ext === "csv" || ext === "md" || ext === "ics") {
		if (!looksLikeText(input.bytes)) {
			return {
				ok: false,
				reason: "File contents do not look like plain text.",
			};
		}
	} else if (ext === "eml") {
		if (!looksLikeText(input.bytes)) {
			return {
				ok: false,
				reason: "That .eml file does not look like email text.",
			};
		}
	}

	return { ok: true, filename, mimeType };
}

export type MailAttachmentPayload = {
	filename: string;
	mimeType: string;
	contentBase64: string;
};

function decodeBase64ToBytes(contentBase64: string): Uint8Array | null {
	try {
		if (typeof Buffer !== "undefined") {
			return new Uint8Array(Buffer.from(contentBase64, "base64"));
		}
		const binary = atob(contentBase64);
		const out = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
		return out;
	} catch {
		return null;
	}
}

/**
 * Validate a batch of base64 attachments for send/draft APIs.
 * Returns cleaned payloads or a user-facing reason.
 */
export function validateMailAttachmentPayloads(
	items: MailAttachmentPayload[],
):
	| { ok: true; attachments: MailAttachmentPayload[] }
	| { ok: false; reason: string } {
	if (items.length > MAIL_ATTACHMENTS_MAX_COUNT) {
		return {
			ok: false,
			reason: `You can attach at most ${MAIL_ATTACHMENTS_MAX_COUNT} files.`,
		};
	}

	let total = 0;
	const attachments: MailAttachmentPayload[] = [];

	for (const item of items) {
		const bytes = decodeBase64ToBytes(item.contentBase64);
		if (!bytes) {
			return { ok: false, reason: "One attachment could not be read." };
		}
		total += bytes.length;
		if (total > MAIL_ATTACHMENTS_MAX_TOTAL_BYTES) {
			return {
				ok: false,
				reason: `All attachments together must be under ${MAIL_ATTACHMENTS_MAX_TOTAL_BYTES / (1024 * 1024)} MB.`,
			};
		}
		const check = validateMailAttachment({
			filename: item.filename,
			mimeType: item.mimeType,
			bytes,
		});
		if (!check.ok) return check;
		attachments.push({
			filename: check.filename,
			mimeType: check.mimeType,
			contentBase64: item.contentBase64,
		});
	}

	return { ok: true, attachments };
}

function clamAvRestBaseUrl(): string | null {
	const raw = (process.env.MAIL_ATTACHMENT_CLAMAV_URL || "").trim();
	if (!raw) return null;
	return raw.replace(/\/+$/, "");
}

function clamAvLocalEnabled(): boolean {
	const v = (process.env.MAIL_ATTACHMENT_CLAMSCAN || "").trim().toLowerCase();
	return v === "1" || v === "true" || v === "yes";
}

export function isClamAvScanConfigured(): boolean {
	return Boolean(clamAvRestBaseUrl()) || clamAvLocalEnabled();
}

type ClamAvRestHit = {
	Status?: string;
	Description?: string;
	FileName?: string;
};

async function scanViaClamAvRest(
	bytes: Uint8Array,
	filename: string,
	baseUrl: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
	const safeName = sanitizeAttachmentFilename(filename);
	const form = new FormData();
	form.append(
		"file",
		new Blob([Buffer.from(bytes)], { type: "application/octet-stream" }),
		safeName,
	);

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 120_000);
	try {
		const res = await fetch(`${baseUrl}/v2/scan`, {
			method: "POST",
			body: form,
			signal: controller.signal,
		});
		let payload: ClamAvRestHit[] | null = null;
		try {
			payload = (await res.json()) as ClamAvRestHit[];
		} catch {
			payload = null;
		}

		if (res.status === 406) {
			return { ok: false, reason: "Malware scan blocked that file." };
		}
		if (!res.ok) {
			console.error(
				"[SERVER] ClamAV REST scan failed:",
				res.status,
				payload,
			);
			return {
				ok: false,
				reason: "Malware scan failed. Try again or contact support.",
			};
		}

		const hits = Array.isArray(payload) ? payload : [];
		const infected = hits.find(
			(row) => (row.Status || "").toUpperCase() === "FOUND",
		);
		if (infected) {
			return { ok: false, reason: "Malware scan blocked that file." };
		}
		return { ok: true };
	} catch (error) {
		console.error("[SERVER] ClamAV REST scan error:", error);
		return {
			ok: false,
			reason: "Malware scan failed. Try again or contact support.",
		};
	} finally {
		clearTimeout(timer);
	}
}

async function scanViaLocalClamscan(
	bytes: Uint8Array,
	filename: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
	const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const { spawn } = await import("node:child_process");

	const dir = await mkdtemp(join(tmpdir(), "caalm-mail-att-"));
	const safeName = sanitizeAttachmentFilename(filename);
	const path = join(dir, safeName);
	try {
		await writeFile(path, Buffer.from(bytes));
		const cmd = process.env.MAIL_ATTACHMENT_CLAMSCAN_CMD || "clamscan";
		const code = await new Promise<number>((resolve) => {
			const child = spawn(
				cmd,
				["--no-summary", "--alert-encrypted", path],
				{
					stdio: ["ignore", "pipe", "pipe"],
					env: { PATH: process.env.PATH || "" },
				},
			);
			const timer = setTimeout(() => {
				child.kill("SIGKILL");
				resolve(2);
			}, 120_000);
			child.on("error", () => {
				clearTimeout(timer);
				resolve(2);
			});
			child.on("close", (exit) => {
				clearTimeout(timer);
				resolve(exit ?? 2);
			});
		});
		// clamscan: 0 clean, 1 infected, other error
		if (code === 0) return { ok: true };
		if (code === 1) {
			return { ok: false, reason: "Malware scan blocked that file." };
		}
		return {
			ok: false,
			reason: "Malware scan failed. Try again or contact support.",
		};
	} finally {
		await rm(dir, { recursive: true, force: true }).catch(() => undefined);
	}
}

/** ClamAV scan when REST URL or local clamscan is configured. Otherwise no-op. */
export async function scanMailAttachmentWithClamAv(
	bytes: Uint8Array,
	filename: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
	const restUrl = clamAvRestBaseUrl();
	if (restUrl) {
		return scanViaClamAvRest(bytes, filename, restUrl);
	}
	if (clamAvLocalEnabled()) {
		return scanViaLocalClamscan(bytes, filename);
	}
	return { ok: true };
}

export async function assertMailAttachmentsSafe(
	items: MailAttachmentPayload[],
): Promise<
	| { ok: true; attachments: MailAttachmentPayload[] }
	| { ok: false; reason: string }
> {
	const validated = validateMailAttachmentPayloads(items);
	if (!validated.ok) return validated;

	if (!isClamAvScanConfigured()) {
		return validated;
	}

	for (const item of validated.attachments) {
		const bytes = decodeBase64ToBytes(item.contentBase64);
		if (!bytes) {
			return { ok: false, reason: "One attachment could not be read." };
		}
		const scan = await scanMailAttachmentWithClamAv(bytes, item.filename);
		if (!scan.ok) return scan;
	}

	return validated;
}
