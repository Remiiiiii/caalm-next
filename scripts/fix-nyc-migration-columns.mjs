#!/usr/bin/env node
/**
 * Diff two Appwrite schemas and recreate missing columns on the target.
 * Post-cutover default: both sides are caalm-nyc (`6b1975b5001f8cf20c6a`).
 * The legacy FRA NextJs project was retired; set SOURCE_* only if you still
 * need a custom source project.
 *
 * Uses TablesDB (/tablesdb) so new Console keys (tables.* only) work.
 * Relationship columns last. Oversized string columns become longtext
 * to dodge MySQL 65535-byte row width.
 *
 * Usage:
 *   $env:NYC_APPWRITE_API_KEY = 'your-nyc-key'   # caalm-nyc target key
 *   node scripts/fix-nyc-migration-columns.mjs
 *   node scripts/fix-nyc-migration-columns.mjs --apply
 *
 * Source key default: NEXT_APPWRITE_API_KEY from .env.local (caalm-nyc).
 * Does not print API keys.
 */

import path from "node:path";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(import.meta.dirname, "..");
loadEnv({ path: path.join(ROOT, ".env.local") });

const APPLY = process.argv.includes("--apply");
const DATABASES = ["685ed87c0009d8189fc7", "caalm-demo"];

function cleanSecret(value) {
	if (!value) return "";
	let v = String(value).trim().replace(/^["']|["']$/g, "");
	// Common paste mistake: leftover placeholder glued to the real key
	const glued = v.match(/paste-the-key-here(standard_.+)$/i);
	if (glued) v = glued[1];
	if (/^paste-the-key-here$/i.test(v)) return "";
	return v;
}

function keyMeta(key) {
	const k = cleanSecret(key);
	return { len: k.length, prefix: k.slice(0, 12) || "(empty)" };
}

const FRA = {
	name: "SOURCE",
	endpoint: (
		process.env.SOURCE_APPWRITE_ENDPOINT ||
		process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ||
		"https://nyc.cloud.appwrite.io/v1"
	).replace(/\/$/, ""),
	project: cleanSecret(
		process.env.SOURCE_APPWRITE_PROJECT ||
			process.env.NEXT_PUBLIC_APPWRITE_PROJECT ||
			"6b1975b5001f8cf20c6a",
	),
	key: cleanSecret(
		process.env.SOURCE_APPWRITE_API_KEY ||
			process.env.FRA_APPWRITE_API_KEY ||
			process.env.NEXT_APPWRITE_API_KEY ||
			process.env.NEXT_APPWRITE_KEY,
	),
};

const NYC = {
	name: "caalm-nyc",
	endpoint: "https://nyc.cloud.appwrite.io/v1",
	project: "6b1975b5001f8cf20c6a",
	key: cleanSecret(
		process.env.NYC_APPWRITE_API_KEY ||
			process.env.NEXT_APPWRITE_API_KEY ||
			process.env.NEXT_APPWRITE_KEY,
	),
};

if (!FRA.project || !FRA.key) {
	console.error(
		"Missing source project/key. Set NEXT_APPWRITE_API_KEY (caalm-nyc) or SOURCE_APPWRITE_*",
		FRA.project || "(no project)",
	);
	process.exit(1);
}
if (!NYC.key) {
	console.error(
		"Set NYC_APPWRITE_API_KEY or NEXT_APPWRITE_API_KEY to the caalm-nyc server key. Do not leave paste-the-key-here in the value.",
	);
	process.exit(1);
}

/** Large string attrs that should land as longtext to stay under row width. */
const FORCE_LONGTEXT_KEYS = new Set([
	"changes",
	"metadata",
	"payload",
	"raw",
	"body",
	"content",
	"data",
	"details",
	"snapshot",
	"diff",
	"auditTrailJson",
]);

/** Retired Files collection id → current Files table (same as sync-demo). */
const RELATIONSHIP_TARGET_EXCEPTIONS = {
	"685ed9e90020d8f09173": "6934a3120033b4a5c4da",
};

async function appwrite(client, pathname, { method = "GET", body } = {}) {
	const res = await fetch(`${client.endpoint}${pathname}`, {
		method,
		headers: {
			"Content-Type": "application/json",
			"X-Appwrite-Project": client.project,
			"X-Appwrite-Key": client.key,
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

/** TablesDB paths: new Console keys only get tables.* (collections.* is hidden). */
async function listAllTables(client, databaseId) {
	const tables = [];
	let cursor = null;
	for (;;) {
		const queries = ['{"method":"limit","values":[100]}'];
		if (cursor) queries.push(`{"method":"cursorAfter","values":["${cursor}"]}`);
		const qs = queries
			.map((q) => `queries[]=${encodeURIComponent(q)}`)
			.join("&");
		const page = await appwrite(
			client,
			`/tablesdb/${databaseId}/tables?${qs}`,
		);
		const batch = page.tables || page.collections || [];
		tables.push(...batch);
		if (batch.length < 100) break;
		cursor = batch[batch.length - 1].$id;
	}
	return tables;
}

function tableColumns(table) {
	return table.columns || table.attributes || [];
}

function estimateRowWidthBytes(attrs) {
	// Rough MySQL InnoDB row-size estimate for Appwrite string attrs.
	let bytes = 0;
	for (const a of attrs) {
		if (a.status && a.status !== "available") continue;
		const t = a.type;
		if (t === "string" || t === "varchar") {
			bytes += Number(a.size) || 0;
		} else if (t === "integer") {
			bytes += 8;
		} else if (t === "double" || t === "float") {
			bytes += 8;
		} else if (t === "boolean") {
			bytes += 1;
		} else if (t === "datetime") {
			bytes += 19;
		}
		// longtext/mediumtext/relationship do not count toward 64k row width the same way
	}
	return bytes;
}

function normalizeAttr(attr) {
	return {
		key: attr.key,
		type: attr.type,
		status: attr.status,
		required: attr.required,
		array: attr.array,
		size: attr.size,
		format: attr.format,
		elements: attr.elements,
		default: attr.default,
		encrypt: attr.encrypt,
		relatedCollection: attr.relatedTable || attr.relatedCollection,
		relationType: attr.relationType,
		twoWay: attr.twoWay,
		twoWayKey: attr.twoWayKey,
		onDelete: attr.onDelete,
		side: attr.side,
	};
}

function shouldUseLongtext(attr, destAttrs) {
	if (attr.type === "longtext" || attr.type === "mediumtext") return attr.type;
	if (attr.type !== "string" && attr.type !== "varchar") return null;
	if (FORCE_LONGTEXT_KEYS.has(attr.key)) return "longtext";
	const size = Number(attr.size) || 0;
	if (size >= 16384) return "longtext";
	const width = estimateRowWidthBytes(destAttrs);
	if (width + size > 60000) return "longtext";
	return null;
}

async function waitForColumn(client, databaseId, tableId, key) {
	for (let i = 0; i < 120; i++) {
		const table = await appwrite(
			client,
			`/tablesdb/${databaseId}/tables/${tableId}`,
		);
		const attr = tableColumns(table).find((a) => a.key === key);
		if (attr?.status === "available") return attr;
		if (attr?.status === "failed") {
			throw new Error(`Column ${key} failed: ${attr.error || "unknown"}`);
		}
		await new Promise((r) => setTimeout(r, 1000));
	}
	throw new Error(`Timeout waiting for column ${key}`);
}

async function createColumn(client, databaseId, tableId, attr, destAttrs) {
	const base = `/tablesdb/${databaseId}/tables/${tableId}/columns`;
	const longtextType = shouldUseLongtext(attr, destAttrs);

	if (longtextType && (attr.type === "string" || attr.type === "varchar")) {
		console.log(
			`  -> creating ${attr.key} as ${longtextType} (was string size=${attr.size})`,
		);
		await appwrite(client, `${base}/${longtextType}`, {
			method: "POST",
			body: {
				key: attr.key,
				required: attr.required,
				array: attr.array || false,
				...(attr.default != null ? { default: attr.default } : {}),
				...(attr.encrypt != null ? { encrypt: attr.encrypt } : {}),
			},
		});
		await waitForColumn(client, databaseId, tableId, attr.key);
		return;
	}

	switch (attr.type) {
		case "varchar":
		case "string": {
			const body = {
				key: attr.key,
				size: attr.size,
				required: attr.required,
				array: attr.array || false,
			};
			if (attr.default != null) body.default = attr.default;
			if (attr.encrypt != null) body.encrypt = attr.encrypt;
			if (attr.format === "email") {
				await appwrite(client, `${base}/email`, {
					method: "POST",
					body: { ...body, size: undefined },
				});
			} else if (attr.format === "url") {
				await appwrite(client, `${base}/url`, {
					method: "POST",
					body: { ...body, size: undefined },
				});
			} else if (attr.format === "enum") {
				await appwrite(client, `${base}/enum`, {
					method: "POST",
					body: { ...body, elements: attr.elements },
				});
			} else {
				await appwrite(client, `${base}/string`, { method: "POST", body });
			}
			break;
		}
		case "integer":
			await appwrite(client, `${base}/integer`, {
				method: "POST",
				body: {
					key: attr.key,
					required: attr.required,
					array: attr.array || false,
				},
			});
			break;
		case "double":
		case "float":
			await appwrite(client, `${base}/float`, {
				method: "POST",
				body: {
					key: attr.key,
					required: attr.required,
					array: attr.array || false,
				},
			});
			break;
		case "boolean":
			await appwrite(client, `${base}/boolean`, {
				method: "POST",
				body: {
					key: attr.key,
					required: attr.required,
					array: attr.array || false,
				},
			});
			break;
		case "datetime":
			await appwrite(client, `${base}/datetime`, {
				method: "POST",
				body: {
					key: attr.key,
					required: attr.required,
					array: attr.array || false,
				},
			});
			break;
		case "mediumtext":
		case "longtext":
			await appwrite(client, `${base}/${attr.type}`, {
				method: "POST",
				body: {
					key: attr.key,
					required: attr.required,
					array: attr.array || false,
				},
			});
			break;
		case "relationship": {
			const relatedTableId =
				RELATIONSHIP_TARGET_EXCEPTIONS[attr.relatedCollection] ||
				attr.relatedCollection;
			await appwrite(client, `${base}/relationship`, {
				method: "POST",
				body: {
					key: attr.key,
					relatedTableId,
					type: attr.relationType,
					twoWay: attr.twoWay || false,
					twoWayKey: attr.twoWayKey,
					onDelete: attr.onDelete,
				},
			});
			break;
		}
		default:
			throw new Error(`Unsupported type ${attr.type} (${attr.key})`);
	}

	await waitForColumn(client, databaseId, tableId, attr.key);
}

async function probeClient(client) {
	const meta = keyMeta(client.key);
	try {
		await appwrite(
			client,
			`/databases?queries[]=${encodeURIComponent('{"method":"limit","values":[1]}')}`,
		);
		console.log(
			`OK ${client.name}: project=${client.project} key=${meta.prefix}… len=${meta.len}`,
		);
	} catch (e) {
		console.error(
			`FAIL ${client.name}: project=${client.project} key=${meta.prefix}… len=${meta.len}`,
		);
		console.error(`  ${e.message}`);
		throw e;
	}
}

async function main() {
	console.log(`Mode: ${APPLY ? "APPLY" : "dry-run"}`);
	console.log(`FRA project: ${FRA.project}`);
	console.log(`NYC project: ${NYC.project}`);
	console.log("Probing API keys…");
	await probeClient(FRA);
	await probeClient(NYC);

	const missing = [];
	const widthReports = [];

	for (const databaseId of DATABASES) {
		console.log(`\n=== database ${databaseId} ===`);
		let fraCols;
		let nycCols;
		try {
			fraCols = await listAllTables(FRA, databaseId);
		} catch (e) {
			console.error(`Skip ${databaseId} (FRA read): ${e.message}`);
			continue;
		}
		try {
			nycCols = await listAllTables(NYC, databaseId);
		} catch (e) {
			console.error(`Skip ${databaseId} (NYC read): ${e.message}`);
			continue;
		}

		const nycById = new Map(nycCols.map((c) => [c.$id, c]));

		for (const fraTable of fraCols) {
			const nycTable = nycById.get(fraTable.$id);
			if (!nycTable) {
				console.log(`MISSING TABLE: ${fraTable.name} (${fraTable.$id})`);
				continue;
			}

			const nycKeys = new Set(tableColumns(nycTable).map((a) => a.key));
			const fraAttrs = tableColumns(fraTable).map(normalizeAttr);
			const nycAttrs = tableColumns(nycTable).map(normalizeAttr);

			const fraWidth = estimateRowWidthBytes(fraAttrs);
			const nycWidth = estimateRowWidthBytes(nycAttrs);
			if (fraWidth > 50000 || nycWidth > 50000) {
				widthReports.push({
					databaseId,
					table: fraTable.name,
					tableId: fraTable.$id,
					fraWidth,
					nycWidth,
					fraAttrCount: fraAttrs.length,
					nycAttrCount: nycAttrs.length,
				});
			}

			for (const attr of fraAttrs) {
				if (attr.side === "child") continue; // created via two-way parent
				if (nycKeys.has(attr.key)) continue;
				missing.push({
					databaseId,
					tableId: fraTable.$id,
					tableName: fraTable.name,
					attribute: attr,
					nycAttrs,
				});
			}
		}
	}

	console.log("\n--- Wide tables (estimated string row width) ---");
	for (const w of widthReports.sort((a, b) => b.nycWidth - a.nycWidth)) {
		console.log(
			`${w.table} (${w.tableId}): FRA≈${w.fraWidth} NYC≈${w.nycWidth} attrs ${w.nycAttrCount}/${w.fraAttrCount}`,
		);
	}

	const nonRel = missing.filter((m) => m.attribute.type !== "relationship");
	const rel = missing.filter((m) => m.attribute.type === "relationship");

	console.log(`\n--- Missing columns: ${missing.length} (${nonRel.length} non-rel, ${rel.length} relationship) ---`);
	for (const m of [...nonRel, ...rel]) {
		const a = m.attribute;
		console.log(
			`${m.databaseId} / ${m.tableName}.${a.key} type=${a.type} size=${a.size ?? "-"} related=${a.relatedCollection ?? "-"}`,
		);
	}

	if (!APPLY) {
		console.log("\nDry run only. Re-run with --apply to create missing columns.");
		return;
	}

	console.log("\n--- Applying non-relationship columns first ---");
	for (const m of nonRel) {
		try {
			console.log(`CREATE ${m.tableName}.${m.attribute.key}`);
			await createColumn(
				NYC,
				m.databaseId,
				m.tableId,
				m.attribute,
				m.nycAttrs,
			);
			console.log(`  OK ${m.tableName}.${m.attribute.key}`);
		} catch (e) {
			console.error(`  FAIL ${m.tableName}.${m.attribute.key}: ${e.message}`);
		}
	}

	console.log("\n--- Applying relationship columns ---");
	for (const m of rel) {
		try {
			console.log(`CREATE REL ${m.tableName}.${m.attribute.key}`);
			await createColumn(
				NYC,
				m.databaseId,
				m.tableId,
				m.attribute,
				m.nycAttrs,
			);
			console.log(`  OK ${m.tableName}.${m.attribute.key}`);
		} catch (e) {
			console.error(`  FAIL ${m.tableName}.${m.attribute.key}: ${e.message}`);
		}
	}

	console.log("\nDone.");
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
