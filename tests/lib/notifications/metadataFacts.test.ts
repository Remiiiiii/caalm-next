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

	it("extracts file facts", () => {
		const metadata = JSON.stringify({
			fileName: "Screenshot.png",
			sharedByName: "Victor Ramirez",
		});
		expect(factsFromMetadata("file_shared", metadata)).toEqual([
			{ label: "File", value: "Screenshot.png" },
			{ label: "Shared by", value: "Victor Ramirez" },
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
