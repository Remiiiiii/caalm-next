import { GoogleGenerativeAI } from "@google/generative-ai";
import { ID, Query } from "node-appwrite";
import { extractJsonObjectFromModelText } from "@/lib/ai/contractTypeSuggestionSchema";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { writeRowWithSchemaDriftRecovery } from "@/lib/appwrite/schemaDriftRecovery";
import { daysUntilExpiry } from "@/lib/renewals/autoRenew";
import { shouldSendExpiryNotice } from "@/lib/renewals/expiryNotice";
import { excludeSoftDeletedQuery } from "@/lib/soft-delete";
import { getOrganizationTimezone } from "@/lib/timezone/org";

const apiKey = process.env.GOOGLE_API_KEY || "";
const genAI = new GoogleGenerativeAI(apiKey);
const jsonModel = genAI.getGenerativeModel({
	model: "gemini-3.5-flash-lite",
	generationConfig: {
		responseMimeType: "application/json",
		temperature: 0.3,
		maxOutputTokens: 300,
	},
});

async function generatePrepNote(fields: {
	name: string;
	kind: "contract" | "license";
	cost?: unknown;
	type?: unknown;
	department?: unknown;
	compliance?: unknown;
	daysUntil: number;
}): Promise<string | null> {
	if (!apiKey) return null;

	const prompt = `Write a 2-3 sentence renewal prep note for whoever is about to renew this ${fields.kind}.
Only use the facts given below. Flag anything worth checking before renewing (cost change, compliance status, type). Do not invent numbers or terms not given.

Name: ${fields.name}
Type: ${fields.type ?? "unspecified"}
Department: ${fields.department ?? "unspecified"}
Cost: ${fields.cost ?? "unspecified"}
Compliance status: ${fields.compliance ?? "unspecified"}
Days until expiry: ${fields.daysUntil}

Return JSON only: {"note": "..."}`;

	try {
		const result = await jsonModel.generateContent(prompt);
		const parsed = JSON.parse(
			extractJsonObjectFromModelText(result.response.text() || "{}"),
		);
		return typeof parsed.note === "string" ? parsed.note.slice(0, 1000) : null;
	} catch (error) {
		console.error("[SERVER] generatePrepNote failed:", error);
		return null;
	}
}

/**
 * Writes a renewalPrepNote for every license newly inside its own
 * renewalNoticeDays notice window — the same trigger point
 * checkDocumentExpirations uses for the plain expiry reminder, so a prep
 * note lands on the same day as that reminder instead of inventing a new
 * schedule. Additive only: never touches the license's own fields.
 */
export async function generateLicenseRenewalPrepNotes(): Promise<{
	scanned: number;
	updated: number;
}> {
	const { tablesDB } = await createAdminClient();
	const databaseId = appwriteConfig.databaseId;
	const tableId = appwriteConfig.licensesCollectionId;
	if (!databaseId || !tableId) return { scanned: 0, updated: 0 };

	const { rows } = await tablesDB.listRows({
		databaseId,
		tableId,
		queries: [
			excludeSoftDeletedQuery("licenses"),
			Query.isNotNull("licenseExpiryDate"),
			Query.limit(500),
		],
	});

	const now = new Date();
	let updated = 0;
	for (const row of rows as Array<Record<string, unknown>>) {
		if (String(row.status || "").toLowerCase() === "expired") continue;
		const orgId = typeof row.orgId === "string" ? row.orgId : null;
		const timeZone = await getOrganizationTimezone(orgId);
		const daysUntil = daysUntilExpiry(
			row.licenseExpiryDate as string,
			now,
			timeZone,
		);
		if (!shouldSendExpiryNotice(daysUntil, row.renewalNoticeDays as number)) {
			continue;
		}

		const note = await generatePrepNote({
			name: (row.licenseName as string) || "Untitled license",
			kind: "license",
			cost: row.cost,
			type: row.licenseType,
			department: row.division,
			compliance: row.compliance,
			daysUntil,
		});
		if (!note) continue;

		await tablesDB.updateRow({
			databaseId,
			tableId,
			rowId: String(row.$id),
			data: {
				renewalPrepNote: note,
				renewalPrepGeneratedAt: new Date().toISOString(),
			},
		});
		updated += 1;
	}

	return { scanned: rows.length, updated };
}

/**
 * Writes a renewalPrepNote for every contract newly inside its own
 * renewalNoticeDays notice window, same trigger point as the license version
 * above. The base Contracts table is at Appwrite's column limit, so the note
 * lands on its existing one-to-one enterprise-metadata side table instead
 * (keyed by contractId) — the same side table notification.actions.ts and
 * src/lib/esign/resource.ts already use for other additive contract data.
 */
export async function generateContractRenewalPrepNotes(): Promise<{
	scanned: number;
	updated: number;
}> {
	const { tablesDB } = await createAdminClient();
	const databaseId = appwriteConfig.databaseId;
	const contractsTableId = appwriteConfig.contractsCollectionId;
	const metadataTableId =
		appwriteConfig.contractsEnterpriseMetadataCollectionId ||
		appwriteConfig.contractExtensionsCollectionId;
	if (!databaseId || !contractsTableId || !metadataTableId) {
		return { scanned: 0, updated: 0 };
	}

	const { rows } = await tablesDB.listRows({
		databaseId,
		tableId: contractsTableId,
		queries: [
			excludeSoftDeletedQuery(),
			Query.isNotNull("contractExpiryDate"),
			Query.limit(500),
		],
	});

	const now = new Date();
	let updated = 0;
	for (const row of rows as Array<Record<string, unknown>>) {
		const orgId = typeof row.orgId === "string" ? row.orgId : undefined;
		const timeZone = await getOrganizationTimezone(orgId ?? null);
		const daysUntil = daysUntilExpiry(
			row.contractExpiryDate as string,
			now,
			timeZone,
		);
		if (!shouldSendExpiryNotice(daysUntil, row.renewalNoticeDays as number)) {
			continue;
		}

		const note = await generatePrepNote({
			name: (row.contractName as string) || "Untitled contract",
			kind: "contract",
			cost: row.amount,
			type: row.contractType,
			department: row.division,
			compliance: row.compliance,
			daysUntil,
		});
		if (!note) continue;

		const contractId = String(row.$id);
		const existing = await tablesDB.listRows({
			databaseId,
			tableId: metadataTableId,
			queries: [Query.equal("contractId", contractId), Query.limit(1)],
		});
		const existingRow = existing.rows?.[0] as { $id?: string } | undefined;
		const fields = {
			renewalPrepNote: note,
			renewalPrepGeneratedAt: new Date().toISOString(),
		};

		if (existingRow?.$id) {
			await writeRowWithSchemaDriftRecovery({
				tablesDB,
				mode: "update",
				databaseId,
				tableId: metadataTableId,
				rowId: existingRow.$id,
				data: fields,
			});
		} else {
			await writeRowWithSchemaDriftRecovery({
				tablesDB,
				mode: "create",
				databaseId,
				tableId: metadataTableId,
				rowId: ID.unique(),
				data: { contractId, ...(orgId ? { orgId } : {}), ...fields },
			});
		}
		updated += 1;
	}

	return { scanned: rows.length, updated };
}
