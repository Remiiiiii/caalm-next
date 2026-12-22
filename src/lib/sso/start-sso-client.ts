/** Browser side: ask the server for the identity provider URL for a work email. */

export const SSO_START_FAILED =
	"We couldn't start single sign-on. Please try again.";

export async function requestSsoRedirect(
	email: string,
	returnTo?: string | null,
): Promise<{ redirectUrl: string } | { error: string }> {
	try {
		const res = await fetch("/api/auth/sso/start", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email, returnTo: returnTo ?? undefined }),
		});
		const data = (await res.json().catch(() => ({}))) as {
			redirectUrl?: unknown;
			error?: unknown;
		};
		if (res.ok && typeof data.redirectUrl === "string") {
			return { redirectUrl: data.redirectUrl };
		}
		return {
			error: typeof data.error === "string" ? data.error : SSO_START_FAILED,
		};
	} catch {
		return { error: SSO_START_FAILED };
	}
}
