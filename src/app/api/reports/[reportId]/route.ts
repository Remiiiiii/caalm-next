import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { deleteReport } from "@/lib/actions/report.actions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	isCallerUserId,
	requirePermissionWithContext,
} from "@/lib/rbac/middleware";

export async function DELETE(
	request: NextRequest,
	{ params }: { params: Promise<{ reportId: string }> },
) {
	const { denied, context } = await requirePermissionWithContext(request, {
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

		// Only the person who generated a report may delete it
		const { tablesDB } = await createAdminClient();
		const report = await tablesDB
			.getRow({
				databaseId: appwriteConfig.databaseId,
				tableId: appwriteConfig.reportsCollectionId,
				rowId: reportId,
			})
			.catch(() => null);
		if (!report || !isCallerUserId(context, report.userId as string)) {
			return NextResponse.json({ error: "Report not found" }, { status: 404 });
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
