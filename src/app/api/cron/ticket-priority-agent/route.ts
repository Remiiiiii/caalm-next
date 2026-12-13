import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron/is-authorized-cron";
import { suggestTicketPriorities } from "@/lib/tickets/ticket-priority-agent.service";

export async function GET(request: NextRequest) {
	if (!isAuthorizedCron(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	try {
		const result = await suggestTicketPriorities();
		return NextResponse.json({
			success: true,
			...result,
			timestamp: new Date().toISOString(),
		});
	} catch (error) {
		console.error("[SERVER] GET /api/cron/ticket-priority-agent:", error);
		return NextResponse.json(
			{ error: "Failed to suggest ticket priorities" },
			{ status: 500 },
		);
	}
}
