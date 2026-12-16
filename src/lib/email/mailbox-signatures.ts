import {
	type MailboxSignatureFields,
	parseMailboxSignatureFields,
} from "@/lib/email/mailbox-signature-builder";
import { sanitizeSignatureHtml } from "@/lib/email/signature";

export type MailboxSignatureItem = {
	id: string;
	name: string;
	html: string;
	updatedAt: string;
	/** Structured editor fields for round-trip edit. */
	fields?: MailboxSignatureFields;
};

export type MailboxSignaturesStore = {
	activeId: string | null;
	items: MailboxSignatureItem[];
};

export const EMPTY_MAILBOX_SIGNATURES: MailboxSignaturesStore = {
	activeId: null,
	items: [],
};

const MAX_SIGNATURES = 20;
const MAX_NAME_LEN = 80;
const MAX_HTML_CHARS = 80_000;

export function createMailboxSignatureId(): string {
	return `sig_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function parseMailboxSignaturesStore(
	raw: string | null | undefined,
	legacySignatureHtml?: string | null,
): MailboxSignaturesStore {
	const trimmed = (raw || "").trim();
	if (trimmed) {
		try {
			const parsed = JSON.parse(trimmed) as Partial<MailboxSignaturesStore>;
			const items = Array.isArray(parsed.items)
				? parsed.items
						.filter(
							(item): item is MailboxSignatureItem =>
								Boolean(item) &&
								typeof item.id === "string" &&
								typeof item.name === "string" &&
								typeof item.html === "string",
						)
						.map((item) => {
							const fields = parseMailboxSignatureFields(
								(item as MailboxSignatureItem).fields,
							);
							return {
								id: item.id,
								name: item.name.trim().slice(0, MAX_NAME_LEN) || "Signature",
								html: sanitizeSignatureHtml(item.html),
								updatedAt:
									typeof item.updatedAt === "string"
										? item.updatedAt
										: new Date().toISOString(),
								...(fields ? { fields } : {}),
							};
						})
				: [];
			const activeId =
				typeof parsed.activeId === "string" &&
				items.some((item) => item.id === parsed.activeId)
					? parsed.activeId
					: items[0]?.id || null;
			return { activeId, items };
		} catch {
			/* fall through to legacy */
		}
	}

	const legacy = (legacySignatureHtml || "").trim();
	if (!legacy) return { ...EMPTY_MAILBOX_SIGNATURES };

	const id = createMailboxSignatureId();
	return {
		activeId: id,
		items: [
			{
				id,
				name: "Signature",
				html: sanitizeSignatureHtml(legacy),
				updatedAt: new Date().toISOString(),
			},
		],
	};
}

export function serializeMailboxSignaturesStore(
	store: MailboxSignaturesStore,
): string {
	return JSON.stringify({
		activeId: store.activeId,
		items: store.items,
	});
}

export function getActiveMailboxSignatureHtml(
	store: MailboxSignaturesStore,
): string | null {
	if (!store.activeId) return null;
	const active = store.items.find((item) => item.id === store.activeId);
	const html = (active?.html || "").trim();
	return html || null;
}

export function upsertMailboxSignature(
	store: MailboxSignaturesStore,
	input: {
		id?: string;
		name: string;
		html: string;
		fields?: MailboxSignatureFields;
	},
): MailboxSignaturesStore {
	const name = input.name.trim().slice(0, MAX_NAME_LEN);
	if (!name) {
		throw new Error("Please enter a signature name.");
	}
	const html = sanitizeSignatureHtml(input.html).trim();
	if (!html) {
		throw new Error("Please add some signature text.");
	}
	if (html.length > MAX_HTML_CHARS) {
		throw new Error("Signature is too large. Shorten it and try again.");
	}
	const fields = input.fields
		? parseMailboxSignatureFields(input.fields) || undefined
		: undefined;

	const now = new Date().toISOString();
	if (input.id) {
		const idx = store.items.findIndex((item) => item.id === input.id);
		if (idx < 0) throw new Error("Signature not found.");
		const items = store.items.slice();
		const previous = items[idx];
		items[idx] = {
			...previous,
			name,
			html,
			updatedAt: now,
			...(fields
				? { fields }
				: previous.fields
					? { fields: previous.fields }
					: {}),
		};
		return {
			activeId: store.activeId || input.id,
			items,
		};
	}

	if (store.items.length >= MAX_SIGNATURES) {
		throw new Error("You can save up to 20 signatures.");
	}
	const id = createMailboxSignatureId();
	return {
		activeId: id,
		items: [
			...store.items,
			{
				id,
				name,
				html,
				updatedAt: now,
				...(fields ? { fields } : {}),
			},
		],
	};
}

export function deleteMailboxSignature(
	store: MailboxSignaturesStore,
	id: string,
): MailboxSignaturesStore {
	const items = store.items.filter((item) => item.id !== id);
	const activeId =
		store.activeId === id ? items[0]?.id || null : store.activeId;
	return { activeId, items };
}

export function setActiveMailboxSignature(
	store: MailboxSignaturesStore,
	id: string,
): MailboxSignaturesStore {
	if (!store.items.some((item) => item.id === id)) {
		throw new Error("Signature not found.");
	}
	return { ...store, activeId: id };
}
