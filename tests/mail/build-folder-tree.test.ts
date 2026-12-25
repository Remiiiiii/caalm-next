import { describe, expect, it } from "vitest";
import {
	buildGmailFolderTree,
	buildOutlookFolderTree,
} from "@/lib/mail/build-folder-tree";

describe("buildOutlookFolderTree", () => {
	it("maps well-known Outlook folders and keeps custom folders separate", () => {
		const tree = buildOutlookFolderTree("user@example.com", [
			{
				id: "inbox-id",
				displayName: "Inbox",
				wellKnownName: "inbox",
			},
			{
				id: "sent-id",
				displayName: "Sent Items",
				wellKnownName: "sentitems",
			},
			{
				id: "custom-1",
				displayName: "Projects",
			},
		]);

		expect(tree.systemFolders.find((f) => f.kind === "inbox")?.id).toBe(
			"inbox",
		);
		expect(tree.systemFolders.find((f) => f.kind === "sent")?.name).toBe(
			"Sent Items",
		);
		expect(tree.customFolders).toEqual([
			{ id: "custom-1", kind: "custom", name: "Projects" },
		]);
	});

	it("maps Outlook subfolder parent ids to well-known system folder ids and keeps nested names", () => {
		const tree = buildOutlookFolderTree("user@example.com", [
			{ id: "AAMk-sent", displayName: "Sent Items", parentFolderId: "root" },
			{
				id: "AAMk-child",
				displayName: "Clients",
				parentFolderId: "AAMk-sent",
			},
			{
				id: "AAMk-sub-archive",
				displayName: "Archive",
				parentFolderId: "AAMk-child",
			},
			{ id: "AAMk-top", displayName: "Work", parentFolderId: "root" },
		]);

		expect(tree.customFolders).toEqual([
			{
				id: "AAMk-sub-archive",
				kind: "custom",
				name: "Archive",
				parentId: "AAMk-child",
			},
			{
				id: "AAMk-child",
				kind: "custom",
				name: "Clients",
				parentId: "sentitems",
			},
			{ id: "AAMk-top", kind: "custom", name: "Work", parentId: "root" },
		]);
	});

	it("renames Outlook Deleted Items to Trash and preserves totalItemCount", () => {
		const tree = buildOutlookFolderTree("user@example.com", [
			{
				id: "AAMk-inbox",
				displayName: "Inbox",
				parentFolderId: "root",
				totalItemCount: 14,
			},
			{
				id: "AAMk-deleted",
				displayName: "Deleted Items",
				parentFolderId: "root",
				totalItemCount: 3,
			},
			{
				id: "AAMk-custom",
				displayName: "Legal",
				parentFolderId: "root",
				totalItemCount: 7,
			},
		]);

		expect(tree.systemFolders.find((f) => f.kind === "inbox")?.itemCount).toBe(
			14,
		);
		expect(tree.systemFolders.find((f) => f.kind === "deleted")).toEqual({
			id: "deleteditems",
			kind: "deleted",
			name: "Trash",
			itemCount: 3,
		});
		expect(tree.customFolders).toEqual([
			{
				id: "AAMk-custom",
				kind: "custom",
				name: "Legal",
				parentId: "root",
				itemCount: 7,
			},
		]);
	});
});

describe("buildGmailFolderTree", () => {
	it("orders system labels and lists user labels as custom folders", () => {
		const tree = buildGmailFolderTree("user@gmail.com", [
			{ id: "INBOX", name: "INBOX", type: "system" },
			{ id: "SPAM", name: "Spam", type: "system" },
			{ id: "Label_1", name: "Invoices", type: "user" },
		]);

		expect(tree.systemFolders.map((f) => f.kind)).toContain("junk");
		expect(tree.systemFolders.map((f) => f.kind)).toContain("archive");
		expect(tree.systemFolders.find((f) => f.kind === "archive")?.id).toBe(
			"ARCHIVE",
		);
		expect(tree.customFolders[0]).toEqual({
			id: "Label_1",
			kind: "custom",
			name: "Invoices",
		});
	});

	it("nests slash-delimited Gmail labels under matching parent folders", () => {
		const tree = buildGmailFolderTree("user@gmail.com", [
			{ id: "INBOX", name: "INBOX", type: "system" },
			{ id: "Label_p", name: "Projects", type: "user" },
			{ id: "Label_c", name: "Projects/2026", type: "user" },
			{ id: "Label_s", name: "INBOX/Receipts", type: "user" },
			{ id: "Label_o", name: "Orphan/Sub", type: "user" },
		]);

		expect(tree.customFolders).toEqual([
			{ id: "Label_c", kind: "custom", name: "2026", parentId: "Label_p" },
			{ id: "Label_o", kind: "custom", name: "Orphan/Sub" },
			{ id: "Label_p", kind: "custom", name: "Projects" },
			{ id: "Label_s", kind: "custom", name: "Receipts", parentId: "INBOX" },
		]);
	});
});