import { describe, expect, it } from "vitest";
import {
	buildMailboxSignatureHtml,
	formatUsPhoneDashes,
	mailboxSignatureFieldsSchema,
} from "./mailbox-signature-builder";

describe("mailbox-signature-builder", () => {
	it("formats US phone numbers with dashes", () => {
		expect(formatUsPhoneDashes("5555550100")).toBe("555-555-0100");
		expect(formatUsPhoneDashes("555555")).toBe("555-555");
		expect(formatUsPhoneDashes("555")).toBe("555");
	});

	it("requires name and a complete phone when phone is set", () => {
		expect(() => mailboxSignatureFieldsSchema.parse({ name: "" })).toThrow();
		expect(() =>
			mailboxSignatureFieldsSchema.parse({
				name: "Eleanor",
				phone: "555-555",
			}),
		).toThrow(/10-digit/i);
		const parsed = mailboxSignatureFieldsSchema.parse({
			name: "Eleanor Fitzgerald",
			phone: "555-555-0100",
			email: "",
		});
		expect(parsed.logoLayout).toBe("vertical");
		expect(parsed.phone).toBe("555-555-0100");
	});

	it("builds horizontal brand column with vertical divider and quote without top rule", () => {
		const fields = mailboxSignatureFieldsSchema.parse({
			name: "Eleanor Fitzgerald",
			position: "General Manager",
			phone: "555-555-0100",
			quote: "Ship it",
			includeOrgLogo: true,
			logoLayout: "horizontal",
		});
		const html = buildMailboxSignatureHtml(fields, {
			orgLogoUrl: "https://example.com/logo.png",
			orgName: "Fradel and Spies",
		});
		expect(html).toContain("logo.png");
		expect(html).toContain("border-left:2px solid");
		expect(html).toContain("font-weight:600");
		expect(html).toContain("Ship it");
		expect(html).not.toMatch(/Ship it[\s\S]*border-top:1px solid/);
	});

	it("omits brand column when logo toggle is off", () => {
		const fields = mailboxSignatureFieldsSchema.parse({
			name: "Eleanor Fitzgerald",
			includeOrgLogo: false,
			logoLayout: "horizontal",
		});
		const html = buildMailboxSignatureHtml(fields, {
			orgLogoUrl: "https://example.com/logo.png",
			orgName: "Fradel and Spies",
		});
		expect(html).not.toContain("logo.png");
		expect(html).not.toContain("border-left:2px solid");
	});
});
