import { getFileType } from "@/lib/utils";

export function getFileShareNotificationTitle(input: {
	name?: string;
	type?: string;
	extension?: string;
}): string {
	const appwriteType = (input.type || "").toLowerCase();
	const fromName = input.name
		? getFileType(input.name)
		: { type: "other" as const, extension: "" };
	const fileKind = ["image", "video", "audio", "document"].includes(
		appwriteType,
	)
		? appwriteType
		: fromName.type;

	switch (fileKind) {
		case "image":
			return "Image shared with you";
		case "video":
		case "audio":
			return "Media shared with you";
		case "document":
			return "Document shared with you";
		default:
			return "File shared with you";
	}
}

export function isFileShareNotification(
	notification: Pick<{ type?: string; title?: string }, "type" | "title">,
): boolean {
	if (
		notification.type === "file_shared" ||
		notification.type === "file-shared"
	) {
		return true;
	}
	const title = notification.title || "";
	return / shared with you$/i.test(title);
}

export function getFileShareViewActionText(input: {
	name?: string;
	type?: string;
	extension?: string;
}): string {
	const appwriteType = (input.type || "").toLowerCase();
	const fromName = input.name
		? getFileType(input.name)
		: { type: "other" as const, extension: "" };
	const fileKind = ["image", "video", "audio", "document"].includes(
		appwriteType,
	)
		? appwriteType
		: fromName.type;

	switch (fileKind) {
		case "image":
			return "View Image";
		case "video":
			return "View Video";
		case "audio":
			return "View Audio";
		default:
			return "View Document";
	}
}

/** Pull the file id from `/shared/files/{id}` (relative or absolute). */
export function sharedFileIdFromUrl(url: string): string | null {
	const trimmed = url.trim();
	if (!trimmed) return null;
	try {
		const path = trimmed.startsWith("http")
			? new URL(trimmed).pathname
			: trimmed.split("?")[0]?.split("#")[0] || trimmed;
		const match = path.match(/^\/shared\/files\/([^/]+)$/);
		return match?.[1] ? decodeURIComponent(match[1]) : null;
	} catch {
		return null;
	}
}
