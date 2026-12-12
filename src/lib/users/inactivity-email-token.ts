import { createHmac, timingSafeEqual } from "node:crypto";

export type ParsedResubscribeToken = {
	userId: string;
	expiresAt: number;
};

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 90;

function resubscribeTokenSecret(): string {
	return (
		process.env.INACTIVITY_EMAIL_TOKEN_SECRET ||
		process.env.PREFERENCE_TOKEN_SECRET ||
		process.env.NEXT_APPWRITE_API_KEY ||
		"caalm-inactivity-email-dev-token-secret"
	);
}

function hmacPart(userId: string, expiresAt: number, secret: string): string {
	return createHmac("sha256", secret)
		.update(`${userId}.${expiresAt}`)
		.digest("base64url");
}

/** Build the "Keep Me Subscribed" click-through token: userId.expiresAt.mac */
export function createResubscribeToken(
	userId: string,
	options?: { expiresAt?: number; secret?: string },
): string {
	const secret = options?.secret ?? resubscribeTokenSecret();
	const expiresAt =
		options?.expiresAt ?? Math.floor(Date.now() / 1000) + DEFAULT_TTL_SECONDS;
	const mac = hmacPart(userId, expiresAt, secret);
	return `${userId}.${expiresAt}.${mac}`;
}

export function parseResubscribeToken(
	token: string,
	secret = resubscribeTokenSecret(),
): ParsedResubscribeToken | null {
	const parts = token.split(".");
	if (parts.length !== 3) return null;
	const [userId, expRaw, mac] = parts;
	if (!userId || !expRaw || !mac) return null;
	const expiresAt = Number(expRaw);
	if (!Number.isFinite(expiresAt)) return null;

	const expected = hmacPart(userId, expiresAt, secret);
	const a = Buffer.from(expected);
	const b = Buffer.from(mac);
	if (a.length !== b.length) return null;
	if (!timingSafeEqual(a, b)) return null;

	return { userId, expiresAt };
}

export function verifyResubscribeToken(
	token: string,
	options?: { secret?: string; nowSeconds?: number },
):
	| { ok: true; parsed: ParsedResubscribeToken }
	| { ok: false; reason: "invalid" | "expired" } {
	const parsed = parseResubscribeToken(token, options?.secret);
	if (!parsed) return { ok: false, reason: "invalid" };
	const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
	if (parsed.expiresAt < now) return { ok: false, reason: "expired" };
	return { ok: true, parsed };
}

export function resubscribePath(token: string): string {
	return `/api/users/inactivity-email-resubscribe/${encodeURIComponent(token)}`;
}

export function resubscribeUrl(token: string, baseUrl?: string): string {
	const origin =
		baseUrl ||
		process.env.NEXT_PUBLIC_APP_URL ||
		process.env.NEXT_PUBLIC_SITE_URL ||
		"";
	const path = resubscribePath(token);
	return origin ? `${origin.replace(/\/$/, "")}${path}` : path;
}
