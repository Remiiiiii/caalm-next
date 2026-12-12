import { describe, expect, it } from "vitest";
import {
	SHARED_FILE_DENIED_MESSAGE,
	SHARED_FILE_GONE_MESSAGE,
	messageForSharedFilePreviewStatus,
} from "@/lib/files/sharedFilePreviewMessages";
import { sharedFileIdFromUrl } from "@/lib/files/fileShareNotification";

describe("messageForSharedFilePreviewStatus", () => {
	it("maps missing files to a clear product message", () => {
		expect(messageForSharedFilePreviewStatus(404)).toBe(
			SHARED_FILE_GONE_MESSAGE,
		);
	});

	it("maps access denial clearly", () => {
		expect(messageForSharedFilePreviewStatus(403)).toBe(
			SHARED_FILE_DENIED_MESSAGE,
		);
	});

	it("falls back for unknown statuses", () => {
		expect(messageForSharedFilePreviewStatus(500)).toMatch(/couldn't open/i);
	});
});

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
