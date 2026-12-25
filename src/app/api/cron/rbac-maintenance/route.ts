import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cron/is-authorized-cron";
import { cleanupExpiredAccess, SYSTEM_ACTOR } from "@/lib/rbac/expiry-cleanup";
import { listScimEnabledConnections } from "@/lib/sso/connections";
import { runScimSync } from "@/lib/sso/scim-sync";

/**
 * Nightly access hygiene: remove expired temporary access (with audit
 * entries) and run SCIM directory sync for Enterprise orgs that use it.
 */
export async function GET(request: NextRequest) {
	if (!isAuthorizedCron(request)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	try {
		const expiry = await cleanupExpiredAccess();
		const scim: Array<{ orgId: string; ok: boolean }> = [];
		let connections: Awaited<ReturnType<typeof listScimEnabledConnections>> =
			[];
		try {
			connections = await listScimEnabledConnections();
		} catch (error) {
			console.error("[cron/rbac-maintenance] Could not list SCIM orgs:", error);
		}
		for (const connection of connections) {
			try {
				await runScimSync({ orgId: connection.orgId, actor: SYSTEM_ACTOR });
				scim.push({ orgId: connection.orgId, ok: true });
			} catch (error) {
				console.error(
					"[cron/rbac-maintenance] SCIM sync failed for org:",
					connection.orgId,
					error,
				);
				scim.push({ orgId: connection.orgId, ok: false });
			}
		}
		return NextResponse.json({ success: true, expiry, scim });
	} catch (error) {
		console.error("[cron/rbac-maintenance] Failed:", error);
		return NextResponse.json(
			{ success: false, error: "Access maintenance failed" },
			{ status: 500 },
		);
	}
}
