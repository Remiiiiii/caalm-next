import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron/is-authorized-cron";
import { purgeExpiredMailDeletedItems } from "@/lib/mail/deleted-items";

/**
 * Hard-delete CAALM mail_deleted_items rows older than 30 days.
 * Does not touch Gmail/Outlook trash.
 */
export async function GET(request: NextRequest) {
	if (!isAuthorizedCron(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	try {
		let totalDeleted = 0;
		let cutoffDate = "";
		// Batches until empty so a large backlog clears in one cron run.
		for (let i = 0; i < 20; i += 1) {
			const result = await purgeExpiredMailDeletedItems(100);
			cutoffDate = result.cutoffDate;
			totalDeleted += result.deleted;
			if (result.deleted === 0) break;
		}

		console.log(
			`[SERVER] cleanup-deleted-mail: purged ${totalDeleted} rows (cutoff ${cutoffDate})`,
		);

		return NextResponse.json({
			success: true,
			deleted: totalDeleted,
			cutoffDate,
		});
	} catch (error) {
		console.error("[SERVER] GET /api/cron/cleanup-deleted-mail:", error);
		return NextResponse.json(
			{ error: "Cleanup of deleted mail failed" },
			{ status: 500 },
		);
	}
}
