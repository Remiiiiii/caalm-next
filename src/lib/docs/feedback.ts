/**
 * "Did this answer your question?" reactions on CAALM Docs articles.
 * Validation lives here (pure, unit-tested); the route only stores the result.
 */

export const DOCS_FEEDBACK_REACTIONS = ["no", "somewhat", "yes"] as const;

export type DocsFeedbackReaction = (typeof DOCS_FEEDBACK_REACTIONS)[number];

export type DocsFeedbackInput = {
	slug: string;
	reaction: DocsFeedbackReaction;
};

export type DocsFeedbackParseResult =
	| { ok: true; value: DocsFeedbackInput }
	| { ok: false; error: string };

function isReaction(value: unknown): value is DocsFeedbackReaction {
	return (
		typeof value === "string" &&
		(DOCS_FEEDBACK_REACTIONS as readonly string[]).includes(value)
	);
}

/**
 * Accepts only a known docs slug and one of the three reactions, so the
 * public endpoint can't be used to write arbitrary text into the audit log.
 */
export function parseDocsFeedback(
	body: unknown,
	knownSlugs: ReadonlySet<string>,
): DocsFeedbackParseResult {
	if (!body || typeof body !== "object") {
		return { ok: false, error: "Send a page and a reaction." };
	}
	const { slug, reaction } = body as Record<string, unknown>;
	if (typeof slug !== "string" || !knownSlugs.has(slug)) {
		return { ok: false, error: "That docs page doesn't exist." };
	}
	if (!isReaction(reaction)) {
		return { ok: false, error: "Pick no, somewhat, or yes." };
	}
	return { ok: true, value: { slug, reaction } };
}
