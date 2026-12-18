/** Only same-site paths are allowed after SSO, so login can't bounce elsewhere. */
export function safeReturnPath(raw: unknown, fallback = "/dashboard"): string {
	if (typeof raw !== "string") return fallback;
	const value = raw.trim();
	if (
		!value.startsWith("/") ||
		value.startsWith("//") ||
		value.includes("\\")
	) {
		return fallback;
	}
	if (value.startsWith("/sign-in") || value.startsWith("/api/"))
		return fallback;
	return value.slice(0, 512);
}

export function emailDomain(email: unknown): string | null {
	if (typeof email !== "string") return null;
	const at = email.trim().toLowerCase().lastIndexOf("@");
	if (at < 1) return null;
	const domain = email
		.trim()
		.toLowerCase()
		.slice(at + 1);
	return domain.includes(".") ? domain : null;
}
