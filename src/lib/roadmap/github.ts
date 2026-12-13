/**
 * Optional GitHub PR comment helper for cleared-to-merge messages.
 */

import { createGitHubAppJwt } from "@/lib/tickets/github-tickets.service";
import {
	type GitHubPullRequestSummary,
	stripHtmlFromPrBody,
} from "./github-pr-match";
import {
	evaluateRoadmapCompletionGate,
	ROADMAP_WORKFLOW_NAME,
	type RoadmapCompletionGate,
} from "./required-checks";

function getRepo(): string {
	return (
		process.env.GITHUB_TICKETS_REPO ||
		process.env.ROADMAP_GITHUB_REPO ||
		"Remiiiiii/caalm-next"
	);
}

// Roadmap overview fans out many GitHub calls; 8s was timing out under load
// and listOpenPullRequests then returned [], which hid Todo sections 21+.
const GITHUB_FETCH_MS = 20_000;
const TOKEN_CACHE_MS = 50 * 60 * 1000;

let installationTokenCache: { token: string; fetchedAt: number } | null = null;

/** Prefer App installation token — PATs burn rate limits fast on roadmap polling. */
async function getInstallationAccessToken(): Promise<string | null> {
	if (
		installationTokenCache &&
		Date.now() - installationTokenCache.fetchedAt < TOKEN_CACHE_MS
	) {
		return installationTokenCache.token;
	}

	const appId = process.env.GITHUB_APP_ID;
	const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
	const installationId = process.env.GITHUB_INSTALLATION_ID;
	if (!appId || !privateKey || !installationId) return null;

	const jwt = createGitHubAppJwt(appId, privateKey);
	try {
		const res = await fetch(
			`https://api.github.com/app/installations/${installationId}/access_tokens`,
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${jwt}`,
					Accept: "application/vnd.github+json",
					"X-GitHub-Api-Version": "2022-11-28",
					"User-Agent": "caalm-roadmap-engine",
				},
				signal: AbortSignal.timeout(GITHUB_FETCH_MS),
			},
		);
		if (!res.ok) return null;
		const body = (await res.json()) as { token: string };
		installationTokenCache = { token: body.token, fetchedAt: Date.now() };
		return body.token;
	} catch {
		return null;
	}
}

function getPersonalAccessToken(): string | null {
	const pat = process.env.GITHUB_TOKEN || process.env.ROADMAP_GITHUB_TOKEN;
	return pat?.trim() || null;
}

async function getGitHubToken(): Promise<string | null> {
	return (
		(await getInstallationAccessToken()) || getPersonalAccessToken() || null
	);
}

/** App token first, then PAT — used to retry after 401/403 rate-limit. */
async function getGitHubTokenCandidates(): Promise<string[]> {
	const tokens: string[] = [];
	const app = await getInstallationAccessToken();
	if (app) tokens.push(app);
	const pat = getPersonalAccessToken();
	if (pat && !tokens.includes(pat)) tokens.push(pat);
	return tokens;
}

function githubHeaders(token: string): HeadersInit {
	return {
		Authorization: `Bearer ${token}`,
		Accept: "application/vnd.github+json",
		"User-Agent": "caalm-roadmap-engine",
	};
}

/** Try each token until one succeeds; skip burned PAT when App works. */
async function githubFetch(
	url: string,
	init?: Omit<RequestInit, "headers"> & { headers?: HeadersInit },
): Promise<Response | null> {
	const tokens = await getGitHubTokenCandidates();
	if (tokens.length === 0) return null;

	let last: Response | null = null;
	for (const token of tokens) {
		try {
			const res = await fetch(url, {
				...init,
				headers: {
					...githubHeaders(token),
					...(init?.headers ?? {}),
				},
				signal: init?.signal ?? AbortSignal.timeout(GITHUB_FETCH_MS),
			});
			if (res.ok) return res;
			last = res;
			// Auth / rate-limit — try the next credential.
			if (res.status === 401 || res.status === 403) continue;
			return res;
		} catch {}
	}
	return last;
}

let openPullRequestsCache: {
	fetchedAt: number;
	prs: GitHubPullRequestSummary[];
} | null = null;

const OPEN_PRS_CACHE_MS = 30_000;

async function fetchOpenPullRequestPage(): Promise<
	GitHubPullRequestSummary[] | null
> {
	const repo = getRepo();
	if (!repo.includes("/")) return [];
	const [owner, name] = repo.split("/");
	const res = await githubFetch(
		`https://api.github.com/repos/${owner}/${name}/pulls?state=open&per_page=100`,
	);
	if (!res?.ok) return null;

	const json = (await res.json()) as Array<{
		number: number;
		title: string;
		html_url: string;
		state: string;
		draft?: boolean;
		created_at?: string;
		head?: { ref?: string };
	}>;

	return json.map((pr) => ({
		number: pr.number,
		title: pr.title,
		htmlUrl: pr.html_url,
		headRef: pr.head?.ref ?? "",
		state: "open" as const,
		draft: Boolean(pr.draft),
		createdAt: pr.created_at,
	}));
}

export async function listOpenPullRequests(): Promise<
	GitHubPullRequestSummary[]
> {
	const repo = getRepo();
	if (!repo.includes("/")) return [];

	const now = Date.now();
	if (
		openPullRequestsCache &&
		now - openPullRequestsCache.fetchedAt < OPEN_PRS_CACHE_MS
	) {
		return openPullRequestsCache.prs;
	}

	let prs = await fetchOpenPullRequestPage();
	if (prs == null) {
		prs = await fetchOpenPullRequestPage();
	}
	if (prs == null) {
		console.warn(
			"[SERVER] listOpenPullRequests: GitHub fetch failed; using stale cache if any",
		);
		// Stale beats empty — empty would drop Todo dynamic sections 21+.
		return openPullRequestsCache?.prs ?? [];
	}

	openPullRequestsCache = { fetchedAt: now, prs };
	return prs;
}

let closedPullRequestsCache: {
	fetchedAt: number;
	prs: GitHubPullRequestSummary[];
} | null = null;

/**
 * Recently closed/merged PRs (GitHub `state=closed` includes merges).
 * Used by the PR log so a merge does not drop a card before checks finish.
 */
export async function listRecentlyClosedPullRequests(): Promise<
	GitHubPullRequestSummary[]
> {
	const repo = getRepo();
	if (!repo.includes("/")) return [];

	const now = Date.now();
	if (
		closedPullRequestsCache &&
		now - closedPullRequestsCache.fetchedAt < OPEN_PRS_CACHE_MS
	) {
		return closedPullRequestsCache.prs;
	}

	const [owner, name] = repo.split("/");
	const res = await githubFetch(
		`https://api.github.com/repos/${owner}/${name}/pulls?state=closed&sort=updated&direction=desc&per_page=50`,
	);
	if (!res?.ok) return [];

	const json = (await res.json()) as Array<{
		number: number;
		title: string;
		html_url: string;
		state: string;
		draft?: boolean;
		created_at?: string;
		merged_at?: string | null;
		merge_commit_sha?: string | null;
		head?: { ref?: string };
	}>;

	const prs: GitHubPullRequestSummary[] = json.map((pr) => ({
		number: pr.number,
		title: pr.title,
		htmlUrl: pr.html_url,
		headRef: pr.head?.ref ?? "",
		state: pr.merged_at ? "merged" : "closed",
		draft: Boolean(pr.draft),
		createdAt: pr.created_at,
		mergeCommitSha: pr.merge_commit_sha ?? undefined,
	}));

	closedPullRequestsCache = { fetchedAt: now, prs };
	return prs;
}

/** Raw file contents at a ref via the Contents API, or null if missing/unreadable. */
export async function fetchRepoFileAtRef(
	filePath: string,
	ref: string,
): Promise<string | null> {
	const repo = getRepo();
	if (!repo.includes("/")) return null;
	const [owner, name] = repo.split("/");
	const res = await githubFetch(
		`https://api.github.com/repos/${owner}/${name}/contents/${filePath}?ref=${encodeURIComponent(ref)}`,
	);
	if (!res?.ok) return null;
	const json = (await res.json()) as { content?: string; encoding?: string };
	if (!json.content || json.encoding !== "base64") return null;
	return Buffer.from(json.content, "base64").toString("utf8");
}

export async function postPullRequestComment(params: {
	prNumber: number;
	body: string;
}): Promise<{ posted: boolean; detail: string }> {
	const token = await getGitHubToken();
	const repo = getRepo();
	if (!token || !repo.includes("/")) {
		return {
			posted: false,
			detail: "GitHub token/repo not configured; comment skipped",
		};
	}

	const [owner, name] = repo.split("/");
	const res = await fetch(
		`https://api.github.com/repos/${owner}/${name}/issues/${params.prNumber}/comments`,
		{
			method: "POST",
			headers: {
				...githubHeaders(token),
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ body: params.body }),
		},
	);

	if (!res.ok) {
		const text = await res.text();
		return {
			posted: false,
			detail: `GitHub comment failed: ${res.status} ${text.slice(0, 200)}`,
		};
	}
	return { posted: true, detail: "Comment posted" };
}

