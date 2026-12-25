import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { analyzeContractDocument } from "@/lib/ai/contract-assistant";
import {
	type AIAnalysisRequest,
	contractAnalyzer,
} from "@/lib/ai-contract-analyzer";
import { requirePermission } from "@/lib/rbac/middleware";

export async function POST(request: NextRequest) {
	const denied = await requirePermission(request, {
		permission: PERMISSIONS.AI.DOCUMENT_ANALYSIS,
	});
	if (denied) return denied;

	let body: AIAnalysisRequest | null = null;

	try {
		body = await request.json();

		if (!body) {
			return NextResponse.json(
				{ error: "Invalid request body" },
				{ status: 400 },
			);
		}

		if (!body.content) {
			return NextResponse.json(
				{ error: "Contract content is required" },
				{ status: 400 },
			);
		}

		console.log("Contract Analysis Request:", {
			contentLength: body.content.length,
			contractTitle: body.contractTitle,
			contractType: body.contractType,
			analysisType: body.analysisType,
		});

		// Perform AI analysis
		const analysis = await contractAnalyzer.analyzeContract(body);

		console.log("Contract Analysis Completed:", {
			keyTermsCount: analysis.keyTerms.length,
			datesCount: analysis.importantDates.length,
			partiesCount: analysis.parties.length,
			risksCount: analysis.risks.length,
			confidence: analysis.confidence,
		});

		const assistant = await analyzeContractDocument({
			fileName: body.contractTitle || "Contract",
			fileContent: body.content,
		});

		return NextResponse.json({
			success: true,
			analysis,
			starterPrompts: assistant.starterPrompts,
			suggestedQuestions: assistant.suggestedQuestions,
			timestamp: new Date().toISOString(),
		});
	} catch (error) {
		console.error("Contract analysis API error:", error);

		if (!body) {
			return NextResponse.json(
				{ error: "Invalid request body" },
				{ status: 400 },
			);
		}

		// If AI analysis fails, try fallback analysis
		try {
			const fallbackAnalysis = contractAnalyzer.generateFallbackAnalysis(
				body.content,
				{
					noticeId: "",
					title: body.contractTitle ?? "",
					type: body.contractType ?? "",
					postedDate: "",
				},
			);

			const assistant = await analyzeContractDocument({
				fileName: body.contractTitle || "Contract",
				fileContent: body.content,
			});

			return NextResponse.json({
				success: true,
				analysis: fallbackAnalysis,
				starterPrompts: assistant.starterPrompts,
				suggestedQuestions: assistant.suggestedQuestions,
				fallback: true,
				error:
					error instanceof Error
						? error.message
						: "AI analysis failed, using fallback",
				timestamp: new Date().toISOString(),
			});
		} catch (fallbackError) {
			console.error("Fallback analysis also failed:", fallbackError);

			return NextResponse.json(
				{
					error: "Contract analysis failed",
					details: error instanceof Error ? error.message : "Unknown error",
					fallback: false,
				},
				{ status: 500 },
			);
		}
	}
}

export async function GET(request: NextRequest) {
	const denied = await requirePermission(request, {
		permission: PERMISSIONS.AI.DOCUMENT_ANALYSIS,
	});
	if (denied) return denied;

	return NextResponse.json(
		{
			message: "Contract Analysis API",
			endpoints: {
				POST: "/api/contract-analysis",
				description: "Analyze contract content using AI",
				body: {
					content: "string (required)",
					contractTitle: "string (optional)",
					contractType: "string (optional)",
					analysisType: "comprehensive|financial|compliance|risk (optional)",
				},
			},
		},
		{ status: 200 },
	);
}
