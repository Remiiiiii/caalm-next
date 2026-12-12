import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import {
	fetchFeedbackRows,
	parseRangeDays,
	rangeToDates,
} from "@/lib/assistant/feedback-queries";
import {
	type FeedbackRating,
	toCountedRatings,
} from "@/lib/assistant/feedback-stats";
import { requirePermission } from "@/lib/rbac/middleware";
import { getUserDefaultOrganization } from "@/lib/rbac/permissions";

type TableFilter = "all" | "down" | "comment";

function parseFilter(raw: string | null): TableFilter {
	return raw === "down" || raw === "comment" ? raw : "all";
}

export function applyTableFilter(
	rows: FeedbackRating[],
	filter: TableFilter,
): FeedbackRating[] {
	if (filter === "down") return rows.filter((r) => r.rating === "down");
	if (filter === "comment") {
		return rows.filter((r) => r.comment.trim().length > 0);
	}
	return rows;
}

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
		const filter = parseFilter(searchParams.get("filter"));
		const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
		const limit = 25;
		const offset = (page - 1) * limit;

		const { startDate, endDate } = rangeToDates(days);
		const rows = await fetchFeedbackRows({ orgId, startDate, endDate });
		const counted = toCountedRatings(rows).sort((a, b) =>
			b.createdAt.localeCompare(a.createdAt),
		);
		const filtered = applyTableFilter(counted, filter);
		const total = filtered.length;
		const paged = filtered.slice(offset, offset + limit);

		return NextResponse.json({
			success: true,
			rows: paged,
			total,
			page,
			limit,
		});
	} catch (error) {
		console.error("[SERVER] assistant-feedback list:", error);
		return NextResponse.json(
			{ success: false, message: "Failed to load feedback" },
			{ status: 500 },
		);
	}
}
