import fs from "node:fs";
import path from "node:path";
import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	isCallerUserId,
	requirePermissionWithContext,
} from "@/lib/rbac/middleware";

export async function GET(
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

		const adminClient = await createAdminClient();

		// Get the report document
		const report = await adminClient.tablesDB.getRow({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.reportsCollectionId,
			rowId: reportId,
		});

		// Reports belong to the person who generated them; others see "not found"
		if (!report || !isCallerUserId(context, report.userId as string)) {
			console.error("Report not found:", {
				reportId,
				timestamp: new Date().toISOString(),
			});
			return NextResponse.json(
				{
					error: "Report not found",
					reportId,
					timestamp: new Date().toISOString(),
				},
				{ status: 404 },
			);
		}

		// Check if PDF was generated and file path exists
		if (!report.pdfGenerated || !report.pdfFilePath) {
			console.error("PDF not available for report:", {
				reportId,
				pdfGenerated: report.pdfGenerated,
				pdfFilePath: report.pdfFilePath,
				timestamp: new Date().toISOString(),
			});
			return NextResponse.json(
				{
					error: "PDF not available for this report",
					reportId,
					pdfGenerated: report.pdfGenerated,
					timestamp: new Date().toISOString(),
				},
				{ status: 404 },
			);
		}

		// Read the file from the public directory
		const filePath = path.join(process.cwd(), "public", report.pdfFilePath);

		if (!fs.existsSync(filePath)) {
			console.error("Report file not found on server:", {
				reportId,
				filePath,
				timestamp: new Date().toISOString(),
			});
			return NextResponse.json(
				{
					error: "Report file not found on server",
					reportId,
					timestamp: new Date().toISOString(),
				},
				{ status: 404 },
			);
		}

		const fileBuffer = fs.readFileSync(filePath);
		const fileExtension = path.extname(report.pdfFilePath).toLowerCase();

		// Determine content type based on file extension
		let contentType = "application/pdf";
		let filename = `${report.title || "report"}.pdf`;

		if (fileExtension === ".html") {
			contentType = "text/html";
			filename = `${report.title || "report"}.html`;
		}

		// Return the file as a response
		return new NextResponse(fileBuffer, {
			status: 200,
			headers: {
				"Content-Type": contentType,
				"Content-Disposition": `inline; filename="${filename}"`,
				"Content-Length": fileBuffer.length.toString(),
				"Cache-Control": "public, max-age=3600", // Cache for 1 hour
			},
		});
	} catch (error) {
		console.error("Error fetching PDF report:", error);
		return NextResponse.json(
			{
				error: "Failed to fetch PDF report",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
