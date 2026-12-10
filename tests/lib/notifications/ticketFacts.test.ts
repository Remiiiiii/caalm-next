import { describe, expect, it } from "vitest";
import {
	buildTicketFacts,
	isTicketNotificationType,
	ticketFactsFromMetadata,
	ticketIdFromNotification,
	ticketNotificationMetadata,
} from "@/lib/notifications/ticketFacts";
import type { Ticket } from "@/lib/tickets/ticket.types";

function sampleTicket(overrides: Partial<Ticket> = {}): Ticket {
	return {
		$id: "ticket-1",
		ticketNumber: "TKT-2026-0004",
		title: "Laptop will not boot",
		description: "Black screen on power on",
		category: "Hardware",
		department: "IT",
		lane: "help",
		submittedByUserId: "user-1",
		submittedByName: "Victor Ramirez",
		submittedAt: "2026-08-19T22:12:00.000Z",
		severity: "low",
		status: "OPEN",
		orgId: "org-1",
		...overrides,
	};
}

describe("ticketIdFromNotification", () => {
	it("prefers entityId when entityType is ticket", () => {
		expect(
			ticketIdFromNotification({
				entityType: "ticket",
				entityId: "from-entity",
				metadata: JSON.stringify({ ticketId: "from-meta" }),
			}),
		).toBe("from-entity");
	});

	it("reads metadata.ticketId when entity fields are missing", () => {
		expect(
			ticketIdFromNotification({
				metadata: JSON.stringify({ ticketId: "from-meta" }),
			}),
		).toBe("from-meta");
	});
});

describe("isTicketNotificationType", () => {
	it("matches ticket-* keys", () => {
		expect(isTicketNotificationType("ticket-created")).toBe(true);
		expect(isTicketNotificationType("info")).toBe(false);
	});
});

describe("buildTicketFacts", () => {
	it("surfaces the core IT ticket fields", () => {
		expect(
			buildTicketFacts({
				ticket: sampleTicket(),
				submitterImageUrl: "https://example.com/a.jpg",
			}),
		).toEqual([
			{ label: "Ticket", value: "TKT-2026-0004" },
			{ label: "Category", value: "Hardware" },
			{ label: "Department", value: "IT" },
			{ label: "Type", value: "Help" },
			{ label: "Priority", value: "low" },
			{ label: "Status", value: "OPEN" },
			{
				label: "Submitted by",
				value: "Victor Ramirez",
				ownerId: "user-1",
				ownerImageUrl: "https://example.com/a.jpg",
			},
			{ label: "Assigned to", value: "Unassigned" },
		]);
	});

	it("includes assignee when present", () => {
		const facts = buildTicketFacts({
			ticket: sampleTicket({
				status: "ASSIGNED",
				assigneeCaalmUserId: "agent-1",
			}),
			assigneeName: "Dana Lee",
			assigneeImageUrl: null,
		});
		expect(facts).toContainEqual({
			label: "Assigned to",
			value: "Dana Lee",
			ownerId: "agent-1",
			ownerImageUrl: null,
		});
		expect(facts).toContainEqual({ label: "Status", value: "ASSIGNED" });
	});

	it("hides GitHub unless includeGithub is true", () => {
		const ticket = sampleTicket({
			githubIssueUrl: "https://github.com/org/repo/issues/1",
		});
		expect(
			buildTicketFacts({ ticket }).some((f) => f.label === "GitHub"),
		).toBe(false);
		expect(
			buildTicketFacts({ ticket, includeGithub: true }),
		).toContainEqual({
			label: "GitHub",
			value: "https://github.com/org/repo/issues/1",
		});
	});
});

describe("ticketFactsFromMetadata", () => {
	it("returns null without useful keys", () => {
		expect(ticketFactsFromMetadata(JSON.stringify({}))).toBeNull();
	});

	it("builds a snapshot from stamped metadata", () => {
		expect(
			ticketFactsFromMetadata(
				JSON.stringify(ticketNotificationMetadata(sampleTicket())),
			),
		).toEqual([
			{ label: "Ticket", value: "TKT-2026-0004" },
			{ label: "Category", value: "Hardware" },
			{ label: "Department", value: "IT" },
			{ label: "Type", value: "Help" },
			{ label: "Priority", value: "low" },
			{ label: "Status", value: "OPEN" },
			{
				label: "Submitted by",
				value: "Victor Ramirez",
				ownerId: "user-1",
			},
			{ label: "Assigned to", value: "Unassigned" },
		]);
	});

	it("includes GitHub from metadata only for IT viewers", () => {
		const raw = JSON.stringify({
			...ticketNotificationMetadata(sampleTicket()),
			githubUrl: "https://github.com/org/repo/issues/1",
		});
		expect(
			ticketFactsFromMetadata(raw)?.some((f) => f.label === "GitHub"),
		).toBe(false);
		expect(
			ticketFactsFromMetadata(raw, { includeGithub: true }),
		).toContainEqual({
			label: "GitHub",
			value: "https://github.com/org/repo/issues/1",
		});
	});
});
