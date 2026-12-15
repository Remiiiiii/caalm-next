import { describe, expect, it } from "vitest";
import {
	deleteMailboxSignature,
	parseMailboxSignaturesStore,
	setActiveMailboxSignature,
	upsertMailboxSignature,
} from "./mailbox-signatures";

describe("mailbox-signatures", () => {
	it("migrates legacy signature_html into a library item", () => {
		const store = parseMailboxSignaturesStore("", "<p>Best,<br>Victor</p>");
		expect(store.items).toHaveLength(1);
		expect(store.activeId).toBe(store.items[0].id);
		expect(store.items[0].html).toContain("Victor");
	});

	it("creates, selects, and deletes named signatures", () => {
		let store = parseMailboxSignaturesStore("");
		store = upsertMailboxSignature(store, {
			name: "Work",
			html: "<p>Work sig</p>",
		});
		const workId = store.activeId!;
		store = upsertMailboxSignature(store, {
			name: "Personal",
			html: "<p>Personal sig</p>",
		});
		expect(store.items).toHaveLength(2);
		expect(store.activeId).not.toBe(workId);

		store = setActiveMailboxSignature(store, workId);
		expect(store.activeId).toBe(workId);

		store = deleteMailboxSignature(store, workId);
		expect(store.items).toHaveLength(1);
		expect(store.items[0].name).toBe("Personal");
		expect(store.activeId).toBe(store.items[0].id);
	});

	it("requires a signature name", () => {
		expect(() =>
			upsertMailboxSignature(parseMailboxSignaturesStore(""), {
				name: "  ",
				html: "<p>x</p>",
			}),
		).toThrow(/signature name/i);
	});
});