type PullRequestLiveStatus = {
	state: "open" | "closed" | "merged" | "unknown";
	htmlUrl?: string;
	title?: string;
	headRef?: string;
	number?: number;
	body?: string;
	mergedAt?: string | null;
	mergeCommitSha?: string;
};

const PR_STATUS_CACHE_MS = 60_000;
const prStatusCache = new Map<
	number,
	{ fetchedAt: number; value: PullRequestLiveStatus }
>();

export async function fetchPullRequestStatus(params: {
	prNumber: number;
}): Promise<PullRequestLiveStatus> {
	const cached = prStatusCache.get(params.prNumber);
	if (cached && Date.now() - cached.fetchedAt < PR_STATUS_CACHE_MS) {
		return cached.value;
	}

	const repo = getRepo();
	if (!repo.includes("/")) {
		return { state: "unknown" };
	}
	const [owner, name] = repo.split("/");
	const res = await githubFetch(
		`https://api.github.com/repos/${owner}/${name}/pulls/${params.prNumber}`,
	);
	if (!res?.ok) return { state: "unknown" };
	const json = (await res.json()) as {
		number: number;
		state: string;
		merged_at: string | null;
		merge_commit_sha: string | null;
		html_url: string;
		title: string;
		body?: string | null;
		head?: { ref?: string };
	};
	const headRef = json.head?.ref;
	const base = {
		number: json.number,
		htmlUrl: json.html_url,
		title: json.title,
		headRef,
		body: stripHtmlFromPrBody(json.body ?? ""),
		mergedAt: json.merged_at,
		mergeCommitSha: json.merge_commit_sha ?? undefined,
	};
	const value: PullRequestLiveStatus = json.merged_at
		? { state: "merged", ...base }
		: json.state === "closed"
			? { state: "closed", ...base }
			: { state: "open", ...base };
	prStatusCache.set(params.prNumber, { fetchedAt: Date.now(), value });
	return value;
}

