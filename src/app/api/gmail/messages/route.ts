import { type NextRequest, NextResponse } from "next/server";
import { listMessages } from "@/lib/gmail/client";
import { requireGmailAccess } from "@/lib/gmail/require-access";
import { listMailDeletedItems } from "@/lib/mail/deleted-items";

export async function GET(request: NextRequest) {
	const access = await requireGmailAccess(request);
	if (!access.ok) return access.response;

	const { searchParams } = new URL(request.url);
	const maxResults = Number(searchParams.get("maxResults") || "100");
	const folder = (searchParams.get("folder") || "inbox").toLowerCase();
	const folderKind = (searchParams.get("folderKind") || "").toLowerCase();
	const labelIds = searchParams.get("labelIds") || "INBOX";
	const limit = Number.isFinite(maxResults) ? maxResults : 100;

	try {
		// CAALM Deleted Items is Appwrite-backed; provider Trash stays separate.
		if (folderKind === "deleted" || labelIds === "TRASH") {
			const messages = await listMailDeletedItems({
				userId: access.userId,
				provider: "gmail",
				limit,
			});
			return NextResponse.json({ messages, email: access.email });
		}

		const messages = await listMessages(
			access.accessToken,
			folder === "archive"
				? {
						// Gmail has no Archive label; archived = not in inbox/drafts/trash/spam.
						q: "-in:inbox -in:drafts -in:trash -in:spam",
						maxResults: limit,
					}
				: {
						labelIds,
						maxResults: limit,
					},
		);
		return NextResponse.json({ messages, email: access.email });
	} catch (error) {
		console.error("[SERVER] Gmail list messages:", error);
		return NextResponse.json(
			{
				error: "Failed to load messages",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 502 },
		);
	}
}
