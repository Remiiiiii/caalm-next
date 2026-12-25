import { GoogleGenerativeAI } from "@google/generative-ai";
import { Query } from "node-appwrite";
import { extractJsonObjectFromModelText } from "@/lib/ai/contractTypeSuggestionSchema";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { TICKET_SEVERITIES, type Ticket, type TicketSeverity } from "./ticket.types";
import { updateTicket } from "./ticket.repository";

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

function isSeverity(value: unknown): value is TicketSeverity {
	return (
		typeof value === "string" &&
		(TICKET_SEVERITIES as readonly string[]).includes(value)
	);
}

export type PrioritySuggestion = {
	priority: TicketSeverity;
	reason: string;
};

/**
 * Suggests a priority bucket purely from fields the submitter already gave
 * (severity/impact/urgency/lane/category/age) — no new data source, and the
 * result is written back as a hint, never used to reassign or re-triage.
 */
export async function suggestTicketPriority(
	ticket: Pick<
		Ticket,
		| "title"
		| "severity"
		| "impact"
		| "urgency"
		| "lane"
		| "category"
		| "submittedAt"
	>,
): Promise<PrioritySuggestion | null> {
	if (!apiKey) return null;

	const ageHours = Math.round(
		(Date.now() - new Date(ticket.submittedAt).getTime()) / 36e5,
	);

	const prompt = `You help triage a new, unassigned IT ticket. Based only on the fields below, return JSON only:
{"priority":"low"|"medium"|"high"|"critical","reason":"one short sentence"}

Title: ${ticket.title}
Lane: ${ticket.lane || "engineering"}
Category: ${ticket.category || "unspecified"}
Submitter-reported severity: ${ticket.severity}
Impact: ${ticket.impact || ticket.severity}
Urgency: ${ticket.urgency || ticket.severity}
Hours since submitted: ${ageHours}`;

	try {
		const result = await jsonModel.generateContent(prompt);
		const parsed = JSON.parse(
			extractJsonObjectFromModelText(result.response.text() || "{}"),
		);
		if (!isSeverity(parsed.priority) || typeof parsed.reason !== "string") {
			return null;
		}
		return { priority: parsed.priority, reason: parsed.reason.slice(0, 280) };
	} catch (error) {
		console.error("[SERVER] suggestTicketPriority failed:", error);
		return null;
	}
}

/**
 * Scores every OPEN, unassigned ticket that hasn't been scored yet.
 * Writes suggestedPriority + suggestedPriorityReason only — never touches
 * severity, assigneeCaalmUserId, or status.
 */
export async function suggestTicketPriorities(): Promise<{
	scanned: number;
	updated: number;
}> {
	const { tablesDB } = await createAdminClient();
	const databaseId = appwriteConfig.databaseId || "default-db";
	const tableId = appwriteConfig.ticketsCollectionId || "tickets";

	const { rows } = await tablesDB.listRows({
		databaseId,
		tableId,
		queries: [
			Query.equal("status", "OPEN"),
			Query.isNull("assigneeCaalmUserId"),
			Query.isNull("suggestedPriority"),
			Query.limit(100),
		],
	});

	let updated = 0;
	for (const row of rows as unknown as Ticket[]) {
		const suggestion = await suggestTicketPriority(row);
		if (!suggestion) continue;
		await updateTicket(row.$id, {
			suggestedPriority: suggestion.priority,
			suggestedPriorityReason: suggestion.reason,
		});
		updated += 1;
	}

	return { scanned: rows.length, updated };
}
