import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { deleteReport } from "@/lib/actions/report.actions";
import { requirePermission } from "@/lib/rbac/middleware";

export async function DELETE(
	request: NextRequest,
	{ params }: { params: Promise<{ reportId: string }> },
) {
	const denied = await requirePermission(request, {
		permission: [
			PERMISSIONS.CONTRACTS.VIEW,
			PERMISSIONS.SETTINGS.VIEW,
			PERMISSIONS.AUDIT.VIEW,
		],
	});
	if (denied) return denied;

	try {
		const { reportId } = await params;

		if (!reportId) {
			return NextResponse.json(
				{ error: "Report ID is required" },
				{ status: 400 },
			);
		}

		await deleteReport(reportId);

		return NextResponse.json({
			success: true,
			message: "Report deleted successfully",
		});
	} catch (error) {
		console.error("Error deleting report:", error);
		return NextResponse.json(
			{
				error: "Failed to delete report",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
