#!/usr/bin/env node
/**
 * Compare FRA NextJs vs caalm-nyc for non-database Appwrite resources.
 * Does not print secrets. Needs FRA_APPWRITE_API_KEY + NYC_APPWRITE_API_KEY
 * (or NEXT_APPWRITE_API_KEY for NYC if already cut over).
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

const FRA = {
	name: "FRA",
	endpoint: "https://fra.cloud.appwrite.io/v1",
	project: "685ed77d00186ae8176b",
	key: clean(process.env.FRA_APPWRITE_API_KEY),
};

const NYC = {
	name: "NYC",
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

function indexById(items) {
	return new Map(items.map((i) => [i.$id, i]));
}

function reportGap(label, fraItems, nycItems, nameFn = (x) => x.name || x.$id) {
	const fra = indexById(fraItems);
	const nyc = indexById(nycItems);
	const missing = [...fra.keys()].filter((id) => !nyc.has(id));
	const extra = [...nyc.keys()].filter((id) => !fra.has(id));
	console.log(`\n## ${label}`);
	console.log(`FRA ${fraItems.length} | NYC ${nycItems.length}`);
	if (missing.length) {
		console.log(`MISSING on NYC (${missing.length}):`);
		for (const id of missing) {
			const item = fra.get(id);
			console.log(`  - ${nameFn(item)} [${id}]`);
		}
	} else {
		console.log("MISSING on NYC: 0");
	}
	if (extra.length) {
		console.log(`Only on NYC (${extra.length}):`);
		for (const id of extra.slice(0, 20)) {
			console.log(`  + ${nameFn(nyc.get(id))} [${id}]`);
		}
	}
	return missing;
}

async function probe(client) {
	if (!client.key) throw new Error(`${client.name}: missing API key env`);
	// databases.read is enough for project ping
	await aw(client, `/databases?${qLimit(1)}`);
	console.log(`OK ${client.name} project=${client.project}`);
}

async function main() {
	console.log("Inventory FRA (NextJs) vs NYC (caalm-nyc)\n");
	await probe(FRA);
	await probe(NYC);

	const fraBuckets = await listAll(FRA, "/storage/buckets", "buckets");
	const nycBuckets = await listAll(NYC, "/storage/buckets", "buckets");
	reportGap("Storage buckets", fraBuckets, nycBuckets);

	for (const b of fraBuckets) {
		const fraFiles = await aw(
			FRA,
			`/storage/buckets/${b.$id}/files?${qLimit(1)}`,
		);
		let nycFiles = { total: 0 };
		try {
			nycFiles = await aw(
				NYC,
				`/storage/buckets/${b.$id}/files?${qLimit(1)}`,
			);
		} catch {
			nycFiles = { total: "(bucket missing)" };
		}
		const ft = fraFiles.total ?? "?";
		const nt = nycFiles.total ?? "?";
		if (ft !== nt) {
			console.log(
				`  file count ${b.name} [${b.$id}]: FRA=${ft} NYC=${nt}`,
			);
		}
	}

	const fraFns = await listAll(FRA, "/functions", "functions");
	const nycFns = await listAll(NYC, "/functions", "functions");
	reportGap("Functions", fraFns, nycFns);

	const fraTopics = await listAll(FRA, "/messaging/topics", "topics").catch(
		(e) => {
			console.log(`\n## Messaging topics FRA: ${e.message}`);
			return [];
		},
	);
	const nycTopics = await listAll(NYC, "/messaging/topics", "topics").catch(
		(e) => {
			console.log(`## Messaging topics NYC: ${e.message}`);
			return [];
		},
	);
	reportGap("Messaging topics", fraTopics, nycTopics);

	const fraProviders = await listAll(
		FRA,
		"/messaging/providers",
		"providers",
	).catch((e) => {
		console.log(`Messaging providers FRA: ${e.message}`);
		return [];
	});
	const nycProviders = await listAll(
		NYC,
		"/messaging/providers",
		"providers",
	).catch((e) => {
		console.log(`Messaging providers NYC: ${e.message}`);
		return [];
	});
	reportGap("Messaging providers", fraProviders, nycProviders);

	const fraUsers = await aw(FRA, `/users?${qLimit(1)}`);
	const nycUsers = await aw(NYC, `/users?${qLimit(1)}`);
	console.log(`\n## Auth users`);
	console.log(`FRA total≈${fraUsers.total} | NYC total≈${nycUsers.total}`);

	const fraTeams = await listAll(FRA, "/teams", "teams");
	const nycTeams = await listAll(NYC, "/teams", "teams");
	reportGap("Teams", fraTeams, nycTeams);

	const fraKeys = await aw(FRA, `/projects/${FRA.project}/keys`).catch(
		(e) => ({ keys: [], _err: e.message }),
	);
	const nycKeys = await aw(NYC, `/projects/${NYC.project}/keys`).catch(
		(e) => ({ keys: [], _err: e.message }),
	);
	console.log(`\n## API keys (names only; secrets never migrate)`);
	if (fraKeys._err) console.log(`FRA keys: ${fraKeys._err}`);
	else
		console.log(
			"FRA:",
			(fraKeys.keys || []).map((k) => `${k.name} (${k.scopes?.length || 0} scopes)`).join(" | ") ||
				"(none)",
		);
	if (nycKeys._err) console.log(`NYC keys: ${nycKeys._err}`);
	else
		console.log(
			"NYC:",
			(nycKeys.keys || []).map((k) => `${k.name} (${k.scopes?.length || 0} scopes)`).join(" | ") ||
				"(none)",
		);

	const fraPlat = await aw(FRA, `/projects/${FRA.project}/platforms`);
	const nycPlat = await aw(NYC, `/projects/${NYC.project}/platforms`);
	reportGap(
		"Platforms",
		fraPlat.platforms || [],
		nycPlat.platforms || [],
		(x) => `${x.hostname} (${x.name})`,
	);

	console.log(`\n## Notes`);
	console.log(
		"- API key secrets cannot be copied. Recreate matching names on NYC and update .env / Vercel.",
	);
	console.log(
		"- Prefer Appwrite Console → Migrations for Storage files + Auth users if counts differ.",
	);
	console.log(
		"- Functions need redeploy (code + vars); migration often copies definitions only.",
	);
}

main().catch((e) => {
	console.error(e.message || e);
	process.exit(1);
});
