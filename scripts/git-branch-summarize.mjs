#!/usr/bin/env node
/**
 * Turn a long branch description into two short slugs:
 *   line 1: component or page
 *   line 2: what needs to be done
 *
 * Reads the whole description. Does not keep only the first few words.
 * Prints nothing secret. Exit 1 if Claude cannot summarize.
 */

import dotenv from "dotenv";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
dotenv.config({ path: path.join(ROOT, ".env.local"), quiet: true });

const RETIRED = new Set([
	"claude-sonnet-4-5",
	"claude-sonnet-4-5-20250929",
	"claude-sonnet-4-20250514",
]);

function modelId() {
	const configured = process.env.CLAUDE_SONNET_MODEL?.trim();
	if (!configured || RETIRED.has(configured)) return "claude-sonnet-5-5";
	return configured;
}

function slug(value) {
	return String(value ?? "")
		.toLowerCase()
		.replace(/[^a-z0-9.]+/g, "-")
		.replace(/--+/g, "-")
		.replace(/^-|-$/g, "");
}

function parseModelJson(text) {
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");
	if (start < 0 || end <= start) {
		throw new Error("no json object");
	}
	return JSON.parse(text.slice(start, end + 1));
}

const description = process.argv.slice(2).join(" ").trim();
if (!description) {
	console.error("git-branch-summarize: missing description");
	process.exit(1);
}

// Test hook: skip the network and reuse a canned pair.
if (process.env.BRANCH_AI_JSON) {
	const parsed = JSON.parse(process.env.BRANCH_AI_JSON);
	const component = slug(parsed.component);
	const task = slug(parsed.description);
	if (!component || !task) process.exit(1);
	process.stdout.write(`${component}\n${task}\n`);
	process.exit(0);
}

const apiKey = process.env.CLAUDE_API_KEY?.trim();
if (!apiKey) {
	console.error("git-branch-summarize: CLAUDE_API_KEY is not set");
	process.exit(1);
}

const prompt = `You name git branches from a developer's task description.

Read the WHOLE description. Do not copy the opening words. Do not paste the full sentence.

Return JSON only:
{"component":"<page-or-component>","description":"<short-task>"}

Rules:
- component: the page, file, or UI piece being changed. lowercase kebab-case. dots allowed (settings-roles.tsx).
- description: 3 to 6 words for the actual work, taken from the whole meaning. lowercase kebab-case.
- no prefix, no suffix, no extra keys, no markdown.

Description:
${description}`;

const response = await fetch("https://api.anthropic.com/v1/messages", {
	method: "POST",
	headers: {
		"content-type": "application/json",
		"x-api-key": apiKey,
		"anthropic-version": "2023-06-01",
	},
	body: JSON.stringify({
		model: modelId(),
		max_tokens: 120,
		messages: [{ role: "user", content: prompt }],
	}),
});

if (!response.ok) {
	console.error("git-branch-summarize: Claude request failed");
	process.exit(1);
}

const payload = await response.json();
const text = payload?.content?.find((block) => block.type === "text")?.text ?? "";

try {
	const parsed = parseModelJson(text);
	const component = slug(parsed.component);
	const task = slug(parsed.description);
	if (!component || !task) throw new Error("empty slug");
	process.stdout.write(`${component}\n${task}\n`);
} catch {
	console.error("git-branch-summarize: Claude returned an unusable summary");
	process.exit(1);
}
