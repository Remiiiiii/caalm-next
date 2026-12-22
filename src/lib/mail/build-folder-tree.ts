import type { GmailLabel } from "@/lib/gmail/client";
import {
	GMAIL_SYSTEM_FOLDER_ORDER,
	type MailFolder,
	type MailFolderTreeSection,
	OUTLOOK_SYSTEM_FOLDER_ORDER,
} from "@/lib/mail/folders";
import type { OutlookMailFolder } from "@/lib/microsoft/mail-client";

const GMAIL_SYSTEM_IDS = new Set(
	GMAIL_SYSTEM_FOLDER_ORDER.map((f) => f.labelId),
);

const OUTLOOK_WELL_KNOWN_ALIASES: Record<string, string[]> = {
	deleteditems: ["Deleted Items", "Trash"],
};

function outlookFolderMatchesWellKnown(
	folder: OutlookMailFolder,
	wellKnownId: string,
	displayName: string,
): boolean {
	if (folder.id.toLowerCase() === wellKnownId.toLowerCase()) return true;
	const folderName = folder.displayName.trim().toLowerCase();
	const candidates = OUTLOOK_WELL_KNOWN_ALIASES[wellKnownId] ?? [displayName];
	return candidates.some((name) => folderName === name.trim().toLowerCase());
}

export function buildOutlookFolderTree(
	accountEmail: string,
	folders: OutlookMailFolder[],
): MailFolderTreeSection {
	const allIds = new Set(folders.map((f) => f.id));
	// Only match top-level folders as system folders so a subfolder named e.g. "Archive" stays custom.
	const isTopLevel = (folder: OutlookMailFolder) =>
		!folder.parentFolderId || !allIds.has(folder.parentFolderId);

	const systemFolders: MailFolder[] = [];
	const matchedSystemRawIds = new Set<string>();
	const rawSystemIdToWellKnownId = new Map<string, string>();

	for (const spec of OUTLOOK_SYSTEM_FOLDER_ORDER) {
		const match = folders.find(
			(f) =>
				isTopLevel(f) &&
				outlookFolderMatchesWellKnown(f, spec.wellKnownId, spec.displayName),
		);
		if (match) {
			matchedSystemRawIds.add(match.id);
			rawSystemIdToWellKnownId.set(match.id, spec.wellKnownId);
		}
		// Prefer Graph well-known id so list/move keep working when display names are localized.
		// Always show "Trash" for the deleted folder instead of Outlook's "Deleted Items".
		const itemCount =
			typeof match?.totalItemCount === "number"
				? match.totalItemCount
				: undefined;
		systemFolders.push({
			id: spec.wellKnownId,
			kind: spec.kind,
			name:
				spec.kind === "deleted"
					? spec.displayName
					: match?.displayName?.trim() || spec.displayName,
			...(typeof itemCount === "number" ? { itemCount } : {}),
		});
	}

	const customFolders: MailFolder[] = folders
		.filter((folder) => !matchedSystemRawIds.has(folder.id))
		.map((folder) => {
			// Remap raw Graph parent ids of system folders to their well-known ids so subfolders attach in the tree.
			const mappedParentId = folder.parentFolderId
				? (rawSystemIdToWellKnownId.get(folder.parentFolderId) ??
					folder.parentFolderId)
				: undefined;
			const itemCount =
				typeof folder.totalItemCount === "number"
					? folder.totalItemCount
					: undefined;
			return {
				id: folder.id,
				kind: "custom" as const,
				name: folder.displayName?.trim() || "Folder",
				...(mappedParentId ? { parentId: mappedParentId } : {}),
				...(typeof itemCount === "number" ? { itemCount } : {}),
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));

	return { accountEmail, systemFolders, customFolders };
}

function gmailLabelItemCount(label?: GmailLabel): number | undefined {
	if (typeof label?.messagesTotal === "number") return label.messagesTotal;
	if (typeof label?.threadsTotal === "number") return label.threadsTotal;
	return undefined;
}

export function buildGmailFolderTree(
	accountEmail: string,
	labels: GmailLabel[],
): MailFolderTreeSection {
	const labelById = new Map(labels.map((l) => [l.id, l]));

	const systemFolders: MailFolder[] = GMAIL_SYSTEM_FOLDER_ORDER.map((spec) => {
		const match = labelById.get(spec.labelId);
		const itemCount = gmailLabelItemCount(match);
		return {
			id: spec.labelId,
			kind: spec.kind,
			name: match?.name?.trim() || spec.displayName,
			...(typeof itemCount === "number" ? { itemCount } : {}),
		};
	});

	const userLabels = labels.filter(
		(label) =>
			label.type === "user" && label.id && !GMAIL_SYSTEM_IDS.has(label.id),
	);

	// Resolve Gmail slash-delimited nested labels (e.g. "Projects/2026") to their parent folder id.
	const userIdByPath = new Map<string, string>();
	for (const label of userLabels) {
		const trimmed = label.name?.trim();
		if (trimmed && label.id) {
			userIdByPath.set(trimmed, label.id);
		}
	}
	const systemIdByPathLower = new Map<string, string>();
	for (const folder of systemFolders) {
		systemIdByPathLower.set(folder.name.toLowerCase(), folder.id);
		systemIdByPathLower.set(folder.id.toLowerCase(), folder.id);
	}

	const customFolders: MailFolder[] = userLabels
		.map((label) => {
			const fullName = label.name?.trim() || "Folder";
			const itemCount = gmailLabelItemCount(label);
			const slashIndex = fullName.lastIndexOf("/");
			if (slashIndex > 0) {
				const parentPath = fullName.slice(0, slashIndex).trim();
				const leafName = fullName.slice(slashIndex + 1).trim();
				const parentId =
					userIdByPath.get(parentPath) ??
					systemIdByPathLower.get(parentPath.toLowerCase());
				if (parentId && leafName && parentId !== label.id) {
					return {
						id: label.id,
						kind: "custom" as const,
						name: leafName,
						parentId,
						...(typeof itemCount === "number" ? { itemCount } : {}),
					};
				}
			}
			return {
				id: label.id,
				kind: "custom" as const,
				name: fullName,
				...(typeof itemCount === "number" ? { itemCount } : {}),
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name));

	return { accountEmail, systemFolders, customFolders };
}