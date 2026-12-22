import type { Models } from "appwrite";
import FormData from "form-data";
import Mailgun from "mailgun.js";
import { recordThirdPartyUsage } from "@/lib/metering/third-party-usage.server";
import {
	brandButton,
	renderBrandedEmail,
	renderVerificationEmail,
} from "@/lib/email/brand-layout";
import { capitalizeRole } from "@/lib/utils";

interface EmailOptions {
	to: string | string[];
	subject: string;
	text?: string;
	html?: string;
	from?: string;
	/** Org to attribute this send's cost to; defaults when the caller has none. */
	orgId?: string;
}

interface MailgunServiceProps {
	user?:
		| (Models.User<Models.Preferences> & {
				accountId?: string;
				fullName?: string;
		  })
		| null;
	fullName?: string;
}

class MailgunService {
	private mg: any | null = null;
	private domain: string;

	constructor() {
		// Use your actual domain or sandbox domain
		this.domain = process.env.MAILGUN_DOMAIN || "caalmsolutions.com";
	}

	private getClient() {
		// Lazy-load the client only when needed and if API key is available
		if (!this.mg) {
			const apiKey = process.env.MAILGUN_API_KEY;
			if (!apiKey) {
				throw new Error(
					"MAILGUN_API_KEY environment variable is not set. Cannot send emails.",
				);
			}

			const mailgun = new Mailgun(FormData);
			this.mg = mailgun.client({
				username: "api",
				key: apiKey,
				// For EU domains, uncomment and modify the URL:
				// url: 'https://api.eu.mailgun.net'
			});
		}
		return this.mg;
	}

	async sendEmail(options: EmailOptions) {
		try {
			const { to, subject, text, html, from, orgId } = options;

			const { isDemoMode } = await import("@/lib/config/demo-mode");
			if (isDemoMode()) {
				console.log("[demo] Mailgun no-op:", {
					to,
					subject,
				});
				return { success: true, data: { id: "demo-noop" } };
			}

			// Prefer an explicitly configured sender. Fall back to postmaster@
			// (Mailgun’s default authorized address for the domain) — noreply@
			// is often not verified and gets queued then dropped.
			const fromAddress =
				from ||
				process.env.MAILGUN_FROM ||
				`CAALM Solutions <postmaster@${this.domain}>`;

			const client = this.getClient();
			const data = await client.messages.create(this.domain, {
				from: fromAddress,
				to: Array.isArray(to) ? to : [to],
				subject,
				text,
				html,
			});

			console.log("Email sent successfully:", data);
			void recordThirdPartyUsage(orgId || "default_organization", "mailgun", 1);
			return { success: true, data };
		} catch (error) {
			console.error("Mailgun error:", error);
			throw new Error(
				`Failed to send email: ${
					error instanceof Error ? error.message : "Unknown error"
				}`,
			);
		}
	}

	async sendOTPEmail(email: string, otp: string, user: MailgunServiceProps) {
		const subject = "Your CAALM Solutions Verification Code";
		const fullName = user?.fullName || "User";
		const firstName = fullName.split(" ")[0];
		const text = `Hello ${firstName},\n\nYour verification code is: ${otp}\n\nThis code will expire in 5 minutes.\n\nIf you didn't request this code, please ignore this email.\n\nBest regards,\nCAALM Solutions Team`;

		const html = renderVerificationEmail({ firstName, otp });

		return this.sendEmail({
			to: email,
			subject,
			text,
			html,
		});
	}

	async sendWelcomeEmail(email: string, user: MailgunServiceProps) {
		const subject = "Welcome to CAALM Solutions!";
		const fullName = user?.fullName || "User";
		const firstName = fullName.split(" ")[0];
		const text = `Hello ${firstName},\n\nWelcome to CAALM Solutions! Your account has been successfully created.\n\nYou can now access all our features and start managing your contracts and documents.\n\nIf you have any questions, please don't hesitate to contact our support team.\n\nBest regards,\nCAALM Solutions Team`;

		const html = renderBrandedEmail(
			`Hello ${firstName},`,
			`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">Welcome to CAALM Solutions! Your account has been successfully created.</p>
      <p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">You can now access all our features and start managing your contracts and documents.</p>
      <p style="margin: 0; color: rgba(255,255,255,.7); font-size: 14px; line-height: 1.55;">If you have any questions, please don't hesitate to contact our support team.</p>`,
		);

		return this.sendEmail({
			to: email,
			subject,
			text,
			html,
		});
	}

	async sendAccountRequestConfirmation(email: string, fullName: string) {
		const subject = "Account Request Received - CAALM Solutions";
		const text = `Hello ${fullName},\n\nThank you for signing up with CAALM Solutions! Your account request has been received and is currently under review.\n\nOur team will review your request and send you an invitation link to complete your account setup within 24-48 hours.\n\nYou will receive an email with your invitation link once your request has been approved.\n\nIf you have any questions, please don't hesitate to contact our support team.\n\nBest regards,\nCAALM Solutions Team`;

		const html = renderBrandedEmail(
			`Hello ${fullName},`,
			`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">Thank you for signing up with CAALM Solutions! Your account request has been received and is currently under review.</p>
      <div style="background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 16px 18px; margin: 16px 0;">
        <p style="color: #ffffff; font-size: 14px; margin: 0;"><strong>What happens next?</strong></p>
        <ul style="color: rgba(255,255,255,.85); font-size: 14px; margin: 10px 0 0 0; padding-left: 20px;">
          <li>Our team will review your request</li>
          <li>You'll receive an invitation link within 24-48 hours</li>
          <li>Click the link to complete your account setup</li>
        </ul>
      </div>
      <p style="margin: 0; color: rgba(255,255,255,.7); font-size: 14px; line-height: 1.55;">If you have any questions, please don't hesitate to contact our support team.</p>`,
		);

		return this.sendEmail({
			to: email,
			subject,
			text,
			html,
		});
	}

