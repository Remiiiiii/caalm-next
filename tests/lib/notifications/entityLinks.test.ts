import { describe, expect, it } from "vitest";
import {
	notificationHrefFor,
	primaryActionLabelFor,
} from "@/lib/notifications/entityLinks";

describe("notificationHrefFor", () => {
	it("builds a deep link for every known entity type", () => {
		expect(notificationHrefFor("contract", "abc")).toBe(
			"/contracts/abc/details",
		);
		expect(notificationHrefFor("license", "abc")).toBe(
			"/licenses/abc/details",
		);
		expect(notificationHrefFor("audit", "abc")).toBe("/audits/abc");
		expect(notificationHrefFor("task", "abc")).toBe("/tasks/abc");
		expect(notificationHrefFor("ticket", "abc")).toBe(
			"/dashboard/it/tickets/abc",
		);
		expect(notificationHrefFor("file", "abc")).toBe("/files/abc");
		expect(notificationHrefFor("finding", "abc")).toBe(
			"/audit/findings/abc",
		);
	});

	it("returns null when either id is missing or the type is unknown", () => {
		expect(notificationHrefFor(undefined, "abc")).toBeNull();
		expect(notificationHrefFor("contract", undefined)).toBeNull();
		expect(notificationHrefFor("not-a-type", "abc")).toBeNull();
	});
});

describe("primaryActionLabelFor", () => {
	it("labels known types and falls back to View otherwise", () => {
		expect(primaryActionLabelFor("contract")).toBe("Open contract");
		expect(primaryActionLabelFor("finding")).toBe("Open finding");
		expect(primaryActionLabelFor(undefined)).toBe("View");
		expect(primaryActionLabelFor("not-a-type")).toBe("View");
	});
});
