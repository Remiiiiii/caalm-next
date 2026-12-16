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
});