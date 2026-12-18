import { type NextRequest, NextResponse } from "next/server";
import {
	getGmailMailPrefs,
	saveGmailMailPrefs,
} from "@/lib/actions/gmail-integration.actions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { requireGmailAccess } from "@/lib/gmail/require-access";
import { mailPrefsSchema } from "@/lib/mail/mail-prefs";

export async function GET(request: NextRequest) {
	const access = await requireGmailAccess(request);
	if (!access.ok) return access.response;
	const prefs = await getGmailMailPrefs(access.userId);
	return NextResponse.json({ preferences: prefs });
}

export async function PATCH(request: NextRequest) {
	const access = await requireGmailAccess(request);
	if (!access.ok) return access.response;

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
	}

	const current = (await getGmailMailPrefs(access.userId))!;
	const merged = mailPrefsSchema.safeParse({ ...current, ...(body as object) });
	if (!merged.success) {
		return NextResponse.json(
			{ error: "Could not save those settings." },
			{ status: 400 },
		);
	}

	try {
		await saveGmailMailPrefs(access.userId, merged.data);
		return NextResponse.json({ preferences: merged.data });
	} catch (error) {
		console.error("[SERVER] Gmail mail preferences PATCH:", error);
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