import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron/is-authorized-cron";
import { triagePendingNewsArticles } from "@/lib/news/ingest/triage";

export async function GET(request: NextRequest) {
	if (!isAuthorizedCron(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	try {
		const result = await triagePendingNewsArticles();
		return NextResponse.json({
			success: true,
			...result,
			timestamp: new Date().toISOString(),
		});
	} catch (error) {
		console.error("[SERVER] GET /api/cron/news-triage:", error);
		return NextResponse.json(
			{ error: "Failed to triage news articles" },
			{ status: 500 },
		);
	}
}
