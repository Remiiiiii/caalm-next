#!/usr/bin/env node
/**
 * Inventory caalm-nyc Appwrite resources (storage, functions, messaging, auth).
 * Legacy FRA NextJs project was retired after the NYC cutover; this script no
 * longer compares two regions. Does not print secrets.
 *
 * Needs NYC_APPWRITE_API_KEY or NEXT_APPWRITE_API_KEY.
 *
 *   node scripts/inventory-nyc-migration-gaps.mjs
 */
import path from "node:path";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(import.meta.dirname, "..");
loadEnv({ path: path.join(ROOT, ".env.local") });

function clean(v) {
	if (!v) return "";
	return String(v).trim().replace(/^["']|["']$/g, "");
}

const NYC = {
	name: "caalm-nyc",
	endpoint: "https://nyc.cloud.appwrite.io/v1",
	project: "6b1975b5001f8cf20c6a",
	key: clean(
		process.env.NYC_APPWRITE_API_KEY ||
			process.env.NEXT_APPWRITE_API_KEY ||
			process.env.NEXT_APPWRITE_KEY,
	),
};

async function aw(client, pathname) {
	const res = await fetch(`${client.endpoint}${pathname}`, {
		headers: {
			"Content-Type": "application/json",
			"X-Appwrite-Project": client.project,
			"X-Appwrite-Key": client.key,
		},
	});
	const text = await res.text();
	let json;
	try {
		json = text ? JSON.parse(text) : {};
	} catch {
		json = { message: text.slice(0, 200) };
	}
	if (!res.ok) {
		throw new Error(
			`${pathname} ${res.status}: ${json.message || text.slice(0, 160)}`,
		);
	}
	return json;
}

function qLimit(n = 100) {
	return `queries[]=${encodeURIComponent(JSON.stringify({ method: "limit", values: [n] }))}`;
}

async function listAll(client, basePath, arrayKey) {
	const out = [];
	let cursor = null;
	for (;;) {
		const parts = [qLimit(100)];
		if (cursor) {
			parts.push(
				`queries[]=${encodeURIComponent(JSON.stringify({ method: "cursorAfter", values: [cursor] }))}`,
			);
		}
		const page = await aw(client, `${basePath}?${parts.join("&")}`);
		const batch = page[arrayKey] || [];
		out.push(...batch);
		if (batch.length < 100) break;
		cursor = batch[batch.length - 1].$id;
	}
	return out;
}

async function probe(client) {
	if (!client.key) throw new Error(`${client.name}: missing API key env`);
	// databases.read is enough for project ping
	await aw(client, `/databases?${qLimit(1)}`);
	console.log(`OK ${client.name} project=${client.project}`);
}

async function main() {
	if (!NYC.key) {
		console.error(
			"Set NYC_APPWRITE_API_KEY or NEXT_APPWRITE_API_KEY for caalm-nyc (6b1975b5001f8cf20c6a).",
		);
		process.exit(1);
	}
	console.log("Inventory caalm-nyc (6b1975b5001f8cf20c6a)\n");
	await probe(NYC);

	const buckets = await listAll(NYC, "/storage/buckets", "buckets");
	console.log(`\n## Storage buckets (${buckets.length})`);
	for (const b of buckets) {
		const files = await aw(
			NYC,
			`/storage/buckets/${b.$id}/files?${qLimit(1)}`,
		);
		console.log(
			`  - ${b.name} [${b.$id}] files≈${files.total ?? "?"}`,
		);
	}

	const fns = await listAll(NYC, "/functions", "functions");
	console.log(`\n## Functions (${fns.length})`);
	for (const f of fns) console.log(`  - ${f.name} [${f.$id}]`);

	const topics = await listAll(NYC, "/messaging/topics", "topics").catch(
		(e) => {
			console.log(`\n## Messaging topics: ${e.message}`);
			return [];
		},
	);
	console.log(`\n## Messaging topics (${topics.length})`);
	for (const t of topics) console.log(`  - ${t.name || t.$id}`);

	const providers = await listAll(
		NYC,
		"/messaging/providers",
		"providers",
	).catch((e) => {
		console.log(`Messaging providers: ${e.message}`);
		return [];
	});
	console.log(`\n## Messaging providers (${providers.length})`);
	for (const p of providers) console.log(`  - ${p.name || p.$id}`);

	const users = await aw(NYC, `/users?${qLimit(1)}`);
	console.log(`\n## Auth users`);
	console.log(`caalm-nyc total≈${users.total}`);

	const teams = await listAll(NYC, "/teams", "teams");
	console.log(`\n## Teams (${teams.length})`);
	for (const t of teams) console.log(`  - ${t.name || t.$id}`);

	const keys = await aw(NYC, `/projects/${NYC.project}/keys`).catch((e) => ({
		keys: [],
		_err: e.message,
	}));
	console.log(`\n## API keys (names only)`);
	if (keys._err) console.log(`caalm-nyc keys: ${keys._err}`);
	else
		console.log(
			"caalm-nyc:",
			(keys.keys || [])
				.map((k) => `${k.name} (${k.scopes?.length || 0} scopes)`)
				.join(" | ") || "(none)",
		);

	const plats = await aw(NYC, `/projects/${NYC.project}/platforms`);
	const platforms = plats.platforms || [];
	console.log(`\n## Platforms (${platforms.length})`);
	for (const p of platforms) {
		console.log(`  - ${p.hostname || p.name} (${p.name})`);
	}

	console.log(`\n## Notes`);
	console.log(
		"- Canonical project is caalm-nyc (6b1975b5001f8cf20c6a) on nyc.cloud.appwrite.io.",
	);
	console.log(
		"- Legacy FRA NextJs project was retired after cutover; do not recreate it.",
	);
}

main().catch((e) => {
	console.error(e.message || e);
	process.exit(1);
});
