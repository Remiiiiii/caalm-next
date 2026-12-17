import { type NextRequest, NextResponse } from "next/server";
import { requireGmailAccess } from "@/lib/gmail/require-access";

export async function GET(request: NextRequest) {
	const access = await requireGmailAccess(request);
	if (!access.ok) return access.response;
	return NextResponse.json({
		email: access.email,
		provider: "gmail" as const,
	});
}