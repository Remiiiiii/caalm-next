import { describe, expect, it } from "vitest";
import { getDocsPage } from "@/lib/docs/load";
import {
	extractHeadings,
	parseMarkdown,
	stripMarkdown,
} from "@/lib/docs/markdown";
import { flattenDocsNav } from "@/lib/docs/navigation";
import { findMissingNpoShippedDocFiles } from "@/lib/docs/npo-shipped-docs";
import { searchDocs } from "@/lib/docs/search";
import { parseDocsVideo } from "@/lib/docs/video";

describe("docs markdown", () => {
	it("parses headings, lists, callouts, and tables", () => {
		const md = `# Title

Intro paragraph.

## Section One

- alpha
- beta

> [!TIP]
> Do the simple thing first.

| Key | Meaning |
|---|---|
| contracts.view | See contracts |
`;
		const blocks = parseMarkdown(md);
		expect(blocks.some((b) => b.type === "h1")).toBe(true);
		expect(blocks.some((b) => b.type === "h2")).toBe(true);
		expect(blocks.some((b) => b.type === "ul")).toBe(true);
		expect(blocks.some((b) => b.type === "callout")).toBe(true);
		expect(blocks.some((b) => b.type === "table")).toBe(true);
		expect(extractHeadings(md).map((h) => h.id)).toContain("section-one");
	});

	it("strips markdown for search text", () => {
		const text = stripMarkdown("**Hello** [world](/docs)\n\n```\ncode\n```");
		expect(text.toLowerCase()).toContain("hello");
		expect(text.toLowerCase()).toContain("world");
		expect(text).not.toContain("```");
	});

	it("strips markdown table pipes from search text", () => {
		const text = stripMarkdown(
			"Where to work\n\n| Screen | Path | Purpose |\n|---|---|---|\n| All Contracts | `/contracts` | Library |\n",
		);
		expect(text).toContain("Where to work");
		expect(text).toContain("All Contracts");
		expect(text).toContain("contracts");
		expect(text).not.toContain("|");
		expect(text).not.toContain("---");
	});
});

describe("docs video embeds", () => {
	const ok = {
		embed: "https://watchclueso.com/embed/twj9jyiks6cc0whn",
		poster: "/assets/video/docs/upload-contract-poster.webp",
		title: "How to upload a contract in CAALM",
		duration: "1:13",
	};

	it("parses a video fence as a code block tagged video", () => {
		const md = `\`\`\`video\n${JSON.stringify(ok)}\n\`\`\``;
		const [block] = parseMarkdown(md);
		expect(block).toMatchObject({ type: "code", lang: "video" });
		if (block.type !== "code") throw new Error("expected code block");
		expect(parseDocsVideo(block.code)).toEqual(ok);
	});

	it("rejects non-https, unknown hosts, bad posters and bad JSON", () => {
		expect(
			parseDocsVideo(
				JSON.stringify({ ...ok, embed: "http://watchclueso.com/embed/x" }),
			),
		).toBeNull();
		expect(
			parseDocsVideo(
				JSON.stringify({ ...ok, embed: "https://evil.example/embed/x" }),
			),
		).toBeNull();
		expect(
			parseDocsVideo(
				JSON.stringify({
					...ok,
					embed: "https://watchclueso.com.evil.example/x",
				}),
			),
		).toBeNull();
		expect(
			parseDocsVideo(
				JSON.stringify({ ...ok, poster: "https://evil.example/p.webp" }),
			),
		).toBeNull();
		expect(parseDocsVideo(JSON.stringify({ ...ok, title: " " }))).toBeNull();
		expect(parseDocsVideo("{not json")).toBeNull();
	});

	it("keeps the embed JSON out of search text", () => {
		const text = stripMarkdown(
			`Intro\n\n\`\`\`video\n${JSON.stringify(ok)}\n\`\`\``,
		);
		expect(text).toContain("Intro");
		expect(text).not.toContain("watchclueso");
	});

	it.each([
		"reference/contracts",
		"reference/licenses",
	])("ships %s with a valid embed", (slug) => {
		const page = getDocsPage(slug);
		expect(page).toBeTruthy();
		const fence = /```video\n([\s\S]*?)\n```/.exec(page?.markdown ?? "");
		expect(fence).toBeTruthy();
		expect(parseDocsVideo(fence?.[1] ?? "")).not.toBeNull();
	});
});

describe("docs search", () => {
	it("ranks title matches above body matches", () => {
		const hits = searchDocs(
			[
				{
					slug: "a",
					title: "Contracts",
					description: "Agreement records",
					section: "reference",
					text: "upload renew approve",
				},
				{
					slug: "b",
					title: "Calendar",
					description: "Events",
					section: "reference",
					text: "contracts can appear on calendars when dates are set",
				},
			],
			"contracts",
			5,
		);
		expect(hits[0]?.slug).toBe("a");
	});
});

describe("docs navigation", () => {
	it("has unique slugs for every page", () => {
		const slugs = flattenDocsNav().map((i) => i.slug);
		expect(new Set(slugs).size).toBe(slugs.length);
		expect(slugs.length).toBeGreaterThan(40);
	});

	it("loads a markdown file for every nav item", () => {
		for (const item of flattenDocsNav()) {
			expect(getDocsPage(item.slug)).not.toBeNull();
		}
	});

	it("documents every shipped NPO app route", () => {
		expect(findMissingNpoShippedDocFiles()).toEqual([]);
	});
});

describe("Ask CAALM troubleshooting docs", () => {
	const askItems = flattenDocsNav().filter((item) =>
		item.slug.startsWith("ask-caalm/"),
	);
	const knownSlugs = new Set(flattenDocsNav().map((item) => item.slug));

	it("lists the overview and six articles", () => {
		expect(askItems.map((item) => item.slug)).toEqual([
			"ask-caalm/troubleshooting",
			"ask-caalm/error-messages",
			"ask-caalm/wrong-answers",
			"ask-caalm/missing-actions",
			"ask-caalm/cant-find-records",
			"ask-caalm/forgets-context",
			"ask-caalm/report-bad-answer",
		]);
	});

	it("loads every article with its frontmatter", () => {
		for (const item of askItems) {
			const page = getDocsPage(item.slug);
			expect(page, item.slug).not.toBeNull();
			expect(page?.frontmatter.section).toBe("ask-caalm");
			expect(page?.frontmatter.description.length).toBeGreaterThan(0);
		}
	});

	it("only links to docs pages that exist", () => {
		for (const item of askItems) {
			const page = getDocsPage(item.slug);
			const links = [
				...(page?.markdown ?? "").matchAll(/\]\(\/docs\/([^)#]+)\)/g),
			].map((m) => m[1]);
			for (const slug of links) {
				expect(knownSlugs.has(slug), `${item.slug} → ${slug}`).toBe(true);
			}
		}
	});
});
