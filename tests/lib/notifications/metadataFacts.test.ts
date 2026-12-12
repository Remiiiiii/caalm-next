import { describe, expect, it } from "vitest";
import {
	approvalFactsFromMetadata,
	factsFromMetadata,
} from "@/lib/notifications/metadataFacts";

describe("factsFromMetadata", () => {
	it("returns null when there is no metadata", () => {
		expect(factsFromMetadata("info", undefined)).toBeNull();
		expect(factsFromMetadata("info", null)).toBeNull();
	});

	it("returns null for unparsable metadata", () => {
		expect(factsFromMetadata("info", "{not json")).toBeNull();
	});

	it("extracts task facts for info/task-assigned/task-completed", () => {
		const metadata = JSON.stringify({
			taskTitle: "Report Expiring Licenses",
			dueDate: "2026-07-30",
			assignedBy: "Victor Ramirez",
		});
		expect(factsFromMetadata("info", metadata)).toEqual([
			{ label: "Task", value: "Report Expiring Licenses" },
			{ label: "Due date", value: "2026-07-30" },
			{ label: "Assigned by", value: "Victor Ramirez" },
		]);
	});

	it("extracts file share facts with access and type", () => {
		const metadata = JSON.stringify({
			fileName: "Screenshot.png",
			fileType: "Image",
			fileSizeLabel: "120.5 KB",
			sharedByName: "Victor Ramirez",
			sharedBy: "u1",
			accessLabel: "Can view",
			department: "Executive",
			sharedOn: "2026-07-29",
		});
		expect(factsFromMetadata("file_shared", metadata)).toEqual([
			{ label: "File", value: "Screenshot.png" },
			{ label: "Type", value: "Image" },
			{ label: "Size", value: "120.5 KB" },
			{
				label: "Shared by",
				value: "Victor Ramirez",
				ownerId: "u1",
				ownerImageUrl: null,
			},
			{ label: "Access", value: "Can view" },
			{ label: "Department", value: "Executive" },
			{ label: "Shared on", value: "2026-07-29" },
		]);
	});

	it("extracts trial-expiry-warning facts for billing admins", () => {
		const metadata = JSON.stringify({
			organizationName: "Acme Co",
			daysRemaining: 7,
			trialEndsAt: "2026-04-17T00:00:00.000Z",
		});
		expect(factsFromMetadata("trial-expiry-warning", metadata)).toEqual([
			{ label: "Organization", value: "Acme Co" },
			{ label: "Days left", value: "7" },
			{ label: "Trial ends", value: "2026-04-17T00:00:00.000Z" },
			{
				label: "What happens next",
				value: "Paid features stop unless you choose a plan",
			},
		]);
	});

	it("extracts ai-usage-threshold facts with a usage progress bar and percentage", () => {
		const metadata = JSON.stringify({
			organizationName: "Acme Co",
			planLabel: "Growth $449/mo",
			used: 375,
			limit: 500,
			isTrial: false,
			renewsAt: "Dec 30, 2026",
		});
		expect(factsFromMetadata("ai-usage-threshold", metadata)).toEqual([
			{ label: "Organization", value: "Acme Co" },
			{ label: "Plan", value: "Growth $449/mo" },
			{
				label: "Usage",
				value: "375 of 500 AI extractions",
				progressCompleted: 375,
				progressTotal: 500,
				progressLabel: "75% used",
			},
			{ label: "Renews", value: "Dec 30, 2026" },
		]);
	});

	it("labels ai-usage-threshold renewal as Trial ends for trialing orgs", () => {
		const metadata = JSON.stringify({
			organizationName: "Acme Co",
			planLabel: "Growth Trial",
			used: 50,
			limit: 100,
			isTrial: true,
			renewsAt: "Dec 30, 2026",
		});
		const facts = factsFromMetadata("ai-usage-threshold", metadata);
		expect(facts).toContainEqual({
			label: "Trial ends",
			value: "Dec 30, 2026",
		});
	});

	it("extracts new user request facts for approvers", () => {
		const metadata = JSON.stringify({
			userFullName: "Jimmy Hendricks",
			userEmail: "jimmy@example.com",
			userId: "u2",
			department: "Administration",
			organization: "default_organization",
			requestedAccess: "CAALM account",
			requestStatus: "Pending review",
			requestedOn: "2026-08-11",
		});
		expect(factsFromMetadata("new-user-request", metadata)).toEqual([
			{
				label: "Name",
				value: "Jimmy Hendricks",
				ownerId: "u2",
				ownerImageUrl: null,
			},
			{ label: "Email", value: "jimmy@example.com" },
			{ label: "Department", value: "Administration" },
			{ label: "Organization", value: "default_organization" },
			{ label: "Requested access", value: "CAALM account" },
			{ label: "Status", value: "Pending review" },
			{ label: "Requested on", value: "2026-08-11" },
		]);
	});

	it("extracts meeting facts and combines start/end time", () => {
		const metadata = JSON.stringify({
			title: "Renewal review",
			date: "2026-08-05",
			startTime: "10:00",
			endTime: "10:30",
			organizerName: "Victor Ramirez",
		});
		expect(factsFromMetadata("meeting_invite", metadata)).toEqual([
			{ label: "Meeting", value: "Renewal review" },
			{ label: "Date", value: "2026-08-05" },
			{ label: "Time", value: "10:00 - 10:30" },
			{ label: "Organizer", value: "Victor Ramirez" },
		]);
	});

	it("extracts contract-deleted facts", () => {
		const metadata = JSON.stringify({
			documentName: "Test Grant Agreement",
			department: "Executive",
		});
		expect(factsFromMetadata("contract-deleted", metadata)).toEqual([
			{ label: "Contract", value: "Test Grant Agreement" },
			{ label: "Department", value: "Executive" },
		]);
	});

	it("extracts rich ticket facts for IT notifications", () => {
		const metadata = JSON.stringify({
			ticketId: "t1",
			ticketNumber: "TKT-2026-0004",
			severity: "low",
			status: "OPEN",
			category: "Hardware",
			department: "IT",
			lane: "help",
			submittedByName: "Victor Ramirez",
			submittedByUserId: "u1",
		});
		expect(factsFromMetadata("ticket-created", metadata)).toEqual([
			{ label: "Ticket", value: "TKT-2026-0004" },
			{ label: "Category", value: "Hardware" },
			{ label: "Department", value: "IT" },
			{ label: "Type", value: "Help" },
			{ label: "Priority", value: "low" },
			{ label: "Status", value: "OPEN" },
			{
				label: "Submitted by",
				value: "Victor Ramirez",
				ownerId: "u1",
			},
			{ label: "Assigned to", value: "Unassigned" },
		]);
	});

	it("returns null when nothing useful is present, even for a known type", () => {
		expect(factsFromMetadata("event_reminder", JSON.stringify({ escalation: true }))).toBeNull();
	});

	it("falls back to common keys for an unmapped type", () => {
		const metadata = JSON.stringify({ department: "Sales", dueDate: "2026-09-01" });
		expect(factsFromMetadata("something-unmapped", metadata)).toEqual([
			{ label: "Department", value: "Sales" },
			{ label: "Due date", value: "2026-09-01" },
		]);
	});
});

