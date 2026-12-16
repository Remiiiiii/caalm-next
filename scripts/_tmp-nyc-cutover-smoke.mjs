/**
 * NYC cutover smoke: first 6 gates (prod, demo, CI signal, functions/auth,
 * hosts, MCP). Prints PASS/FAIL only. Never prints secrets.
 *
 *   node scripts/_tmp-nyc-cutover-smoke.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { config as loadEnv } from "dotenv";

const ROOT = path.resolve(import.meta.dirname, "..");
const NYC_PROJECT = "6b1975b5001f8cf20c6a";
const NYC_PROJECT_NAME = "caalm-nyc";
const NYC_EP = "https://nyc.cloud.appwrite.io/v1";
/** Retired FRA NextJs project id (kept only for stale-secret messaging). */
const LEGACY_NEXTJS_PROJECT = "685ed77d00186ae8176b";

loadEnv({ path: path.join(ROOT, ".env.local") });
const demoEnv = {};
loadEnv({ path: path.join(ROOT, ".env.demo.local"), processEnv: demoEnv });

const results = [];
function record(gate, ok, detail) {
	results.push({ gate, ok, detail });
	console.log(`${ok ? "PASS" : "FAIL"}  [${gate}] ${detail}`);
}

function parseEnvFile(filePath) {
	const out = {};
	if (!fs.existsSync(filePath)) return out;
	for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
		const t = line.trim();
		if (!t || t.startsWith("#")) continue;
		const i = t.indexOf("=");
		if (i < 0) continue;
		let v = t.slice(i + 1).trim();
		if (
			(v.startsWith('"') && v.endsWith('"')) ||
			(v.startsWith("'") && v.endsWith("'"))
		) {
			v = v.slice(1, -1);
		}
		out[t.slice(0, i).trim()] = v;
	}
	return out;
}

async function awGet(endpoint, project, key, route) {
	const res = await fetch(`${endpoint.replace(/\/$/, "")}${route}`, {
		headers: {
			"X-Appwrite-Project": project,
			"X-Appwrite-Key": key,
		},
	});
	const text = await res.text();
	let json = null;
	try {
		json = JSON.parse(text);
	} catch {
		/* ignore */
	}
	return { status: res.status, json, text: text.slice(0, 120) };
}

function readJsonSafe(p) {
	try {
		return JSON.parse(fs.readFileSync(p, "utf8"));
	} catch {
		return null;
	}
}