type ActionsRunJson = {
	id: number;
	name: string;
	event: string;
	conclusion: string | null;
	head_sha: string;
};

type ActionsJobJson = {
	name: string;
	conclusion: string | null;
};

const COMPLETION_GATE_CACHE_MS = 30_000;
const completionGateCache = new Map<
	string,
	{ fetchedAt: number; value: RoadmapCompletionGate }
>();
/** In-flight gate fetches — overview hits many PRs that share a merge SHA. */
const completionGateInflight = new Map<
	string,
	Promise<RoadmapCompletionGate>
>();

function isRoadmapPipelineRun(run: ActionsRunJson): boolean {
	return (
		run.name === ROADMAP_WORKFLOW_NAME ||
		run.name.toLowerCase().includes("tests and vercel")
	);
}

/**
 * Fetch Actions runs + jobs for a commit and decide if CLM completion is allowed.
 * Fail closed when GitHub is unavailable — merge alone must not complete tasks.
 *
 * Only loads jobs for the Tests/Vercel pipeline. Fetching every workflow on the
 * SHA (lint, dependabot, etc.) made cold NPO overview exceed the 30s client timeout.
 */
export async function fetchRoadmapCompletionGate(params: {
	commitSha: string;
}): Promise<RoadmapCompletionGate> {
	const sha = params.commitSha.trim();
	if (!sha) {
		return {
			ok: false,
			reason: "Missing commit SHA for required CI checks",
			playwrightPushPassed: false,
			deployProductionPassed: false,
		};
	}

	const cached = completionGateCache.get(sha);
	if (cached && Date.now() - cached.fetchedAt < COMPLETION_GATE_CACHE_MS) {
		return cached.value;
	}

	const inflight = completionGateInflight.get(sha);
	if (inflight) return inflight;

	const promise = loadRoadmapCompletionGate(sha).finally(() => {
		completionGateInflight.delete(sha);
	});
	completionGateInflight.set(sha, promise);
	return promise;
}

