import { type NextRequest, NextResponse } from "next/server";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { getGmailStorageSummary } from "@/lib/gmail/mail-settings";
import { requireGmailAccess } from "@/lib/gmail/require-access";

export async function GET(request: NextRequest) {
	const access = await requireGmailAccess(request);
	if (!access.ok) return access.response;
	try {
		const storage = await getGmailStorageSummary(access.accessToken);
		return NextResponse.json({ storage, readOnly: true });
	} catch (error) {
		console.error("[SERVER] Gmail storage GET:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not load mailbox storage. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}