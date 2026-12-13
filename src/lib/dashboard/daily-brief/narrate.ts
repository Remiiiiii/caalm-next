import Anthropic from "@anthropic-ai/sdk";
import { extractJsonObjectFromModelText } from "@/lib/ai/contractTypeSuggestionSchema";
import { claudeModel } from "@/lib/assistant/claudeChat";
import { dailyBriefNarrationSchema, dailyBriefSummarySchema } from "./schema";
import type { DailyBriefPriority } from "./types";

function getClient(): Anthropic | null {
	const apiKey = process.env.CLAUDE_API_KEY;
	if (!apiKey) return null;
	return new Anthropic({ apiKey });
}

export interface NarrateDeps {
	/** Injected in tests; defaults to a real one-shot Claude call. */
	generate?: (args: {
		system: string;
		user: string;
		maxTokens: number;
	}) => Promise<string>;
}

async function defaultGenerate(args: {
	system: string;
	user: string;
	maxTokens: number;
}): Promise<string> {
	const client = getClient();
	if (!client) throw new Error("CLAUDE_API_KEY is not configured");
	const response = await client.messages.create({
		model: claudeModel(),
		max_tokens: args.maxTokens,
		system: args.system,
		messages: [{ role: "user", content: args.user }],
	});
	return response.content
		.filter((block): block is Anthropic.TextBlock => block.type === "text")
		.map((block) => block.text)
		.join("");
}

function factsFor(priority: DailyBriefPriority): Record<string, unknown> {
	return {
		id: priority.id,
		title: priority.title,
		scope: priority.scope,
		deadline: priority.deadlineLabel,
		owner: priority.assignee,
		financialImpact: priority.financialImpact,
		entities: priority.entities.map((e) => e.label),
	};
}

const NARRATION_SYSTEM = `You write the "why it matters" / "what this means" copy for an admin's daily compliance briefing, one short entry per item you are given.

Rules:
- Use ONLY the facts given for each item. Never invent a name, a dollar figure, a date, or a reason not present in the facts.
- Never use vague group language ("the two oldest items", "some accounts") — refer to the item by the title you were given.
- "why": one sentence, concrete, plain English.
- "whatThisMeans": 1-3 short bullets.
- "actionLabels": 0-2 short, concrete button labels for what the viewer could click to move this forward (e.g. "Remind {owner}", "Assign owner"). Use the owner's name from the facts if one is given; otherwise never invent a name.

Respond with ONLY a single JSON object (no markdown fences, no prose before or after), exactly:
{"items":[{"id":"...","why":"...","whatThisMeans":["..."],"actionLabels":["..."]}]}`;

/**
 * Replaces the deterministic `why` / `whatThisMeans` / action labels on each
 * OPEN priority with a Claude-written version, constrained to the same facts
 * `build-priorities.ts` already computed. Resolved items are left untouched —
 * there's nothing left to suggest. Falls back to the deterministic copy
 * untouched when no API key is configured or the call fails; this is an
 * enhancement, never a hard dependency for the brief to render.
 */
export async function narrateDailyBriefPriorities(
	priorities: DailyBriefPriority[],
	deps: NarrateDeps = {},
): Promise<DailyBriefPriority[]> {
	const generate = deps.generate ?? defaultGenerate;
	const open = priorities.filter((p) => p.status === "OPEN");
	if (open.length === 0) return priorities;

	if (!deps.generate && !process.env.CLAUDE_API_KEY) {
		return priorities;
	}

	const userPrompt = JSON.stringify({ items: open.map(factsFor) });

	let raw: string;
	try {
		raw = await generate({
			system: NARRATION_SYSTEM,
			user: userPrompt,
			maxTokens: 1024,
		});
	} catch (error) {
		console.error(
			"[SERVER] narrateDailyBriefPriorities: generate failed",
			error,
		);
		return priorities;
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(extractJsonObjectFromModelText(raw));
	} catch (error) {
		console.error(
			"[SERVER] narrateDailyBriefPriorities: parse failed",
			raw.slice(0, 500),
			error,
		);
		return priorities;
	}

	const result = dailyBriefNarrationSchema.safeParse(parsed);
	if (!result.success) {
		console.error(
			"[SERVER] narrateDailyBriefPriorities: schema mismatch",
			result.error.message,
		);
		return priorities;
	}

	const byId = new Map(result.data.items.map((item) => [item.id, item]));
	return priorities.map((priority) => {
		const narration = byId.get(priority.id);
		if (!narration) return priority;
		return {
			...priority,
			why: narration.why,
			whatThisMeans: narration.whatThisMeans,
			actions:
				narration.actionLabels.length > 0
					? narration.actionLabels.map((label, index) => ({
							id: `${priority.id}-action-${index}`,
							label,
							kind: "navigate" as const,
							href: priority.entities[0]?.href,
						}))
					: priority.actions,
		};
	});
}

const SUMMARY_SYSTEM = `You write the one-sentence headline for an admin's daily compliance briefing banner, from a list of today's open priorities already given to you.

Rules:
- Use ONLY the titles, deadlines and counts given. Never invent a number, name or reason not present in the input.
- One sentence, plain English, no markdown.

Respond with ONLY a single JSON object (no markdown fences, no prose before or after), exactly:
{"summary":"..."}`;

/** Same fallback behavior as narrateDailyBriefPriorities: never throws. */
export async function summarizeDailyBrief(
	priorities: DailyBriefPriority[],
	fallback: string,
	deps: NarrateDeps = {},
): Promise<string> {
	const generate = deps.generate ?? defaultGenerate;
	if (priorities.length === 0) return fallback;
	if (!deps.generate && !process.env.CLAUDE_API_KEY) return fallback;

	const userPrompt = JSON.stringify({
		items: priorities.map((p) => ({
			title: p.title,
			scope: p.scope,
			deadline: p.deadlineLabel,
			status: p.status,
		})),
	});

	try {
		const raw = await generate({
			system: SUMMARY_SYSTEM,
			user: userPrompt,
			maxTokens: 256,
		});
		const parsed = JSON.parse(extractJsonObjectFromModelText(raw));
		const result = dailyBriefSummarySchema.safeParse(parsed);
		return result.success ? result.data.summary : fallback;
	} catch (error) {
		console.error("[SERVER] summarizeDailyBrief failed", error);
		return fallback;
	}
}
