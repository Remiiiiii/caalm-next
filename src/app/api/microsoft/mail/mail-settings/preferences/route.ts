import { type NextRequest, NextResponse } from "next/server";
import {
	getOutlookMailPrefs,
	saveOutlookMailPrefs,
} from "@/lib/actions/outlook-mail-integration.actions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { mailPrefsSchema } from "@/lib/mail/mail-prefs";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";

export async function GET(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;
	const prefs = await getOutlookMailPrefs(access.userId);
	return NextResponse.json({ preferences: prefs });
}

export async function PATCH(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
	}

	const current = (await getOutlookMailPrefs(access.userId))!;
	const merged = mailPrefsSchema.safeParse({ ...current, ...(body as object) });
	if (!merged.success) {
		return NextResponse.json(
			{ error: "Could not save those settings." },
			{ status: 400 },
		);
	}

	try {
		await saveOutlookMailPrefs(access.userId, merged.data);
		return NextResponse.json({ preferences: merged.data });
	} catch (error) {
		console.error("[SERVER] Outlook mail preferences PATCH:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not save mail settings. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}