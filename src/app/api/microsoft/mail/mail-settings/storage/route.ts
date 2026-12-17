import { type NextRequest, NextResponse } from "next/server";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { getOutlookStorageSummary } from "@/lib/microsoft/mail-settings";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";

export async function GET(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;
	try {
		const storage = await getOutlookStorageSummary(access.accessToken);
		return NextResponse.json({ storage, readOnly: true });
	} catch (error) {
		console.error("[SERVER] Outlook storage GET:", error);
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