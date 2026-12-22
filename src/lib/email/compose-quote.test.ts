import { describe, expect, it } from "vitest";
import {
	formatOutlookSentLabel,
	formatQuotedSendText,
	gmailForwardBody,
	gmailQuotedReply,
	outlookForwardBody,
	outlookQuotedReply,
	parseComposeSender,
} from "./compose-quote";

const sample = {
	from: "Victor Ramirez <victorram1@hotmail.com>",
	to: "Victor Ramirez <ramirezv@caalmsolutions.onmicrosoft.com>",
	subject: "Email signature test",
	date: "2026-12-15T17:33:00.000Z",
	bodyText: "Hello team",
};

describe("outlookQuotedReply", () => {
	it("uses From / Sent / To / Subject like Outlook", () => {
		const out = outlookQuotedReply(sample);
		expect(out).toContain("From: Victor Ramirez <victorram1@hotmail.com>");
		expect(out).toContain("Sent: ");
		expect(out).toContain(
			"To: Victor Ramirez <ramirezv@caalmsolutions.onmicrosoft.com>",
		);
		expect(out).toContain("Subject: Email signature test");
		expect(out).toContain("Hello team");
		expect(out).not.toMatch(/^>/m);
	});
});

describe("gmailQuotedReply", () => {
	it("uses On … wrote: and > quotes", () => {
		const out = gmailQuotedReply(sample);
		expect(out).toMatch(/On .+ wrote:/);
		expect(out).toContain("> Hello team");
	});
});

describe("forward helpers", () => {
	it("outlook forward uses Sent", () => {
		expect(outlookForwardBody(sample)).toContain("Sent: ");
		expect(outlookForwardBody(sample)).not.toContain("Date: ");
	});

	it("gmail forward keeps Date banner", () => {
		expect(gmailForwardBody(sample)).toContain("---------- Forwarded message ---------");
		expect(gmailForwardBody(sample)).toContain("Date: ");
	});
});

describe("formatOutlookSentLabel", () => {
	it("returns empty for blank", () => {
		expect(formatOutlookSentLabel("")).toBe("");
		expect(formatOutlookSentLabel(undefined)).toBe("");
	});
});

describe("parseComposeSender", () => {
	it("splits Name <email>", () => {
		expect(
			parseComposeSender("Victor Ramirez <victorram1@hotmail.com>"),
		).toEqual({
			name: "Victor Ramirez",
			email: "victorram1@hotmail.com",
		});
	});
});

describe("formatQuotedSendText", () => {
	it("picks outlook reply vs gmail forward", () => {
		expect(formatQuotedSendText(sample, "outlook", "reply")).toContain(
			"Sent: ",
		);
		expect(formatQuotedSendText(sample, "gmail", "forward")).toContain(
			"---------- Forwarded message ---------",
		);
	});
});