	async sendNewUserRequestAdminAlert(
		adminEmail: string,
		userFullName: string,
		userEmail: string,
	) {
		const subject = `New user request: ${userFullName}`;
		const text = `A new user has requested access to CAALM Solutions.\n\nName: ${userFullName}\nEmail: ${userEmail}\n\nReview and invite them from your dashboard when ready.\n\nCAALM Solutions`;
		const html = renderBrandedEmail(
			"New User Request",
			`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">A new user has requested access to CAALM Solutions.</p>
      <div style="background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 16px 18px; margin: 16px 0;">
        <p style="color: #ffffff; margin: 0;"><strong>Name:</strong> ${userFullName}</p>
        <p style="color: #ffffff; margin: 8px 0 0 0;"><strong>Email:</strong> ${userEmail}</p>
      </div>
      <p style="margin: 0; color: rgba(255,255,255,.7); font-size: 14px;">Review and invite them from your dashboard when ready.</p>`,
		);

		return this.sendEmail({
			to: adminEmail,
			subject,
			text,
			html,
		});
	}

	async sendInvitationEmail(
		email: string,
		fullName: string,
		inviteLink: string,
		role: string,
		department: string,
	) {
		const capitalizedRole = capitalizeRole(role);
		const subject = "You're invited to join CAALM Solutions";
		const text = `Hello ${fullName},\n\nYou have been invited to join CAALM Solutions as a ${capitalizedRole} in the ${department} department.\n\nClick the link below to accept your invitation and complete your account setup:\n\n${inviteLink}\n\nThis invitation will expire in 7 days.\n\nIf you have any questions, please don't hesitate to contact our support team.\n\nBest regards,\nCAALM Solutions Team`;

		const html = renderBrandedEmail(
			`Hello ${fullName},`,
			`<p style="margin: 0 0 8px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">You have been invited to join CAALM Solutions as a <strong style="color:#ffffff;">${capitalizedRole}</strong> in the <strong style="color:#ffffff;">${department}</strong> department.</p>
      ${brandButton(inviteLink, "Accept Invitation")}
      <div style="background: rgba(255,193,7,.12); border: 1px solid rgba(255,193,7,.35); border-radius: 14px; padding: 14px 16px; margin: 8px 0 16px 0;">
        <p style="color: #ffe08a; font-size: 14px; margin: 0;"><strong>Important:</strong> This invitation will expire in 7 days.</p>
      </div>
      <p style="margin: 0 0 8px 0; color: rgba(255,255,255,.7); font-size: 13px;">If the button doesn't work, copy and paste this link into your browser:</p>
      <p style="color: #0BC7D4; font-size: 12px; word-break: break-all; background: rgba(255,255,255,.08); padding: 10px; border-radius: 8px; margin: 0 0 14px 0;">${inviteLink}</p>
      <p style="margin: 0; color: rgba(255,255,255,.7); font-size: 14px;">If you have any questions, please don't hesitate to contact our support team.</p>`,
		);

		return this.sendEmail({
			to: email,
			subject,
			text,
			html,
		});
	}

	async sendComingSoonConfirmation(email: string) {
		const subject = "Welcome to CAALM Solutions - Early Access Confirmed";
		const text = `Thank you for your interest in CAALM Solutions!\n\nWe've added you to our early access list. You'll be among the first to know when we launch our AI-powered contract management platform.\n\nWhat to expect:\n- Early access to the platform\n- Exclusive launch updates\n- Priority support during beta\n\nWe're excited to have you on board!\n\nBest regards,\nCAALM Solutions Team`;

		const html = renderBrandedEmail(
			"Thank you for your interest!",
			`<p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">We've added you to our early access list. You'll be among the first to know when we launch our AI-powered contract management platform.</p>
      <div style="background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 16px 18px; margin: 16px 0;">
        <p style="color: #ffffff; font-size: 14px; margin: 0;"><strong>What to expect:</strong></p>
        <ul style="color: rgba(255,255,255,.85); font-size: 14px; margin: 10px 0 0 0; padding-left: 20px;">
          <li>Early access to the platform</li>
          <li>Exclusive launch updates</li>
          <li>Priority support during beta</li>
        </ul>
      </div>
      <p style="margin: 0; color: rgba(255,255,255,.9); font-size: 15px;">We're excited to have you on board!</p>`,
		);

		return this.sendEmail({
			to: email,
			subject,
			text,
			html,
		});
	}

	async notifyTeamOfNewSignup(email: string) {
		const subject = "New Coming Soon Signup - CAALM Solutions";
		const text = `New early access signup received:\n\nEmail: ${email}\nTimestamp: ${new Date().toISOString()}\n\nThis person has expressed interest in our platform and should be added to the early access list.`;

		const html = renderBrandedEmail(
			"Signup Details",
			`<p style="margin: 0 0 10px 0; color: rgba(255,255,255,.9); font-size: 15px;"><strong>Email:</strong> ${email}</p>
      <p style="margin: 0 0 14px 0; color: rgba(255,255,255,.9); font-size: 15px;"><strong>Timestamp:</strong> ${new Date().toLocaleString()}</p>
      <p style="margin: 0; color: rgba(255,255,255,.7); font-size: 14px;">This person has expressed interest in our platform and should be added to the early access list.</p>`,
		);

		// Send to support email
		return this.sendEmail({
			to: "support@caalmsolutions.com",
			subject,
			text,
			html,
		});
	}
}

// Export a singleton instance
export const mailgunService = new MailgunService();
export default mailgunService;
