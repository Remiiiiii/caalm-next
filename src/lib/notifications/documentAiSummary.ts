import { ID, Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";

/**
 * One-row-per-entity AI summary captured at contract/license upload (see
 * `document_ai_summaries` table — contracts has no room left in its own
 * schema for a new column, so this lives in a small lookup table instead).
 */
export async function getDocumentAiSummary(
	entityType: "contract" | "license",
	entityId: string,
): Promise<string | null> {
	try {
		const { tablesDB } = await createAdminClient();
		const res = await tablesDB.listRows({
			databaseId: appwriteConfig.databaseId!,
			tableId: appwriteConfig.documentAiSummariesCollectionId!,
			queries: [
				Query.equal("entityType", entityType),
				Query.equal("entityId", entityId),
				Query.limit(1),
			],
		});
		const summary = res.rows?.[0]?.summary;
		return typeof summary === "string" && summary.trim() ? summary.trim() : null;
	} catch {
		return null;
	}
}

/**
 * Persist the (possibly user-edited) AI summary once the contract/license's
 * final $id is known at creation time. Best-effort — a failure here shouldn't
 * block the upload.
 */
export async function saveDocumentAiSummary(
	entityType: "contract" | "license",
	entityId: string,
	summary: string,
): Promise<void> {
	const trimmed = summary.trim();
	if (!trimmed) return;
	try {
		const { tablesDB } = await createAdminClient();
		await tablesDB.createRow({
			databaseId: appwriteConfig.databaseId!,
			tableId: appwriteConfig.documentAiSummariesCollectionId!,
			rowId: ID.unique(),
			data: { entityType, entityId, summary: trimmed.slice(0, 500) },
		});
	} catch (error) {
		console.warn(`Failed to save AI summary for ${entityType} ${entityId}:`, error);
	}
}
