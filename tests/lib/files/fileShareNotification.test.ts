import { describe, expect, it } from "vitest";
import { sharedFileIdFromUrl } from "@/lib/files/fileShareNotification";

describe("sharedFileIdFromUrl", () => {
	it("reads the id from a relative shared-file path", () => {
		expect(sharedFileIdFromUrl("/shared/files/abc123")).toBe("abc123");
	});

	it("ignores query and hash", () => {
		expect(sharedFileIdFromUrl("/shared/files/abc123?x=1#y")).toBe("abc123");
	});

	it("returns null for non-preview URLs", () => {
		expect(sharedFileIdFromUrl("/tickets/abc123")).toBeNull();
		expect(sharedFileIdFromUrl("")).toBeNull();
	});
});
