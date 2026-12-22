import { listFindings } from "@/lib/audit-upload/store";

/** Findings still needing attention — not yet rectified, closed, or accepted as a known risk. */
const OPEN_FINDING_STATUSES = new Set(["draft", "confirmed", "disputed"]);

/** Org-wide open-finding count for the daily brief's stat row. */
export async function getOpenAuditFindingsCount(
	orgId: string,
): Promise<number> {
	try {
		const findings = await listFindings({ orgId, limit: 500 });
		return findings.filter((f) => OPEN_FINDING_STATUSES.has(f.status)).length;
	} catch {
		return 0;
	}
}
