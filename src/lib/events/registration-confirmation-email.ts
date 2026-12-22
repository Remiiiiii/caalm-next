import { canContact } from "@/lib/constituents/consent";
import { getConstituentById } from "@/lib/constituents/server";
import { mailgunService } from "@/lib/services/mailgun";
import {
	getRegistrationById,
	patchRegistration,
} from "./event-registrations.repository";
import {
	createRegistrationToken,
	registrationQrPayload,
} from "./registration-token";

export async function sendRegistrationConfirmationEmailIfEligible(input: {
	orgId: string;
	registrationId: string;
	eventTitle: string;
}): Promise<{ sent: boolean; skippedReason?: string }> {
	const registration = await getRegistrationById(
		input.orgId,
		input.registrationId,
	);
	if (!registration) {
		return { sent: false, skippedReason: "not_found" };
	}
	if (registration.confirmationEmailSentAt) {
		return { sent: false, skippedReason: "already_sent" };
	}
	if (registration.status !== "confirmed" && registration.status !== "posted") {
		return { sent: false, skippedReason: "not_confirmed" };
	}

	let email = registration.guestEmail?.trim();
	if (registration.constituentId) {
		const constituent = await getConstituentById(registration.constituentId);
		if (!constituent || constituent.orgId !== input.orgId) {
			return { sent: false, skippedReason: "constituent_missing" };
		}
		if (!canContact(constituent, "email")) {
			return { sent: false, skippedReason: "do_not_contact" };
		}
		email = constituent.email?.trim() || email;
	}

	if (!email) {
		return { sent: false, skippedReason: "no_email" };
	}

	const token = createRegistrationToken(registration.$id, registration.orgId);
	const qrPayload = registrationQrPayload(token);

	const { renderBrandedEmail } = await import("@/lib/email/brand-layout");
	const { escapeHtml } = await import("@/lib/email/signature");
	await mailgunService.sendEmail({
		to: email,
		subject: `Registration confirmed: ${input.eventTitle}`,
		text: `You're registered for ${input.eventTitle}.\n\nYour check-in code:\n${qrPayload}\n\nShow this code at the door.`,
		html: renderBrandedEmail(
			"You're registered",
			`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">You're registered for <strong style="color:#ffffff;">${escapeHtml(input.eventTitle)}</strong>.</p>
      <p style="margin: 0 0 8px 0; font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: rgba(255,255,255,.55);">CHECK-IN CODE</p>
      <div style="background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 16px; margin: 0 0 14px 0; font-family: Consolas, Menlo, monospace; font-size: 14px; color: #ffffff; word-break: break-all;">${escapeHtml(qrPayload)}</div>
      <p style="margin: 0; color: rgba(255,255,255,.7); font-size: 13px;">Show this code at the door.</p>`,
		),
		orgId: input.orgId,
	});

	await patchRegistration(input.orgId, registration.$id, {
		confirmationEmailSentAt: new Date().toISOString(),
	});

	return { sent: true };
}
