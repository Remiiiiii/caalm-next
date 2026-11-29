import { type NextRequest, NextResponse } from "next/server";
import { applyTableFilter } from "@/app/api/it/assistant-feedback/route";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import {
	fetchFeedbackRows,
	parseRangeDays,
	rangeToDates,
} from "@/lib/assistant/feedback-queries";
import {
	buildFeedbackCsvRow,
	toCountedRatings,
} from "@/lib/assistant/feedback-stats";
import { requirePermission } from "@/lib/rbac/middleware";
import { getUserDefaultOrganization } from "@/lib/rbac/permissions";
import { logAuditEvent } from "@/lib/services/audit-logger";

const CSV_HEADER = [
	"submitted_at",
	"user_name",
	"user_email",
	"rating",
	"reasons",
	"comment",
	"conversation_id",
	"message_id",
];

export async function GET(request: NextRequest) {
	try {
		const viewCheck = await requirePermission(request, {
			permission: PERMISSIONS.AUDIT.VIEW,
		});
		if (viewCheck) return viewCheck;
		const exportCheck = await requirePermission(request, {
			permission: PERMISSIONS.AUDIT.EXPORT,
		});
		if (exportCheck) return exportCheck;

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
		const filterParam = searchParams.get("filter");
		const filter =
			filterParam === "down" || filterParam === "comment" ? filterParam : "all";

		const { startDate, endDate } = rangeToDates(days);
		const rows = await fetchFeedbackRows({ orgId, startDate, endDate });
		const counted = toCountedRatings(rows).sort((a, b) =>
			b.createdAt.localeCompare(a.createdAt),
		);
		const filtered = applyTableFilter(counted, filter);

		const csvLines = [
			CSV_HEADER.join(","),
			...filtered.map((r) =>
				buildFeedbackCsvRow(r)
					.map((cell) => `"${cell.replace(/"/g, '""')}"`)
					.join(","),
			),
		];
		const csv = csvLines.join("\n");

		await logAuditEvent({
			event_id: `assistant_feedback_export_${Date.now()}`,
			event_title: "Assistant feedback exported",
			action: "export",
			source: "caalm",
			user_id: user.$id,
			user_name: user.fullName || user.email || "User",
			user_email: user.email || "",
			status: "success",
			orgId,
			module: "system",
			target_type: "assistant_feedback_export",
			target_id: `range-${days}-${filter}`,
			summary: `${user.fullName || "User"} exported Ask CAALM feedback (${days}d, ${filter})`,
			metadata: { range: days, filter, rowCount: filtered.length },
		}).catch(() => undefined);

		return new NextResponse(csv, {
			headers: {
				"Content-Type": "text/csv; charset=utf-8",
				"Content-Disposition": `attachment; filename="ask-caalm-feedback-${days}d.csv"`,
			},
		});
	} catch (error) {
		console.error("[SERVER] assistant-feedback export:", error);
		return NextResponse.json(
			{ success: false, message: "Failed to export feedback" },
			{ status: 500 },
		);
	}
}
