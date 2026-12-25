import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { ROLLOVER_CEO_THRESHOLD } from "@/lib/dashboard/daily-brief/rollover-policy";
import { getOrgIdFromRequest, requirePermission } from "@/lib/rbac/middleware";
import { notificationService } from "@/lib/services/notificationService";
import { mailgunService } from "@/lib/services/mailgun";
import { getAllExecutives } from "@/lib/utils/get-users-by-role";

export async function POST(request: NextRequest) {
	try {
		const permissionCheck = await requirePermission(request, {
			permission: [
				PERMISSIONS.CALENDAR.VIEW_TEAM,
				PERMISSIONS.CONTRACTS.VIEW,
			],
		});
		if (permissionCheck) return permissionCheck;

		const user = await getCurrentUser();
		if (!user) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}

		const orgId = getOrgIdFromRequest(request) || "default_organization";
		const body = await request
			.json()
			.catch(() => ({}) as Record<string, unknown>);
		const rolloverCount =
			typeof body.rolloverCount === "number" ? body.rolloverCount : 0;

		if (rolloverCount < ROLLOVER_CEO_THRESHOLD) {
			return NextResponse.json({ success: true, skipped: true });
		}

		const executives = await getAllExecutives(orgId);
		const actorName =
			(user as { fullName?: string }).fullName ||
			(user as { name?: string }).name ||
			"Someone on your team";

		for (const exec of executives) {
			const execId = exec.$id as string | undefined;
			const execEmail = exec.email as string | undefined;
			if (execId) {
				await notificationService.createNotification({
					type: "warning",
					title: "Daily priorities keep rolling over",
					message: `${actorName} has ${rolloverCount} briefing priorities that rolled into today. Please help unblock completion.`,
					userId: execId,
					priority: "high",
					actionUrl: "/dashboard",
					actionText: "Open dashboard",
					triggeredBy: user.$id,
					triggerType: "system",
					entityType: "contract",
				});
			}
			if (execEmail) {
				await mailgunService.sendEmail({
					to: execEmail,
					subject: "Daily briefing: too many rolled-over priorities",
					html: `<p>${actorName} has ${rolloverCount} daily briefing priorities that carried into today (threshold ${ROLLOVER_CEO_THRESHOLD}).</p><p>Sign in to CAALM to review the daily briefing and help clear the backlog.</p>`,
				});
			}
		}

		await notificationService.createNotification({
			type: "warning",
			title: "Executives notified about rollovers",
			message:
				"Your rolled-over priorities count is high. Leadership was notified so they can help you catch up.",
			userId: user.$id,
			priority: "medium",
			triggeredBy: user.$id,
			triggerType: "system",
			entityType: "task",
		});

		return NextResponse.json({ success: true });
	} catch (error) {
		console.error(
			"[SERVER] POST /api/dashboard/daily-brief/rollover-escalation:",
			error,
		);
		return NextResponse.json(
			{ error: "Could not send rollover escalation." },
			{ status: 500 },
		);
	}
}