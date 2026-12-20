/**
 * Plain-language messages for the reasons the SSO callback sends people back
 * to /sign-in/sso with. The raw reason code is never shown to the user.
 */
const SSO_SIGN_IN_ERRORS: Record<string, string> = {
	missing_code:
		"Your company's sign-in page didn't send us back the details we need. Please try again.",
	no_email:
		"Your company's sign-in didn't share your email address with CAALM. Ask your IT team to include it, then try again.",
	not_enabled:
		"Single sign-on isn't turned on for your company's CAALM workspace. Sign in with your email instead, or ask your admin.",
	wrong_domain:
		"The email address you signed in with isn't one your company has set up for CAALM. Try a different work account.",
	no_account:
		"We couldn't find a CAALM account for you in this workspace. Ask your admin to invite you first.",
	inactive:
		"Your CAALM account is turned off. Ask your admin to turn it back on.",
	failed: "We couldn't finish signing you in. Please try again.",
};

export function ssoSignInErrorMessage(
	reason: string | null | undefined,
): string | null {
	if (!reason) return null;
	return SSO_SIGN_IN_ERRORS[reason] ?? SSO_SIGN_IN_ERRORS.failed;
}
