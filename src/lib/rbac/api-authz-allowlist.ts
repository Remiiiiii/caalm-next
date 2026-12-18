/**
 * Intentional API auth exceptions (not tech-debt gaps).
 * Every entry must exist under src/app/api and include a reason.
 */

export type ApiAuthzAllowClass =
	| "public"
	| "webhook"
	| "cron"
	| "oauth"
	| "token"
	| "health";

export type ApiAuthzAllowEntry = {
	/** Path relative to src/app/api (no leading slash, no route.ts) */
	path: string;
	class: ApiAuthzAllowClass;
	reason: string;
};

/**
 * Routes that are allowed to omit requirePermission/session checks
 * because they use another approved gate (or are intentionally public).
 */
export const API_AUTHZ_ALLOWLIST: readonly ApiAuthzAllowEntry[] = [
	{
		path: "coming-soon-signup",
		class: "public",
		reason: "Marketing waitlist signup; no authenticated session",
	},
	{
		path: "docs/feedback",
		class: "public",
		reason:
			"Docs 'Did this answer your question?' reactions; docs are public. Accepts only a known slug and one of three reactions; proxy rate limit applies",
	},
	{
		path: "demo-request",
		class: "public",
		reason: "Public demo lead form; email OTP is the gate before scheduling",
	},
	{
		path: "demo-request/verify",
		class: "public",
		reason: "Public demo email OTP confirm; sets a short-lived verified cookie",
	},
	{
		path: "auth/session",
		class: "token",
		reason:
			"Validates the caller's own session cookie and returns only that caller's id, email and name; the proxy calls it before a session is known",
	},
	{
		path: "auth/sso/start",
		class: "public",
		reason:
			"Enterprise SSO entry: maps a work email domain to its org's SSOReady connection and returns the identity provider URL; reveals nothing beyond whether SSO exists for the domain",
	},
	{
		path: "auth/sso/callback",
		class: "oauth",
		reason:
			"SAML return from SSOReady: the one-time access code is redeemed server-side with the SSOReady API key; signs in only existing, active members of the matched Enterprise org",
	},
	{
		path: "billing/webhooks",
		class: "webhook",
		reason: "Stripe signature verification (constructWebhookEvent)",
	},
	{
		path: "webhooks/github",
		class: "webhook",
		reason: "GitHub HMAC signature verification (X-Hub-Signature-256)",
	},
	{
		path: "roadmap/webhooks/ci-test-result",
		class: "webhook",
		reason:
			"Roadmap CI HMAC signature (X-Hub-Signature-256 / X-Roadmap-Signature)",
	},
	{
		path: "roadmap/webhooks/pr-merged",
		class: "webhook",
		reason:
			"Roadmap merge HMAC signature (GitHub pull_request.closed or slim payload)",
	},
	{
		path: "auth/callback/microsoft",
		class: "oauth",
		reason: "Microsoft OAuth redirect callback",
	},
	{
		path: "microsoft/callback",
		class: "oauth",
		reason: "Microsoft OAuth redirect callback",
	},
	{
		path: "microsoft/auth",
		class: "oauth",
		reason: "Starts Microsoft OAuth authorize redirect",
	},
	{
		path: "hubspot/auth",
		class: "oauth",
		reason: "Starts HubSpot OAuth authorize redirect",
	},
	{
		path: "hubspot/callback",
		class: "oauth",
		reason: "HubSpot OAuth redirect callback",
	},
	{
		path: "gmail/auth",
		class: "oauth",
		reason:
			"Starts Gmail OAuth authorize redirect (requirePermission in handler)",
	},
	{
		path: "auth/callback/gmail",
		class: "oauth",
		reason: "Gmail OAuth redirect callback",
	},
	{
		path: "news/social/linkedin/callback",
		class: "oauth",
		reason: "LinkedIn company-news OAuth redirect callback",
	},
	{
		path: "news/social/x/callback",
		class: "oauth",
		reason: "X (Twitter) company-news OAuth redirect callback",
	},
	{
		path: "webhooks/hubspot",
		class: "webhook",
		reason: "HubSpot HMAC signature verification (X-HubSpot-Signature-v3)",
	},
	{
		path: "auth/send-otp",
		class: "public",
		reason: "Pre-auth OTP send during sign-in",
	},
	{
		path: "auth/verify-otp",
		class: "public",
		reason: "Pre-auth OTP verify during sign-in",
	},
	{
		path: "verify-otp",
		class: "public",
		reason: "Legacy pre-auth OTP verify path",
	},
	{
		path: "auth/logout",
		class: "public",
		reason: "Clears session cookies; safe without prior permission check",
	},
	{
		path: "invite/accept",
		class: "token",
		reason: "Invitation acceptance via invite token",
	},
	{
		path: "invitations/[token]/resend",
		class: "token",
		reason: "Invitation token-scoped action",
	},
	{
		path: "cache/health",
		class: "health",
		reason: "Infrastructure health probe",
	},
	{
		path: "docs/search",
		class: "public",
		reason: "Public documentation search index",
	},
	{
		path: "weather",
		class: "public",
		reason: "Public weather widget proxy",
	},
	{
		path: "sms-form-submission",
		class: "public",
		reason: "Public SMS lead/intake form endpoint",
	},
	{
		path: "demo/session",
		class: "public",
		reason: "Demo sandbox session bootstrap",
	},
	{
		path: "test/e2e-preflight",
		class: "health",
		reason:
			"Playwright/CI preflight only: returns 404 outside CI, PLAYWRIGHT_TEST, or development; read-only Appwrite RBAC checks",
	},
	{
		path: "negotiate/[token]",
		class: "token",
		reason:
			"Counterparty negotiation view via hashed invite token + OTP session",
	},
	{
		path: "negotiate/[token]/comments",
		class: "token",
		reason: "Counterparty comment via hashed invite token + OTP session",
	},
	{
		path: "negotiate/[token]/session",
		class: "token",
		reason: "Check negotiate OTP session cookie for counterparty gate",
	},
	{
		path: "negotiate/[token]/verify/request",
		class: "token",
		reason: "Send OTP to allowlisted negotiate invitee email",
	},
	{
		path: "negotiate/[token]/verify/confirm",
		class: "token",
		reason: "Confirm OTP and set httpOnly negotiate session cookie",
	},
	{
		path: "esign/webhooks",
		class: "webhook",
		reason: "CAALM Execute HMAC signature (X-Esign-Signature)",
	},
	{
		path: "esign/sign/[token]",
		class: "token",
		reason: "Public recipient signing via HMAC token",
	},
	{
		path: "esign/sign/[token]/document",
		class: "token",
		reason: "Public recipient PDF preview/download via HMAC token",
	},
	{
		path: "approve/[token]",
		class: "token",
		reason: "Public approval decision via hashed email action token",
	},
	{
		path: "give/checkout",
		class: "public",
		reason:
			"Public donation checkout (Stripe payment mode), not CAALM SaaS entitlements",
	},
	{
		path: "give/attribution/visit",
		class: "public",
		reason: "Public give-page visit beacon for share UTM analytics",
	},
	{
		path: "preferences/[token]",
		class: "token",
		reason:
			"HMAC preference-center token; single constituent consent update only",
	},
	{
		path: "give/org/[orgSlug]",
		class: "public",
		reason:
			"Public org lookup for donation page branding; no authenticated session",
	},
	{
		path: "webhooks/stripe-donations",
		class: "webhook",
		reason:
			"Stripe donation webhook (separate secret); posts gifts only, not billing subscriptions",
	},
	{
		path: "contract-templates/[id]/file",
		class: "token",
		reason:
			"Protected by resolveOrgContext and restricted to templates belonging to the authenticated organization.",
	},
	{
		path: "webhooks/livekit",
		class: "webhook",
		reason:
			"LiveKit webhook signature verification (Authorization JWT via WebhookReceiver)",
	},
	{
		path: "audit-lab/practice/voice/turn",
		class: "token",
		reason:
			"Voice-agent worker shared secret (x-voice-agent-secret); no user session",
	},
	{
		path: "users/inactivity-email-resubscribe/[token]",
		class: "token",
		reason:
			"Public 'Keep Me Subscribed' click-through from the inactivity sunset email via HMAC token (mirrors preferences/[token]); no user session",
	},
] as const;

export const API_AUTHZ_ALLOWLIST_PATHS = new Set(
	API_AUTHZ_ALLOWLIST.map((e) => e.path),
);
