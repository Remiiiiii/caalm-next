import type { MailFolder } from "@/lib/mail/folders";

export interface SavedMailFolderOrder {
	system: string[];
	custom: string[];
}

const STORAGE_PREFIX = "caalm:mail-folder-order";

export function mailFolderOrderStorageKey(
	provider: "gmail" | "outlook",
	accountEmail?: string,
): string {
	const normalized =
		(accountEmail || "default").trim().toLowerCase() || "default";
	return `${STORAGE_PREFIX}:${provider}:${normalized}`;
}

export function applyFolderOrder(
	folders: MailFolder[],
	savedIds: readonly string[] | undefined,
): MailFolder[] {
	if (!savedIds || savedIds.length === 0 || folders.length <= 1) {
		return folders;
	}
	const rank = new Map<string, number>();
	for (let i = 0; i < savedIds.length; i += 1) {
		const id = savedIds[i];
		if (!rank.has(id)) {
			rank.set(id, i);
		}
	}
	const ordered: MailFolder[] = [];
	const remaining: MailFolder[] = [];
	for (const folder of folders) {
		if (rank.has(folder.id)) {
			ordered.push(folder);
		} else {
			remaining.push(folder);
		}
	}
	ordered.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
	return [...ordered, ...remaining];
}

function toStringArray(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(item): item is string => typeof item === "string" && item.length > 0,
	);
}

export function readSavedFolderOrder(
	provider: "gmail" | "outlook",
	accountEmail?: string,
): SavedMailFolderOrder | null {
	if (typeof window === "undefined") return null;
	try {
		const raw = window.localStorage.getItem(
			mailFolderOrderStorageKey(provider, accountEmail),
		);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as { system?: unknown; custom?: unknown };
		return {
			system: toStringArray(parsed.system),
			custom: toStringArray(parsed.custom),
		};
	} catch {
		return null;
	}
}

export function writeSavedFolderOrder(
	provider: "gmail" | "outlook",
	accountEmail: string | undefined,
	order: SavedMailFolderOrder,
): void {
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(
			mailFolderOrderStorageKey(provider, accountEmail),
			JSON.stringify(order),
		);
	} catch {
		// Ignore storage quota or private-mode errors.
	}
}
