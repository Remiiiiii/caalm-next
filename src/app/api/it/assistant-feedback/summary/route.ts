import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import {
	fetchFeedbackRows,
	parseRangeDays,
	previousPeriodRange,
	rangeToDates,
} from "@/lib/assistant/feedback-queries";
import {
	computeFeedbackSummary,
	computeWeeklyHelpfulRate,
	toCountedRatings,
} from "@/lib/assistant/feedback-stats";
import { requirePermission } from "@/lib/rbac/middleware";
import { getUserDefaultOrganization } from "@/lib/rbac/permissions";

export async function GET(request: NextRequest) {
	try {
		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.AUDIT.VIEW,
		});
		if (permissionCheck) return permissionCheck;

		const user = await getCurrentUser();
		if (!user) {
			return NextResponse.json(
				{ success: false, message: "Unauthorized" },
				{ status: 401 },
			);
		}

		const defaultOrg = await getUserDefaultOrganization(user.$id);
		const orgId = defaultOrg?.orgId || "default_organization";

		const { searchParams } = new URL(request.url);
		const days = parseRangeDays(searchParams.get("range"));
		const { startDate, endDate } = rangeToDates(days);
		const prev = previousPeriodRange(startDate, endDate);

		const [currentRows, previousRows, weeklyRows] = await Promise.all([
			fetchFeedbackRows({ orgId, startDate, endDate }),
			fetchFeedbackRows({
				orgId,
				startDate: prev.startDate,
				endDate: prev.endDate,
			}),
			// The 12-week chart ignores the selected range per §6/§7.1.
			fetchFeedbackRows({
				orgId,
				startDate: rangeToDates(90).startDate,
				endDate,
			}),
		]);

		const current = toCountedRatings(currentRows);
		const previous = toCountedRatings(previousRows);
		const weekly = toCountedRatings(weeklyRows);

		const summary = computeFeedbackSummary(current, previous);
		const weeklyHelpfulRate = computeWeeklyHelpfulRate(weekly, 12, "UTC");

		return NextResponse.json({
			success: true,
			range: days,
			summary,
			weeklyHelpfulRate,
		});
	} catch (error) {
		console.error("[SERVER] assistant-feedback/summary:", error);
		return NextResponse.json(
			{ success: false, message: "Failed to load feedback summary" },
			{ status: 500 },
		);
	}
}
