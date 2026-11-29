import { describe, expect, it } from "vitest";
import { parseDocsFeedback } from "./feedback";

const slugs = new Set(["ask-caalm/wrong-answers", "learn/welcome"]);

describe("parseDocsFeedback", () => {
	it("accepts a known page and each reaction", () => {
		for (const reaction of ["no", "somewhat", "yes"]) {
			expect(
				parseDocsFeedback({ slug: "ask-caalm/wrong-answers", reaction }, slugs),
			).toEqual({
				ok: true,
				value: { slug: "ask-caalm/wrong-answers", reaction },
			});
		}
	});

	it("rejects an unknown page", () => {
		const result = parseDocsFeedback(
			{ slug: "ask-caalm/not-a-page", reaction: "yes" },
			slugs,
		);
		expect(result.ok).toBe(false);
	});

	it("rejects an unknown reaction or free text", () => {
		expect(
			parseDocsFeedback({ slug: "learn/welcome", reaction: "love it" }, slugs)
				.ok,
		).toBe(false);
		expect(
			parseDocsFeedback({ slug: "learn/welcome", reaction: 1 }, slugs).ok,
		).toBe(false);
	});

	it("rejects missing or malformed bodies", () => {
		expect(parseDocsFeedback(null, slugs).ok).toBe(false);
		expect(parseDocsFeedback("yes", slugs).ok).toBe(false);
		expect(parseDocsFeedback({}, slugs).ok).toBe(false);
	});

	it("ignores extra fields instead of storing them", () => {
		const result = parseDocsFeedback(
			{ slug: "learn/welcome", reaction: "no", comment: "<script>" },
			slugs,
		);
		expect(result).toEqual({
			ok: true,
			value: { slug: "learn/welcome", reaction: "no" },
		});
	});
});
