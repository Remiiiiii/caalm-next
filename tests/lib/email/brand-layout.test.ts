import { describe, expect, it } from "vitest";
import {
	formatEmailDateLabel,
	renderExpiryReminderEmail,
	renderVerificationEmail,
} from "@/lib/email/brand-layout";

describe("brand-layout emails", () => {
	it("formats expiry dates as Dec 23, 2026", () => {
		expect(formatEmailDateLabel("2026-12-23")).toBe("Dec 23, 2026");
		expect(formatEmailDateLabel("2026-12-23T00:00:00.000Z")).toBe(
			"Dec 23, 2026",
		);
	});

	it("renders OTP email with code and grid chrome", () => {
		const html = renderVerificationEmail({ firstName: "Victor", otp: "123456" });
		expect(html).toContain("VERIFICATION CODE");
		expect(html).toContain("123456");
		expect(html).toContain("Hello Victor");
		expect(html).toContain("CAALM Solutions");
		// Localhost APP_URL must not leak into remote-fetched assets
		expect(html).not.toContain("localhost");
		// Prefer inlined perspective JPG (prod URL currently 404s; clients cannot fetch localhost)
		expect(html).toContain("data:image/jpeg;base64,");
		expect(html).toContain("repeating-linear-gradient");
		expect(html).toContain("background-size: cover");
		// Data URI is only in CSS once (no duplicate Outlook background= attr)
		expect(html).not.toMatch(/background="data:image\/jpeg/);
		expect(html).toContain(
			"https://www.caalmsolutions.com/assets/images/logo.png",
		);
	});

	it("renders contract expiry reminder matching the countdown layout", () => {
		const html = renderExpiryReminderEmail({
			firstName: "Victor",
			entityKind: "contract",
			entityName: 'NIH SBIR Phase I - test lead',
			department: "Sales",
			daysUntil: 15,
			expiresAtLabel: "Dec 23, 2026",
			actionUrl: "/contracts/abc",
		});
		expect(html).toContain("Hello Victor");
		expect(html).toContain("DAYS UNTIL EXPIRY");
		expect(html).toContain(">15<");
		expect(html).toContain("CONTRACT");
		expect(html).toContain("DEPARTMENT");
		expect(html).toContain("Sales");
		expect(html).toContain("Dec 23, 2026");
		expect(html).toContain("Open contract");
		expect(html).toContain("adjust reminder schedules");
	});

	it("escapes entity names in expiry email HTML", () => {
		const html = renderExpiryReminderEmail({
			firstName: "A",
			entityKind: "license",
			entityName: `<script>x</script>`,
			daysUntil: 3,
			expiresAtLabel: "Jan 1, 2027",
			actionUrl: "/licenses/1",
		});
		expect(html).not.toContain("<script>");
		expect(html).toContain("&lt;script&gt;");
		expect(html).toContain("Open license");
	});
});
