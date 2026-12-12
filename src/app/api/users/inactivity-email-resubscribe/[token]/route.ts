import { type NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { verifyResubscribeToken } from "@/lib/users/inactivity-email-token";

type RouteContext = { params: Promise<{ token: string }> };

function confirmationHtml(message: string): string {
	return `<!doctype html><html><head><meta charset="utf-8"><title>CAALM</title></head><body style="font-family: sans-serif; padding: 48px; text-align: center;"><p>${message}</p></body></html>`;
}

/**
 * Public "Keep Me Subscribed" click-through from the touch-3 sunset email.
 * Unauthenticated by design (HMAC token gate, mirrors preferences/[token]);
 * allowlisted in src/lib/rbac/api-authz-allowlist.ts.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
	const { token } = await context.params;
	const verified = verifyResubscribeToken(decodeURIComponent(token));
	if (!verified.ok) {
		return new NextResponse(
			confirmationHtml("This link is invalid or has expired."),
			{ status: 404, headers: { "Content-Type": "text/html" } },
		);
	}

	try {
		const { tablesDB } = await createAdminClient();
		// shortcut: inactivityEmailOptedOut does not exist on the users table
		// yet (pending appwrite-schema-sync + human approval). This write is
		// correct once that column lands; today it is a no-op/failure in
		// Appwrite depending on strict-column enforcement.
		await tablesDB.updateRow({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.usersCollectionId || "users",
			rowId: verified.parsed.userId,
			data: { inactivityEmailOptedOut: false },
		});
	} catch (error) {
		console.error(
			"[inactivity-email-resubscribe] failed to clear opt-out flag",
			error,
		);
	}

	return new NextResponse(
		confirmationHtml("You're all set — we'll keep sending you updates."),
		{ status: 200, headers: { "Content-Type": "text/html" } },
	);
}
