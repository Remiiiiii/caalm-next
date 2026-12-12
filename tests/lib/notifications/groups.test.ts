import { describe, expect, it } from "vitest";
import {
	knownTypeKeys,
	notificationGroupFor,
	notificationTypeLabel,
	typeKeysForGroup,
} from "@/lib/notifications/groups";

describe("notificationGroupFor", () => {
	it("maps every known type key to its group", () => {
		expect(notificationGroupFor("contract-expiry")).toBe("contracts");
		expect(notificationGroupFor("contract-renewal")).toBe("contracts");
		expect(notificationGroupFor("contract-deleted")).toBe("contracts");
		expect(notificationGroupFor("obligation-reminder")).toBe("contracts");
		expect(notificationGroupFor("license-expiry")).toBe("licenses");
		expect(notificationGroupFor("license-deleted")).toBe("licenses");
		expect(notificationGroupFor("audit-due")).toBe("audits");
		expect(notificationGroupFor("audit-upcoming")).toBe("audits");
		expect(notificationGroupFor("compliance-alert")).toBe("compliance");
		expect(notificationGroupFor("deadline-approaching")).toBe("compliance");
		expect(notificationGroupFor("task-assigned")).toBe("tasks");
		expect(notificationGroupFor("task-completed")).toBe("tasks");
		expect(notificationGroupFor("file-uploaded")).toBe("files");
		expect(notificationGroupFor("file_shared")).toBe("files");
		expect(notificationGroupFor("file-shared")).toBe("files");
		expect(notificationGroupFor("system-update")).toBe("system");
		expect(notificationGroupFor("user-invited")).toBe("system");
		expect(notificationGroupFor("performance-metric")).toBe("system");
		expect(notificationGroupFor("calendar_shared")).toBe("system");
	});

	it("falls back to Other for an unknown type so nothing disappears, and never into System", () => {
		expect(notificationGroupFor("something-nobody-made-yet")).toBe("other");
	});

	it("uses entityType to disambiguate the retired expiry type", () => {
		expect(notificationGroupFor("expiry", "contract")).toBe("contracts");
		expect(notificationGroupFor("expiry", "license")).toBe("licenses");
		expect(notificationGroupFor("expiry", "audit")).toBe("audits");
		expect(notificationGroupFor("expiry")).toBe("other");
		expect(notificationGroupFor("expiry", null)).toBe("other");
	});

	it("classifies ambiguous info rows by entityType", () => {
		expect(notificationGroupFor("info", "task")).toBe("tasks");
		expect(notificationGroupFor("info", "file")).toBe("files");
		expect(notificationGroupFor("info", "contract")).toBe("contracts");
		expect(notificationGroupFor("info")).toBe("system");
	});

	it("classifies ambiguous info rows by title when entityType is missing", () => {
		expect(
			notificationGroupFor("info", null, "Task assigned: Report Expiring Licenses"),
		).toBe("tasks");
		expect(
			notificationGroupFor("info", null, "Task status updated: Cleanup"),
		).toBe("tasks");
		expect(
			notificationGroupFor("info", null, "Document shared with you"),
		).toBe("files");
		expect(
			notificationGroupFor("info", null, "File shared with you"),
		).toBe("files");
	});
});

describe("notificationTypeLabel", () => {
	it("shows Task for legacy info task notifications instead of Info", () => {
		expect(
			notificationTypeLabel(
				"info",
				"task",
				"Task assigned: Report Expiring Licenses",
			),
		).toBe("Task");
		expect(
			notificationTypeLabel("info", null, "File shared with you"),
		).toBe("File");
	});
});

describe("knownTypeKeys", () => {
	it("lists every type key that maps to a named group (everything but Other)", () => {
		const keys = knownTypeKeys();
		expect(keys).toContain("contract-expiry");
		expect(keys).toContain("file_shared");
		expect(keys).toContain("info");
		expect(keys.length).toBeGreaterThan(10);
	});
});

describe("typeKeysForGroup", () => {
	it("includes file share variants under files and task keys under tasks", () => {
		expect(typeKeysForGroup("files")).toEqual(
			expect.arrayContaining(["file-uploaded", "file_shared", "file-shared"]),
		);
		expect(typeKeysForGroup("tasks")).toEqual(
			expect.arrayContaining(["task-assigned", "task-completed"]),
		);
	});
});
