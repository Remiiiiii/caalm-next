import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { initializeCalendarNotificationTypes } from "@/lib/actions/calendar-notification-types";
import { requirePermission } from "@/lib/rbac/middleware";

/**
 * Initialize calendar notification types in the database
 * This endpoint ensures all calendar notification types (including calendar_shared) are created
 */
export async function POST(request: NextRequest) {
	const denied = await requirePermission(request, {
		permission: PERMISSIONS.PLATFORM.SYSTEM_SETTINGS,
	});
	if (denied) return denied;

	try {
		await initializeCalendarNotificationTypes();

		return NextResponse.json(
			{
				success: true,
				message: "Calendar notification types initialized successfully",
			},
			{ status: 200 },
		);
	} catch (error) {
		console.error(
			"[SERVER] /api/notification-types/initialize] Error initializing notification types:",
			error,
		);
		return NextResponse.json(
			{
				success: false,
				error:
					error instanceof Error
						? error.message
						: "Failed to initialize notification types",
			},
			{ status: 500 },
		);
	}
}
