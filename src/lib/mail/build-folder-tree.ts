import {
	GMAIL_SYSTEM_FOLDER_ORDER,
	type MailFolder,
	type MailFolderTreeSection,
	OUTLOOK_SYSTEM_FOLDER_ORDER,
} from "@/lib/mail/folders";
import type { GmailLabel } from "@/lib/gmail/client";
import type { OutlookMailFolder } from "@/lib/microsoft/mail-client";

const GMAIL_SYSTEM_IDS = new Set(
	GMAIL_SYSTEM_FOLDER_ORDER.map((f) => f.labelId),
);

function outlookFolderMatchesWellKnown(
	folder: OutlookMailFolder,
	wellKnownId: string,
	displayName: string,
): boolean {
	if (folder.id.toLowerCase() === wellKnownId.toLowerCase()) return true;
	return (
		folder.displayName.trim().toLowerCase() === displayName.trim().toLowerCase()
	);
}

export function buildOutlookFolderTree(
	accountEmail: string,
	folders: OutlookMailFolder[],
): MailFolderTreeSection {
	const systemFolders: MailFolder[] = [];
	for (const spec of OUTLOOK_SYSTEM_FOLDER_ORDER) {
		const match = folders.find((f) =>
			outlookFolderMatchesWellKnown(f, spec.wellKnownId, spec.displayName),
		);
		// Prefer Graph well-known id so list/move keep working when display names are localized.
		systemFolders.push({
			id: spec.wellKnownId,
			kind: spec.kind,
			name: match?.displayName?.trim() || spec.displayName,
		});
	}

	const customFolders: MailFolder[] = folders
		.filter((folder) => {
			return !OUTLOOK_SYSTEM_FOLDER_ORDER.some((spec) =>
				outlookFolderMatchesWellKnown(folder, spec.wellKnownId, spec.displayName),
			);
		})
		.map((folder) => ({
			id: folder.id,
			kind: "custom" as const,
			name: folder.displayName?.trim() || "Folder",
			parentId: folder.parentFolderId,
		}))
		.sort((a, b) => a.name.localeCompare(b.name));

	return { accountEmail, systemFolders, customFolders };
}

export function buildGmailFolderTree(
	accountEmail: string,
	labels: GmailLabel[],
): MailFolderTreeSection {
	const labelById = new Map(labels.map((l) => [l.id, l]));

	const systemFolders: MailFolder[] = GMAIL_SYSTEM_FOLDER_ORDER.map((spec) => {
		const match = labelById.get(spec.labelId);
		return {
			id: spec.labelId,
			kind: spec.kind,
			name: match?.name?.trim() || spec.displayName,
		};
	});

	const customFolders: MailFolder[] = labels
		.filter(
			(label) =>
				label.type === "user" && label.id && !GMAIL_SYSTEM_IDS.has(label.id),
		)
		.map((label) => ({
			id: label.id,
			kind: "custom" as const,
			name: label.name?.trim() || "Folder",
		}))
		.sort((a, b) => a.name.localeCompare(b.name));

	return { accountEmail, systemFolders, customFolders };
}