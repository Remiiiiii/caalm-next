#!/usr/bin/env node
/**
 * Backfill entityType/entityId/dueAt on existing notification rows by parsing
 * their legacy `metadata` JSON blob.
 *
 * Shapes seen in metadata (see notifications-split-view-implementation-spec.md §2):
 *   { entityType, entityId, daysUntil }    -> maps directly, plus dueAt from expiryDate if present
 *   { contractName, expiryDate, ... }      -> sets dueAt only (no id to link)
 *   { contractId, dueAt?, ... }            -> approval-SLA notifications (ApprovalSlaService);
 *                                              entityType "contract", entityId = contractId
 *   { licenseId, ... }                     -> same, entityType "license"
 * A row with both a contractId/licenseId AND a fileId (file-shared-in-contract-context)
 * is left alone — the id isn't necessarily the notification's real subject.
 * Anything else is left alone.
 *
 * Usage:
 *   node scripts/backfill-notification-entities.mjs           # dry run
 *   node scripts/backfill-notification-entities.mjs --apply   # write to caalm-dev
 */

import path from "node:path";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(import.meta.dirname, "..");
loadEnv({ path: path.join(ROOT, ".env.local") });

const DATABASE_ID =
	process.env.PROD_APPWRITE_DATABASE_ID ||
	process.env.NEXT_PUBLIC_APPWRITE_DATABASE;
const TABLE_ID =
	process.env.NEXT_PUBLIC_APPWRITE_NOTIFICATIONS_COLLECTION || "notifications";
const ENDPOINT = (
	process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ||
	"https://nyc.cloud.appwrite.io/v1"
).replace(/\/$/, "");
const PROJECT = process.env.NEXT_PUBLIC_APPWRITE_PROJECT;
const API_KEY =
	process.env.NEXT_APPWRITE_API_KEY || process.env.NEXT_APPWRITE_KEY;

const APPLY = process.argv.includes("--apply");
const PAGE = 100;

if (!DATABASE_ID || !PROJECT || !API_KEY) {
	console.error(
		"Missing NEXT_PUBLIC_APPWRITE_DATABASE, NEXT_PUBLIC_APPWRITE_PROJECT or NEXT_APPWRITE_API_KEY in .env.local",
	);
	process.exit(1);
}

async function appwrite(pathname, { method = "GET", body } = {}) {
	const res = await fetch(`${ENDPOINT}${pathname}`, {
		method,
		headers: {
			"Content-Type": "application/json",
			"X-Appwrite-Project": PROJECT,
			"X-Appwrite-Key": API_KEY,
		},
		body: body ? JSON.stringify(body) : undefined,
	});

	const text = await res.text();
	let json;
	try {
		json = text ? JSON.parse(text) : {};
	} catch {
		json = { message: text };
	}

	if (!res.ok) {
		const message = json.message || json.error || text || res.statusText;
		throw new Error(`${method} ${pathname} failed (${res.status}): ${message}`);
	}

	return json;
}

function parseMetadata(raw) {
	if (!raw || typeof raw !== "string") return null;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

function deriveUpdate(row) {
	if (row.entityType || row.entityId || row.dueAt) return null; // already backfilled
	const meta = parseMetadata(row.metadata);
	if (!meta || typeof meta !== "object") return null;

	if (
		typeof meta.entityType === "string" &&
		typeof meta.entityId === "string"
	) {
		const data = { entityType: meta.entityType, entityId: meta.entityId };
		if (typeof meta.expiryDate === "string") data.dueAt = meta.expiryDate;
		return data;
	}

	if (typeof meta.expiryDate === "string") {
		return { dueAt: meta.expiryDate };
	}

	// Approval-SLA notifications (ApprovalSlaService): metadata carries
	// contractId/licenseId directly, never entityType/entityId. Skip the rare
	// row that also names a fileId — that id isn't necessarily this
	// notification's real subject.
	if (typeof meta.fileId !== "string") {
		if (typeof meta.contractId === "string") {
			const data = { entityType: "contract", entityId: meta.contractId };
			if (typeof meta.dueAt === "string") data.dueAt = meta.dueAt;
			return data;
		}
		if (typeof meta.licenseId === "string") {
			const data = { entityType: "license", entityId: meta.licenseId };
			if (typeof meta.dueAt === "string") data.dueAt = meta.dueAt;
			return data;
		}
	}

	return null;
}

async function main() {
	let offset = 0;
	let updated = 0;
	let skipped = 0;
	for (;;) {
		const limitQuery = encodeURIComponent(
			JSON.stringify({ method: "limit", values: [PAGE] }),
		);
		const offsetQuery = encodeURIComponent(
			JSON.stringify({ method: "offset", values: [offset] }),
		);
		const page = await appwrite(
			`/databases/${DATABASE_ID}/collections/${TABLE_ID}/documents?queries[]=${limitQuery}&queries[]=${offsetQuery}`,
		);
		const rows = page.documents || [];

		for (const row of rows) {
			const update = deriveUpdate(row);
			if (!update) {
				skipped += 1;
				continue;
			}
			console.log(
				APPLY ? "Updating" : "Would update",
				row.$id,
				JSON.stringify(update),
			);
			if (APPLY) {
				await appwrite(
					`/databases/${DATABASE_ID}/collections/${TABLE_ID}/documents/${row.$id}`,
					{ method: "PATCH", body: { data: update } },
				);
			}
			updated += 1;
		}
		if (rows.length < PAGE) break;
		offset += PAGE;
	}
	console.log(
		`${APPLY ? "Updated" : "Would update"} ${updated} notifications, skipped ${skipped}.`,
	);
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
