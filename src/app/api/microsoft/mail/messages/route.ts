import { type NextRequest, NextResponse } from "next/server";
import { listMailDeletedItems } from "@/lib/mail/deleted-items";
import { listFolderMessages } from "@/lib/microsoft/mail-client";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";

export async function GET(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	const { searchParams } = new URL(request.url);
	const maxResults = Number(searchParams.get("maxResults") || "50");
	const folderId = searchParams.get("folderId")?.trim() || "inbox";
	const folderKind = (searchParams.get("folderKind") || "").toLowerCase();
	const limit = Number.isFinite(maxResults) ? maxResults : 50;

	try {
		// CAALM Deleted Items is Appwrite-backed; provider Deleted Items stays separate.
		if (folderKind === "deleted") {
			const messages = await listMailDeletedItems({
				userId: access.userId,
				provider: "outlook",
				limit,
			});
			return NextResponse.json({ messages, email: access.email });
		}

		const messages = await listFolderMessages(access.accessToken, folderId, {
			maxResults: limit,
		});
		return NextResponse.json({ messages, email: access.email });
	} catch (error) {
		console.error("[SERVER] Outlook mail list messages:", error);
		return NextResponse.json(
			{
				error: "Failed to load messages",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 502 },
		);
	}
}