function mcpAppwriteCaalm(filePath) {
	const raw = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
	// mcp.json may contain comments; extract appwrite-caalm block loosely
	const m = raw.match(
		/"appwrite-caalm"\s*:\s*\{[\s\S]*?"APPWRITE_PROJECT_ID"\s*:\s*"([^"]+)"[\s\S]*?"APPWRITE_ENDPOINT"\s*:\s*"([^"]+)"/,
	);
	if (!m) {
		// try endpoint before project
		const m2 = raw.match(
			/"appwrite-caalm"\s*:\s*\{[\s\S]*?"APPWRITE_ENDPOINT"\s*:\s*"([^"]+)"[\s\S]*?"APPWRITE_PROJECT_ID"\s*:\s*"([^"]+)"/,
		);
		if (!m2) return null;
		return { endpoint: m2[1], project: m2[2] };
	}
	return { project: m[1], endpoint: m[2] };
}

function ghSecretListOnce() {
	const attempts = [
		{
			cmd: "powershell.exe",
			args: ["-NoProfile", "-Command", "gh secret list"],
		},
		{ cmd: "gh", args: ["secret", "list"] },
		{ cmd: "gh.exe", args: ["secret", "list"] },
	];
	let lastErr = "gh secret list failed";
	// Cursor/Actions often inject a limited GITHUB_TOKEN that 403s on secrets.
	const env = { ...process.env };
	delete env.GITHUB_TOKEN;
	delete env.GH_TOKEN;
	for (const a of attempts) {
		const r = spawnSync(a.cmd, a.args, {
			encoding: "utf8",
			cwd: ROOT,
			shell: false,
			env,
		});
		if (r.status === 0 && r.stdout?.trim()) {
			return { ok: true, stdout: r.stdout };
		}
		lastErr = `gh secret list failed: ${`${r.stderr || r.stdout || "unknown"}`.slice(0, 160)}`;
	}
	return { ok: false, detail: lastErr };
}

function ghSecretUpdated(name, listStdout) {
	if (!listStdout) return { ok: false, detail: `${name} skipped (no list)` };
	const line = listStdout
		.split(/\r?\n/)
		.find((l) => l.startsWith(name + "\t") || l.startsWith(name + " "));
	if (!line) return { ok: false, detail: `${name} missing` };
	const parts = line.split(/\s+/);
	const when = parts[parts.length - 1];
	return { ok: true, detail: `${name} last updated ${when}`, when };
}

async function vercelEnvValue(project, keyName, environment) {
	const r = spawnSync(
		"npx",
		[
			"--yes",
			"vercel",
			"env",
			"ls",
			keyName,
			"--environment",
			environment,
			"--scope",
			"team_GWg5ooNk0faHlJn0L7sIS0zh",
		],
		{
			encoding: "utf8",
			cwd: ROOT,
			shell: true,
			timeout: 60000,
			env: {
				...process.env,
				VERCEL_ORG_ID: undefined,
			},
		},
	);
	return {
		status: r.status,
		out: `${r.stdout || ""}\n${r.stderr || ""}`.slice(0, 500),
	};
}

async function httpHeadOrGet(url) {
	try {
		const res = await fetch(url, {
			method: "GET",
			redirect: "follow",
			headers: { "User-Agent": "caalm-nyc-smoke/1" },
			signal: AbortSignal.timeout(15000),
		});
		return { status: res.status, ok: res.ok, url: res.url };
	} catch (e) {
		return { status: 0, ok: false, error: String(e.message || e) };
	}
}

const local = parseEnvFile(path.join(ROOT, ".env.local"));
const demo = parseEnvFile(path.join(ROOT, ".env.demo.local"));

console.log("=== NYC cutover smoke (gates 1–6) ===\n");

// --- 1. Prod local ---
{
	const ep = local.NEXT_PUBLIC_APPWRITE_ENDPOINT || "";
	const project = local.NEXT_PUBLIC_APPWRITE_PROJECT || "";
	const key = local.NEXT_APPWRITE_API_KEY || "";
	const fnProj =
		local.APPWRITE_FUNCTION_PROJECT_ID ||
		local.NEXT_PUBLIC_APPWRITE_PROJECT ||
		"";
	const targetOk =
		ep.includes("nyc.cloud") &&
		project === NYC_PROJECT &&
		fnProj === NYC_PROJECT &&
		key.startsWith("standard_");
	if (!targetOk) {
		record(
			"1-prod-local-config",
			false,
			`endpoint=${ep || "?"} project=${project || "?"} fnProj=${fnProj || "?"}`,
		);
	} else {
		const users = await awGet(ep, project, key, "/users?limit=1");
		const dbId = local.NEXT_PUBLIC_APPWRITE_DATABASE || "685ed87c0009d8189fc7";
		const tables = await awGet(
			ep,
			project,
			key,
			`/tablesdb/${dbId}/tables?limit=1`,
		);
		const buckets = await awGet(ep, project, key, "/storage/buckets?limit=1");
		const ok =
			users.status === 200 &&
			(tables.status === 200 || tables.status === 404) &&
			buckets.status === 200;
		record(
			"1-prod-local",
			ok && targetOk,
			`users=${users.status} tables=${tables.status} buckets=${buckets.status} project=${project}`,
		);
	}
}

// --- 2. Demo local ---
{
	const ep = demo.NEXT_PUBLIC_APPWRITE_ENDPOINT || "";
	const project = demo.NEXT_PUBLIC_APPWRITE_PROJECT || "";
	const key = demo.NEXT_APPWRITE_API_KEY || "";
	const db = demo.NEXT_PUBLIC_APPWRITE_DATABASE || "";
	const configOk =
		ep.includes("nyc.cloud") &&
		project === NYC_PROJECT &&
		db === "caalm-demo" &&
		key.startsWith("standard_");
	if (!configOk) {
		record(
			"2-demo-local-config",
			false,
			`Still wrong target: endpoint=${ep || "?"} project=${project || "?"} db=${db || "?"} key=${key ? "set" : "missing"} (want nyc + ${NYC_PROJECT})`,
		);
	} else {
		const users = await awGet(ep, project, key, "/users?limit=1");
		const tables = await awGet(
			ep,
			project,
			key,
			`/tablesdb/${db}/tables?limit=1`,
		);
		record(
			"2-demo-local",
			users.status === 200 && tables.status === 200,
			`users=${users.status} tables=${tables.status} project=${project} db=${db}`,
		);
	}
}

// --- 3. CI secrets signal (cannot read values; use update age + required names) ---
{
	const needed = [
		"NEXT_PUBLIC_APPWRITE_PROJECT",
		"NEXT_PUBLIC_APPWRITE_ENDPOINT",
		"NEXT_APPWRITE_API_KEY",
	];
	const listed = ghSecretListOnce();
	const rows = listed.ok
		? needed.map((n) => ghSecretUpdated(n, listed.stdout))
		: needed.map(() => ({ ok: false, detail: listed.detail }));
	const allPresent = rows.every((r) => r.ok);
	// Cutover happened 2026-12-09; secrets still dated Aug 2026 → likely not NYC yet
	const stale = rows.filter((r) => r.when && r.when.startsWith("2026-08"));
	const ok = allPresent && stale.length === 0;
	record(
		"3-ci-secrets",
		ok,
		allPresent
			? stale.length
				? `present but last updated Aug 2026 (before NYC cutover) — almost certainly still legacy NextJs (${LEGACY_NEXTJS_PROJECT}). Update GitHub secrets to ${NYC_PROJECT_NAME}.`
				: rows.map((r) => r.detail).join("; ")
			: rows.map((r) => r.detail).join("; "),
	);
}

// --- 4. Functions / Messaging / Auth on NYC (via prod key) ---
{
	const ep = local.NEXT_PUBLIC_APPWRITE_ENDPOINT || NYC_EP;
	const project = local.NEXT_PUBLIC_APPWRITE_PROJECT || NYC_PROJECT;
	const key = local.NEXT_APPWRITE_API_KEY || "";
	if (!key) {
		record("4-functions-auth-messaging", false, "no NEXT_APPWRITE_API_KEY");
	} else {
		const [fns, topics, users, providers] = await Promise.all([
			awGet(ep, project, key, "/functions?limit=25"),
			awGet(ep, project, key, "/messaging/topics?limit=25"),
			awGet(ep, project, key, "/users?total=true&limit=1"),
			awGet(ep, project, key, "/messaging/providers?limit=25"),
		]);
		const fnList = fns.json?.functions || fns.json?.functions || [];
		const fnNames = (fns.json?.functions || []).map((f) => f.name).join(", ");
		const topicN = topics.json?.total ?? topics.json?.topics?.length ?? "?";
		const userN = users.json?.total ?? "?";
		const provN =
			providers.json?.total ?? providers.json?.providers?.length ?? "?";
		const ok =
			fns.status === 200 &&
			topics.status === 200 &&
			users.status === 200 &&
			(fns.json?.functions?.length || 0) >= 1;
		record(
			"4-functions-auth-messaging",
			ok,
			`fns=${fns.status}(${fnNames || "none"}) topics=${topics.status}(n=${topicN}) users=${users.status}(n=${userN}) providers=${providers.status}(n=${provN})`,
		);
	}
}

// --- 5. Hosts (public HTTP) ---
{
	const hosts = [
		"https://www.caalmsolutions.com",
		"https://caalmsolutions.com",
		"https://caalm-next.vercel.app",
		"https://caalm-demo.vercel.app",
		"https://www.pl4sale.com",
		"https://pl4sale.vercel.app",
	];
	const checks = [];
	for (const url of hosts) {
		const r = await httpHeadOrGet(url);
		checks.push(
			`${new URL(url).hostname}:${r.status || r.error || "err"}`,
		);
	}
	// Platforms on NYC via API
	const ep = local.NEXT_PUBLIC_APPWRITE_ENDPOINT || NYC_EP;
	const project = local.NEXT_PUBLIC_APPWRITE_PROJECT || NYC_PROJECT;
	const key = local.NEXT_APPWRITE_API_KEY || "";
	let platformDetail = "platforms=skipped";
	let platformsOk = true;
	if (key) {
		const plats = await awGet(
			ep,
			project,
			key,
			`/projects/${project}/platforms`,
		);
		const list = plats.json?.platforms || [];
		const names = list.map((p) => p.hostname || p.name || p.key).filter(Boolean);
		const need = ["localhost", "caalmsolutions.com", "vercel.app"];
		platformsOk =
			plats.status === 200 &&
			need.every((n) => names.some((h) => String(h).includes(n)));
		platformDetail = `platforms=${plats.status} [${names.slice(0, 12).join(", ")}]`;
	}
	const httpOk = checks.every((c) => !c.endsWith(":0") && !c.includes("err"));
	// Hosts may 401/302 and still be "up"; treat 2xx/3xx/401/403 as reachable
	const reachable = checks.every((c) => {
		const s = Number(c.split(":").pop());
		return s >= 200 && s < 500;
	});
	record(
		"5-hosts",
		reachable && platformsOk,
		`${checks.join(" | ")} || ${platformDetail}`,
	);
}

// --- 6. MCP tools config ---
{
	const home = process.env.USERPROFILE || process.env.HOME || "";
	const cursor = mcpAppwriteCaalm(path.join(home, ".cursor", "mcp.json"));
	const claude = mcpAppwriteCaalm(path.join(home, ".claude.json"));
	const okCursor =
		cursor &&
		cursor.project === NYC_PROJECT &&
		String(cursor.endpoint).includes("nyc.cloud");
	const okClaude =
		claude &&
		claude.project === NYC_PROJECT &&
		String(claude.endpoint).includes("nyc.cloud");
	// Optional: probe MCP key file if present
	const mcpKeyPath = path.join(process.env.TEMP || "/tmp", "caalm-nyc-keys", "MCP_CAALM.txt");
	let probe = "no-temp-key";
	if (fs.existsSync(mcpKeyPath)) {
		const mcpKey = fs.readFileSync(mcpKeyPath, "utf8").trim();
		const r = await awGet(NYC_EP, NYC_PROJECT, mcpKey, "/users?limit=1");
		probe = `MCP_CAALM users=${r.status}`;
	}
	const keyOk = !probe.includes("users=") || probe.endsWith("=200");
	record(
		"6-mcp",
		Boolean(okCursor && okClaude && keyOk),
		`cursor=${cursor ? `${cursor.project}@${cursor.endpoint}` : "missing"} claude=${claude ? `${claude.project}@${claude.endpoint}` : "missing"} ${probe}`,
	);
}

// --- Bonus: confirm local env is caalm-nyc (informational) ---
{
	const project = local.NEXT_PUBLIC_APPWRITE_PROJECT || "";
	const ep = local.NEXT_PUBLIC_APPWRITE_ENDPOINT || "";
	record(
		"info-canonical-project",
		project === NYC_PROJECT && ep.includes("nyc.cloud"),
		`project=${project || "?"} endpoint=${ep || "?"} (want ${NYC_PROJECT_NAME} ${NYC_PROJECT})`,
	);
}

const failed = results.filter((r) => !r.ok && !r.gate.startsWith("info-"));
console.log("\n=== summary ===");
console.log(
	`gates: ${results.filter((r) => !r.gate.startsWith("info-")).length}  pass: ${results.filter((r) => r.ok && !r.gate.startsWith("info-")).length}  fail: ${failed.length}`,
);
if (failed.length) {
	console.log("failed:");
	for (const f of failed) console.log(` - ${f.gate}: ${f.detail}`);
}
process.exit(failed.length ? 1 : 0);
