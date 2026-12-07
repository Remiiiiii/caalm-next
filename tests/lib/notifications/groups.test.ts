import { describe, expect, it } from "vitest";
import { knownTypeKeys, notificationGroupFor } from "@/lib/notifications/groups";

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
		expect(notificationGroupFor("system-update")).toBe("system");
		expect(notificationGroupFor("user-invited")).toBe("system");
		expect(notificationGroupFor("performance-metric")).toBe("system");
		expect(notificationGroupFor("calendar_shared")).toBe("system");
		expect(notificationGroupFor("info")).toBe("system");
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
});

describe("knownTypeKeys", () => {
	it("lists every type key that maps to a named group (everything but Other)", () => {
		const keys = knownTypeKeys();
		expect(keys).toContain("contract-expiry");
		expect(keys).toContain("info");
		expect(keys.length).toBeGreaterThan(10);
	});
});
