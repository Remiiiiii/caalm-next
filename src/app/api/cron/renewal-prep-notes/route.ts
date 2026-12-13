import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron/is-authorized-cron";
import {
	generateContractRenewalPrepNotes,
	generateLicenseRenewalPrepNotes,
} from "@/lib/renewals/renewal-prep";

export async function GET(request: NextRequest) {
	if (!isAuthorizedCron(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	try {
		const [contracts, licenses] = await Promise.all([
			generateContractRenewalPrepNotes(),
			generateLicenseRenewalPrepNotes(),
		]);
		return NextResponse.json({
			success: true,
			contracts,
			licenses,
			timestamp: new Date().toISOString(),
		});
	} catch (error) {
		console.error("[SERVER] GET /api/cron/renewal-prep-notes:", error);
		return NextResponse.json(
			{ error: "Failed to generate renewal prep notes" },
			{ status: 500 },
		);
	}
}
