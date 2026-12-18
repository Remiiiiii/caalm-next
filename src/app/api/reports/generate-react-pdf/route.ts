import fs from "node:fs";
import path from "node:path";
import { renderToStream } from "@react-pdf/renderer";
import { type NextRequest, NextResponse } from "next/server";
import React from "react";
import { EnhancedReportDocument } from "@/components/pdf/EnhancedReportDocument";
import { PERMISSIONS } from "@/constants/permissions";
import { tablesDB } from "@/lib/appwrite/client";
import { appwriteConfig } from "@/lib/appwrite/config";
import { requirePermission } from "@/lib/rbac/middleware";

export async function POST(request: NextRequest) {
	const denied = await requirePermission(request, {
		permission: [
			PERMISSIONS.CONTRACTS.VIEW,
			PERMISSIONS.SETTINGS.VIEW,
			PERMISSIONS.AUDIT.VIEW,
		],
	});
	if (denied) return denied;

	try {
		const body = await request.json();
		const { reportId, department, metrics, userRole, userName, aiContent } =
			body;

		if (
			!reportId ||
			!department ||
			!metrics ||
			!userRole ||
			!userName ||
			!aiContent
		) {
			return NextResponse.json(
				{ error: "Missing required fields for PDF generation" },
				{ status: 400 },
			);
		}

		// Create report data
		const reportData = {
			reportId,
			department,
			metrics,
			userRole,
			userName,
			aiContent,
			generatedAt: new Date().toISOString(),
			reportTitle: `${
				department === "all" ? "All Departments" : department
			} Analytics Report`,
		};

		// Generate PDF stream using react-pdf with enhanced document
		const documentElement = React.createElement(EnhancedReportDocument, {
			data: reportData,
		});
		const pdfStream = await renderToStream(documentElement as any);

		// Convert stream to buffer
		const chunks: Buffer[] = [];
		for await (const chunk of pdfStream) {
			chunks.push(Buffer.from(chunk));
		}
		const pdfBuffer = Buffer.concat(chunks);

		// Store PDF file in the public directory
		const reportsDir = path.join(process.cwd(), "public", "reports");
		if (!fs.existsSync(reportsDir)) {
			fs.mkdirSync(reportsDir, { recursive: true });
		}

		const pdfFileName = `report_${reportId}.pdf`;
		const pdfPath = path.join(reportsDir, pdfFileName);

		fs.writeFileSync(pdfPath, pdfBuffer);

		// Try to update the report document with PDF file path if it exists
		try {
			await tablesDB.updateRow({
				databaseId: appwriteConfig.databaseId,
				collectionId: appwriteConfig.reportsCollectionId,
				documentId: reportId,
				data: {
					pdfFilePath: `/reports/${pdfFileName}`,
					pdfGenerated: true,
				},
			});
		} catch (updateError) {
			console.log(
				"Report document not found, will be updated when report is created:",
				updateError,
			);
		}

		return NextResponse.json({
			success: true,
			pdfPath: `/reports/${pdfFileName}`,
			message: "PDF generated successfully with react-pdf",
		});
	} catch (error) {
		console.error("Error generating PDF with react-pdf:", error);
		return NextResponse.json(
			{
				error: "Failed to generate PDF",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
