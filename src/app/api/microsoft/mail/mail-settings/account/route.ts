import { type NextRequest, NextResponse } from "next/server";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";

export async function GET(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;
	return NextResponse.json({
		email: access.email,
		provider: "outlook" as const,
	});
}