/**
 * Step-up for SSO users: instead of an emailed code, they confirm a
 * sensitive action by going through their company sign-in again (in a
 * popup). The SAML state carries this marker so the callback knows to grant
 * step-up for the signed-in user instead of starting a new session.
 */

export const SSO_STEP_UP_STATE = "caalm-step-up";

/** Where the popup lands after the callback; it tells the opener and closes. */
export const SSO_STEP_UP_DONE_PATH = "/sign-in/sso/confirmed";

export const SSO_STEP_UP_MESSAGE_TYPE = "caalm-sso-step-up";

export const SSO_STEP_UP_EMAIL_REFUSED =
	"Your company requires single sign-on, so confirm with your company sign-in instead of a code.";

export function isSsoStepUpState(state: unknown): boolean {
	return state === SSO_STEP_UP_STATE;
}