describe("approvalFactsFromMetadata", () => {
	it("returns [] with no metadata or no matching keys", () => {
		expect(approvalFactsFromMetadata(undefined)).toEqual([]);
		expect(approvalFactsFromMetadata(JSON.stringify({ contractId: "abc" }))).toEqual([]);
	});

	it("builds reassignment facts with department suffixes", () => {
		const metadata = JSON.stringify({
			reassignedByName: "Victor Ramirez",
			reassignedByDepartment: "Executive",
			assigneeNames: "Dana Lee",
			assigneeDepartments: "Legal",
			reassignReason: "Dana covers this vendor now",
			reassignedAt: "2026-07-29T16:06:56.702Z",
		});
		expect(approvalFactsFromMetadata(metadata)).toEqual([
			{ label: "Reassigned by", value: "Victor Ramirez (Executive)" },
			{ label: "Assigned to", value: "Dana Lee (Legal)" },
			{ label: "Reason", value: "Dana covers this vendor now" },
			{ label: "Date", value: "2026-07-29" },
		]);
	});

	it("builds activation facts", () => {
		const metadata = JSON.stringify({
			approvedByName: "Victor Ramirez",
			approvedByDepartment: "Executive",
			ownerName: "Dana Lee",
			ownerDepartment: "Legal",
			activatedAt: "2026-08-01T00:00:00.000Z",
		});
		expect(approvalFactsFromMetadata(metadata)).toEqual([
			{ label: "Approved by", value: "Victor Ramirez (Executive)" },
			{ label: "Owner", value: "Dana Lee (Legal)" },
			{ label: "Date", value: "2026-08-01" },
		]);
	});
});
