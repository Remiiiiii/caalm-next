import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron/is-authorized-cron";
import { runCalendarNotificationCron } from "@/lib/services/calendar-notifications.service";

/**
 * POST /api/calendar/reminders/process
 * Manual scheduler trigger. Production cron uses GET /api/cron/calendar-reminders.
 */
export async function POST(request: NextRequest) {
	try {
		// Bearer CRON_SECRET, or SCHEDULER_SECRET when configured. Never open when unset.
		const authHeader = request.headers.get("authorization");
		const schedulerSecret = process.env.SCHEDULER_SECRET;
		const schedulerOk =
			Boolean(schedulerSecret) && authHeader === `Bearer ${schedulerSecret}`;

		if (!schedulerOk && !isAuthorizedCron(request)) {
			return NextResponse.json(
				{ success: false, message: "Unauthorized" },
				{ status: 401 },
			);
		}

		const result = await runCalendarNotificationCron();
		return NextResponse.json({
			success: true,
			processed: result.remindersProcessed,
			failed: result.remindersFailed,
			...result,
		});
	} catch (error) {
		console.error(
			"[SERVER] POST /api/calendar/reminders/process] Error:",
			error,
		);
		return NextResponse.json(
			{
				success: false,
				message:
					error instanceof Error
						? error.message
						: "Failed to process reminders",
			},
			{ status: 500 },
		);
	}
}
