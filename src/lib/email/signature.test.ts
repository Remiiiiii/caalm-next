import { describe, expect, it } from "vitest";
import {
	extractOutlookSignatureFromHtml,
	outlookSignaturePresenceScore,
	stripQuotedHistoryHtml,
} from "./signature";

describe("extractOutlookSignatureFromHtml", () => {
	it("reads id=Signature before a quoted From header", () => {
		const html = `
			<div>Thanks</div>
			<div id="Signature"><b>Victor Ramirez</b><br>CAALM</div>
			<hr>
			<div><b>From:</b> someone@example.com</div>
		`;
		const sig = extractOutlookSignatureFromHtml(html);
		expect(sig).toContain("Victor Ramirez");
		expect(sig).toContain("CAALM");
		expect(sig).not.toContain("From:");
	});

	it("reads Classic Outlook _MailAutoSig anchor through quoted reply", () => {
		const html = `
			<div>Thanks for the update.</div>
			<a name="_MailAutoSig"></a>
			<div><b>Victor Ramirez</b><br>Founder, CAALM<br>
			<a href="mailto:victor@caalmsolutions.com">victor@caalmsolutions.com</a></div>
			<hr>
			<div><b>From:</b> someone@example.com<br>Sent: today</div>
		`;
		const sig = extractOutlookSignatureFromHtml(html);
		expect(sig).toContain("_MailAutoSig");
		expect(sig).toContain("Victor Ramirez");
		expect(sig).toContain("victor@caalmsolutions.com");
		expect(sig).not.toContain("someone@example.com");
	});

	it("reads OWA reply x_Signature id", () => {
		const html =
			'<div>Reply text</div><div id="x_Signature">Jane Doe<br>Ops</div>';
		const sig = extractOutlookSignatureFromHtml(html);
		expect(sig).toContain("Jane Doe");
		expect(sig).toContain("Ops");
	});

	it("falls back to trailing contact-like block without Signature id", () => {
		const html = `
			<div>Body line</div>
			<div>Victor Ramirez<br><a href="mailto:victor@example.com">victor@example.com</a></div>
		`;
		const sig = extractOutlookSignatureFromHtml(html);
		expect(sig).toContain("victor@example.com");
	});
});

describe("outlookSignaturePresenceScore", () => {
	it("scores Classic and OWA markers above plain bodies", () => {
		expect(
			outlookSignaturePresenceScore('<a name="_MailAutoSig"></a><div>x</div>'),
		).toBeGreaterThan(
			outlookSignaturePresenceScore("<div>Daily Compliance Briefing</div>"),
		);
		expect(
			outlookSignaturePresenceScore('<div id="Signature">x</div>'),
		).toBeGreaterThan(0);
	});
});

describe("stripQuotedHistoryHtml", () => {
	it("drops content after Outlook From header", () => {
		const html =
			'<div>sig</div><div><b>From:</b> a@b.com<br>Sent: today</div>';
		expect(stripQuotedHistoryHtml(html)).toContain("sig");
		expect(stripQuotedHistoryHtml(html)).not.toContain("a@b.com");
	});
});
