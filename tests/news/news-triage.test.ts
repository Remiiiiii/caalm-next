import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/database/news-articles", () => ({
	listNewsArticles: vi.fn(),
	updateNewsArticle: vi.fn(),
}));

import {
	listNewsArticles,
	updateNewsArticle,
} from "@/lib/database/news-articles";
import {
	suggestNewsTriage,
	triagePendingNewsArticles,
} from "@/lib/news/ingest/triage";

describe("suggestNewsTriage", () => {
	// GOOGLE_API_KEY isn't set in the test environment, so this exercises the
	// real no-key fallback path rather than mocking the Gemini SDK.
	it("returns null without an API key instead of guessing", async () => {
		const result = await suggestNewsTriage({
			title: "Office closed Friday",
			excerpt: "",
			content: "",
			departments: [],
		});
		expect(result).toBeNull();
	});
});

describe("triagePendingNewsArticles", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("scans every pending_review article and skips ones with no suggestion", async () => {
		vi.mocked(listNewsArticles).mockResolvedValue({
			articles: [
				{
					$id: "a1",
					title: "x",
					content: "y",
					excerpt: "",
					departments: [],
					authorId: "system",
					type: "info",
					priority: "medium",
					status: "pending_review",
					$createdAt: "",
					$updatedAt: "",
				},
			],
			total: 1,
		});

		const result = await triagePendingNewsArticles();

		expect(listNewsArticles).toHaveBeenCalledWith(
			expect.objectContaining({ status: "pending_review" }),
		);
		expect(result).toEqual({ scanned: 1, updated: 0 });
		expect(updateNewsArticle).not.toHaveBeenCalled();
	});
});
