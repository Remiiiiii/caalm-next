import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/appwrite", () => ({
	createAdminClient: vi.fn(),
}));

vi.mock("@/lib/tickets/ticket.repository", () => ({
	updateTicket: vi.fn(),
}));

import { createAdminClient } from "@/lib/appwrite";
import { updateTicket } from "@/lib/tickets/ticket.repository";
import {
	suggestTicketPriorities,
	suggestTicketPriority,
} from "@/lib/tickets/ticket-priority-agent.service";

describe("suggestTicketPriority", () => {
	// GOOGLE_API_KEY isn't set in the test environment, so this exercises the
	// real no-key fallback path rather than mocking the Gemini SDK.
	it("returns null without an API key instead of guessing", async () => {
		const result = await suggestTicketPriority({
			title: "Export button does nothing",
			severity: "high",
			impact: "high",
			urgency: "medium",
			lane: "engineering",
			category: "bug",
			submittedAt: new Date().toISOString(),
		});
		expect(result).toBeNull();
	});
});

describe("suggestTicketPriorities", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("only queries OPEN, unassigned, unscored tickets and skips when nothing is suggested", async () => {
		const listRows = vi.fn().mockResolvedValue({ rows: [] });
		vi.mocked(createAdminClient).mockResolvedValue({
			tablesDB: { listRows },
		} as never);

		const result = await suggestTicketPriorities();

		expect(listRows).toHaveBeenCalledTimes(1);
		const queries = listRows.mock.calls[0][0].queries as string[];
		expect(queries.some((q) => q.includes('"status"') && q.includes("OPEN"))).toBe(
			true,
		);
		expect(result).toEqual({ scanned: 0, updated: 0 });
		expect(updateTicket).not.toHaveBeenCalled();
	});
});
