import { describe, expect, it } from "vitest";
import {
	folderAcceptsMailDrop,
	moveRemovesFromCurrentFolder,
	parseMailMessageDragPayload,
	planGmailMove,
} from "@/lib/mail/move-to-folder";

describe("folderAcceptsMailDrop", () => {
	it("blocks drafts and sent", () => {
		expect(
			folderAcceptsMailDrop({ id: "DRAFT", kind: "drafts", name: "Drafts" }),
		).toBe(false);
		expect(
			folderAcceptsMailDrop({ id: "SENT", kind: "sent", name: "Sent" }),
		).toBe(false);
		expect(
			folderAcceptsMailDrop({ id: "label-1", kind: "custom", name: "Work" }),
		).toBe(true);
	});
});

describe("planGmailMove", () => {
	it("moves to a custom label by adding it and leaving inbox", () => {
		expect(
			planGmailMove(
				{ id: "Label_Work", kind: "custom" },
				{ id: "INBOX", kind: "inbox" },
			),
		).toEqual({
			type: "modify",
			addLabelIds: ["Label_Work"],
			removeLabelIds: ["INBOX"],
		});
	});

	it("uses trash for deleted", () => {
		expect(planGmailMove({ id: "TRASH", kind: "deleted" })).toEqual({
			type: "trash",
		});
	});
});

describe("moveRemovesFromCurrentFolder", () => {
	it("keeps current-folder rows when starring", () => {
		expect(
			moveRemovesFromCurrentFolder({ kind: "inbox" }, { kind: "starred" }),
		).toBe(false);
		expect(
			moveRemovesFromCurrentFolder({ kind: "custom" }, { kind: "starred" }),
		).toBe(false);
	});

	it("removes rows when moving to a custom folder", () => {
		expect(
			moveRemovesFromCurrentFolder({ kind: "inbox" }, { kind: "custom" }),
		).toBe(true);
	});
});

describe("parseMailMessageDragPayload", () => {
	it("reads messageIds arrays and legacy messageId", () => {
		expect(
			parseMailMessageDragPayload(
				JSON.stringify({ messageIds: ["a", "b"] }),
			),
		).toEqual({ messageIds: ["a", "b"] });
		expect(
			parseMailMessageDragPayload(JSON.stringify({ messageId: "solo" })),
		).toEqual({ messageIds: ["solo"] });
	});
});
