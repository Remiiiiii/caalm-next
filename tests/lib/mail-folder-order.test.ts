import { describe, expect, it } from "vitest";
import {
	applyFolderOrder,
	mailFolderOrderStorageKey,
} from "@/lib/mail/folder-order";
import type { MailFolder } from "@/lib/mail/folders";

const sampleFolders: MailFolder[] = [
	{ id: "inbox", kind: "inbox", name: "Inbox" },
	{ id: "drafts", kind: "drafts", name: "Drafts" },
	{ id: "sentitems", kind: "sent", name: "Sent Items" },
	{ id: "deleteditems", kind: "deleted", name: "Trash" },
];

describe("mailFolderOrderStorageKey", () => {
	it("normalizes account email and includes provider", () => {
		expect(mailFolderOrderStorageKey("outlook", "  Jane@Example.COM ")).toBe(
			"caalm:mail-folder-order:outlook:jane@example.com",
		);
		expect(mailFolderOrderStorageKey("gmail")).toBe(
			"caalm:mail-folder-order:gmail:default",
		);
	});
});

describe("applyFolderOrder", () => {
	it("returns original order when saved order is empty", () => {
		expect(applyFolderOrder(sampleFolders, [])).toEqual(sampleFolders);
		expect(applyFolderOrder(sampleFolders, undefined)).toEqual(sampleFolders);
	});

	it("reorders known folders, skips deleted ids, and appends new folders", () => {
		const result = applyFolderOrder(sampleFolders, [
			"sentitems",
			"missing-id",
			"inbox",
			"sentitems",
		]);
		expect(result.map((f) => f.id)).toEqual([
			"sentitems",
			"inbox",
			"drafts",
			"deleteditems",
		]);
	});
});
