import { GoogleGenerativeAI } from "@google/generative-ai";
import { extractJsonObjectFromModelText } from "@/lib/ai/contractTypeSuggestionSchema";
import {
	listNewsArticles,
	updateNewsArticle,
	type NewsArticle,
} from "@/lib/database/news-articles";

const apiKey = process.env.GOOGLE_API_KEY || "";
const genAI = new GoogleGenerativeAI(apiKey);
const jsonModel = genAI.getGenerativeModel({
	model: "gemini-3.5-flash-lite",
	generationConfig: {
		responseMimeType: "application/json",
		temperature: 0.2,
		maxOutputTokens: 256,
	},
});

const PRIORITIES = ["low", "medium", "high"] as const;
type Priority = (typeof PRIORITIES)[number];

function isPriority(value: unknown): value is Priority {
	return typeof value === "string" && PRIORITIES.includes(value as Priority);
}

export type TriageSuggestion = {
	priority: Priority;
	departments?: string[];
};

/**
 * Scores one pending-review article's real urgency from its own text,
 * instead of the "medium" every article is ingested with.
 */
export async function suggestNewsTriage(
	article: Pick<NewsArticle, "title" | "excerpt" | "content" | "departments">,
): Promise<TriageSuggestion | null> {
	if (!apiKey) return null;

	const prompt = `You triage incoming news/announcement items for an internal company feed.
Given this item, return JSON only: {"priority":"low"|"medium"|"high","departments":["..."]}
- priority: how urgently staff should see this (high = time-sensitive or compliance/safety relevant; low = routine/FYI).
- departments: only include if you can tell which existing departments it's most relevant to; otherwise omit the key. Known departments: ${JSON.stringify((article.departments || []).length ? article.departments : ["general"])}.

Title: ${article.title}
Excerpt: ${article.excerpt || ""}
Content: ${(article.content || "").slice(0, 4000)}`;

	try {
		const result = await jsonModel.generateContent(prompt);
		const parsed = JSON.parse(
			extractJsonObjectFromModelText(result.response.text() || "{}"),
		);
		if (!isPriority(parsed.priority)) return null;
		return {
			priority: parsed.priority,
			departments: Array.isArray(parsed.departments)
				? parsed.departments.filter((d: unknown) => typeof d === "string")
				: undefined,
		};
	} catch (error) {
		console.error("[SERVER] suggestNewsTriage failed:", error);
		return null;
	}
}

/**
 * Re-scores every pending_review article's priority on each run.
 * shortcut: no "already triaged" marker, so this re-scores the same items every
 * run until a human reviews them out of pending_review; upgrade to an
 * aiTriagedAt field if the review queue grows large enough for that to matter.
 */
export async function triagePendingNewsArticles(): Promise<{
	scanned: number;
	updated: number;
}> {
	const { articles } = await listNewsArticles({
		status: "pending_review",
		limit: 100,
	});

	let updated = 0;
	for (const article of articles) {
		const suggestion = await suggestNewsTriage(article);
		if (!suggestion) continue;
		await updateNewsArticle(article.$id, {
			priority: suggestion.priority,
			// Only hand back a department guess when the article didn't already have one.
			...(suggestion.departments?.length && !article.departments?.length
				? { departments: suggestion.departments }
				: {}),
		});
		updated += 1;
	}

	return { scanned: articles.length, updated };
}