async function loadRoadmapCompletionGate(
	sha: string,
): Promise<RoadmapCompletionGate> {
	const repo = getRepo();
	if (!repo.includes("/")) {
		const value: RoadmapCompletionGate = {
			ok: false,
			reason:
				"GitHub token/repo not configured — cannot verify Playwright E2E / production deploy",
			playwrightPushPassed: false,
			deployProductionPassed: false,
		};
		completionGateCache.set(sha, { fetchedAt: Date.now(), value });
		return value;
	}

	const [owner, name] = repo.split("/");
	// branch=main scopes to the real main-branch run; without it, frequent pushes from
	// other in-progress cursor/* branches (same workflow, different head_branch) can push
	// the one run that matters off the first page of head_sha results.
	const runsRes = await githubFetch(
		`https://api.github.com/repos/${owner}/${name}/actions/runs?head_sha=${encodeURIComponent(sha)}&branch=main&per_page=30`,
	);
	if (!runsRes) {
		const value: RoadmapCompletionGate = {
			ok: false,
			reason: `Could not load Actions runs for ${sha.slice(0, 7)}`,
			playwrightPushPassed: false,
			deployProductionPassed: false,
		};
		completionGateCache.set(sha, { fetchedAt: Date.now(), value });
		return value;
	}

	if (!runsRes.ok) {
		const value: RoadmapCompletionGate = {
			ok: false,
			reason: `GitHub Actions runs unavailable (${runsRes.status}) for ${sha.slice(0, 7)}`,
			playwrightPushPassed: false,
			deployProductionPassed: false,
		};
		completionGateCache.set(sha, { fetchedAt: Date.now(), value });
		return value;
	}

	const runsJson = (await runsRes.json()) as {
		workflow_runs?: ActionsRunJson[];
	};
	// Jobs only for the roadmap pipeline — other workflows are ignored by evaluate anyway.
	const workflowRuns = (runsJson.workflow_runs ?? []).filter(
		isRoadmapPipelineRun,
	);

	const runsWithJobs = await Promise.all(
		workflowRuns.map(async (run) => {
			let jobs: ActionsJobJson[] = [];
			try {
				const jobsRes = await githubFetch(
					`https://api.github.com/repos/${owner}/${name}/actions/runs/${run.id}/jobs?per_page=50`,
				);
				if (jobsRes?.ok) {
					const jobsJson = (await jobsRes.json()) as {
						jobs?: ActionsJobJson[];
					};
					jobs = jobsJson.jobs ?? [];
				}
			} catch {
				jobs = [];
			}
			return {
				name: run.name,
				event: run.event,
				conclusion: run.conclusion,
				headSha: run.head_sha,
				jobs: jobs.map((job) => ({
					name: job.name,
					conclusion: job.conclusion,
				})),
			};
		}),
	);

	const value = evaluateRoadmapCompletionGate(runsWithJobs);
	completionGateCache.set(sha, { fetchedAt: Date.now(), value });
	return value;
}

/** Test helper — clears completion-gate cache between vitest cases. */
export function clearRoadmapCompletionGateCacheForTests(): void {
	completionGateCache.clear();
	completionGateInflight.clear();
}

const CHECK_RUNS_CACHE_MS = 30_000;
const checkRunsCache = new Map<
	string,
	{ fetchedAt: number; runs: CommitCheckRunJson[] }
>();

type CommitCheckRunJson = {
	name: string;
	status: string;
	conclusion: string | null;
};

/** Check runs on a commit (Actions + Vercel GitHub checks). */
export async function fetchCommitCheckRuns(params: {
	commitSha: string;
}): Promise<CommitCheckRunJson[]> {
	const sha = params.commitSha.trim();
	if (!sha) return [];

	const cached = checkRunsCache.get(sha);
	if (cached && Date.now() - cached.fetchedAt < CHECK_RUNS_CACHE_MS) {
		return cached.runs;
	}

	const repo = getRepo();
	if (!repo.includes("/")) return [];
	const [owner, name] = repo.split("/");
	const res = await githubFetch(
		`https://api.github.com/repos/${owner}/${name}/commits/${encodeURIComponent(sha)}/check-runs?per_page=100`,
	);
	if (!res?.ok) return [];

	const json = (await res.json()) as { check_runs?: CommitCheckRunJson[] };
	const runs = (json.check_runs ?? []).map((run) => ({
		name: run.name,
		status: run.status,
		conclusion: run.conclusion,
	}));
	checkRunsCache.set(sha, { fetchedAt: Date.now(), runs });
	return runs;
}
