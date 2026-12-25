import { describe, expect, it } from "vitest";
import {
	combineBodyWithSignature,
	escapeHtml,
	extractOutlookSignatureFromHtml,
	htmlToPlainText,
	plainTextToHtml,
	sanitizeSignatureHtml,
	stripDataUrlImages,
} from "@/lib/email/signature";

describe("email signature helpers", () => {
	it("escapes HTML and formats paragraphs", () => {
		expect(escapeHtml(`a <b> & "c"`)).toBe("a &lt;b&gt; &amp; &quot;c&quot;");
		const html = plainTextToHtml("Hi\nThere");
		expect(html).toContain("<p");
		expect(html).toContain("Hi");
		expect(html).toContain("There");
	});

	it("formats bullet lines as a real HTML list", () => {
		const html = plainTextToHtml("Items:\n• One\n• Two");
		expect(html).toContain("<ul");
		expect(html).toContain("<li");
		expect(htmlToPlainText(html)).toContain("• One");
		expect(htmlToPlainText(html)).not.toMatch(/One•/);
	});

	it("combines plain body with signature as HTML", () => {
		const result = combineBodyWithSignature("Hello", "<div>Sig <img src=\"x.png\"></div>");
		expect(result.contentType).toBe("html");
		expect(result.body).toContain("Hello");
		expect(result.body).toContain("Sig");
		expect(result.body).toContain("<img");
	});

	it("still returns HTML when there is no signature", () => {
		const result = combineBodyWithSignature("Hello", null);
		expect(result.contentType).toBe("html");
		expect(result.body).toContain("Hello");
		expect(result.body).toContain("<p");
	});

	it("strips data-URL images from signatures used on send", () => {
		const html =
			'<div>Sig <img src="data:image/png;base64,abc123" alt="x"></div>';
		expect(stripDataUrlImages(html)).toBe('<div>Sig </div>');
		const combined = combineBodyWithSignature("Hi", html);
		expect(combined.body).not.toContain("data:image");
		expect(combined.body).toContain("Sig");
	});

	it("strips script tags from signature HTML", () => {
		expect(
			sanitizeSignatureHtml('<div>Hi</div><script>alert(1)</script>'),
		).toBe("<div>Hi</div>");
	});

	it("extracts Outlook #Signature and inlines cid images", () => {
		const html = `
			<div>Body</div>
			<div id="Signature">Thanks<br><img src="cid:logo@cid" alt="Logo"></div>
		`;
		const signature = extractOutlookSignatureFromHtml(html, [
			{
				contentId: "logo@cid",
				contentBytes: "abc123",
				contentType: "image/png",
			},
		]);
		expect(signature).toContain('id="Signature"');
		expect(signature).toContain("data:image/png;base64,abc123");
		expect(signature).not.toContain("cid:");
	});
});
