import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import {
	getValidIntegration,
	toggleSyncEnabled,
} from "@/lib/actions/calendar-integration.actions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { getCurrentUserId } from "@/lib/microsoft/auth-utils";
import { requirePermission } from "@/lib/rbac/middleware";

/**
 * Turn Outlook calendar auto-sync on or off without disconnecting OAuth.
 */
export async function POST(request: NextRequest) {
	const denied = await requirePermission(request, {
		permission: PERMISSIONS.INTEGRATIONS.OUTLOOK_SYNC,
	});
	if (denied) return denied;

	let userId: string;
	try {
		userId = await getCurrentUserId();
	} catch {
		return NextResponse.json(
			{ error: "Sign in to update calendar sync settings." },
			{ status: 401 },
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Invalid request body." },
			{ status: 400 },
		);
	}

	const syncEnabled =
		body &&
		typeof body === "object" &&
		"syncEnabled" in body &&
		typeof (body as { syncEnabled: unknown }).syncEnabled === "boolean"
			? (body as { syncEnabled: boolean }).syncEnabled
			: null;

	if (syncEnabled === null) {
		return NextResponse.json(
			{ error: "syncEnabled must be true or false." },
			{ status: 400 },
		);
	}

	const integration = await getValidIntegration(userId, "microsoft");
	if (!integration?.$id) {
		return NextResponse.json(
			{
				error:
					"Microsoft calendar is not connected. Connect calendar in Settings first.",
			},
			{ status: 404 },
		);
	}

	try {
		await toggleSyncEnabled(integration.$id, syncEnabled);
		return NextResponse.json({
			success: true,
			syncEnabled,
			message: syncEnabled
				? "Outlook calendar sync is on."
				: "Outlook calendar sync is off.",
		});
	} catch (error) {
		console.error(
			"[SERVER] POST /api/microsoft/calendar/sync-settings:",
			error,
		);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not update calendar sync settings. Please try again.",
				),
			},
			{ status: 500 },
		);
	}
}
