import type {
	DepartmentActionItem,
	DepartmentContractAtRisk,
	DepartmentRecentActivityItem,
} from "@/lib/dashboard/department-dashboard.types";
import type { DailyBriefPriority } from "./types";

const MAX_PRIORITIES = 6;
/** A contract due within this many days counts as today's hard deadline, not an upcoming SLA. */
const HARD_DEADLINE_DAYS = 1;

export interface BuildPrioritiesInput {
	contractsAtRisk: DepartmentContractAtRisk[];
	/** Action-queue items that aren't already represented by a contract row (e.g. license renewals). */
	otherActionItems?: DepartmentActionItem[];
	recentActivity: DepartmentRecentActivityItem[];
	/** contractsAtRisk `owner` is often a raw user id/email; pass resolved display names here. */
	ownerDisplayNames: Record<string, string>;
	now: Date;
}

function formatMoney(amount: number): string {
	if (!Number.isFinite(amount) || amount <= 0) return "";
	return `$${Math.round(amount).toLocaleString("en-US")} contract value`;
}

function isPendingReviewStatus(status: string): boolean {
	return /pending|review|draft/i.test(status);
}

function deadlineLabel(
	status: string,
	daysUntilExpiry: number | null | undefined,
): string {
	if (daysUntilExpiry == null) {
		return isPendingReviewStatus(status) ? "Awaiting review" : "No date set";
	}
	if (daysUntilExpiry < 0) {
		const overdue = Math.abs(daysUntilExpiry);
		return `Overdue by ${overdue} day${overdue === 1 ? "" : "s"}`;
	}
	if (daysUntilExpiry === 0) return "Due today";
	if (daysUntilExpiry === 1) return "Due tomorrow";
	return `Due in ${daysUntilExpiry} days`;
}

function scopeFor(
	status: string,
	daysUntilExpiry: number | null | undefined,
): DailyBriefPriority["scope"] {
	if (isPendingReviewStatus(status)) return "TODAY_HARD_DEADLINE";
	if (daysUntilExpiry == null) return "UPCOMING_SLA";
	return daysUntilExpiry <= HARD_DEADLINE_DAYS
		? "TODAY_HARD_DEADLINE"
		: "UPCOMING_SLA";
}

function looksLikeAccountId(value: string): boolean {
	return /^[a-f0-9]{20}$/i.test(value.trim());
}

function ownerDisplay(
	raw: string | undefined,
	ownerDisplayNames: Record<string, string>,
): string | null {
	if (!raw) return null;
	const named = ownerDisplayNames[raw];
	if (named) return named;
	if (looksLikeAccountId(raw)) return null;
	return raw;
}

/** Resolved if a recent activity entry names this contract and reads like a completed decision. */
function findResolution(
	contractName: string,
	recentActivity: DepartmentRecentActivityItem[],
): { resolvedAt: string; resolvedVia: string } | null {
	const name = contractName.trim().toLowerCase();
	if (!name) return null;
	const completionPattern = /approv|sign|complete|resolv|renew/i;
	const hit = recentActivity.find((item) => {
		const mentionsContract = item.description.toLowerCase().includes(name);
		return mentionsContract && completionPattern.test(item.action);
	});
	if (!hit) return null;
	return { resolvedAt: hit.timestamp, resolvedVia: hit.action };
}

function formatRelativeTime(now: Date, iso: string): string {
	const then = new Date(iso).getTime();
	if (!Number.isFinite(then)) return "just now";
	const diffMs = Math.max(0, now.getTime() - then);
	const minutes = Math.floor(diffMs / 60000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	return `${days}d ago`;
}

function fallbackWhy(
	status: string,
	daysUntilExpiry: number | null | undefined,
	hasMoney: boolean,
): string {
	if (isPendingReviewStatus(status)) {
		return hasMoney
			? "This contract is waiting on a review decision before it can move forward."
			: "This item is waiting on a review decision before it can move forward.";
	}
	if (daysUntilExpiry != null && daysUntilExpiry <= HARD_DEADLINE_DAYS) {
		return "This expires today or is already past its date, so acting now avoids a lapse.";
	}
	return "This is approaching its expiry window and will need a decision soon.";
}

function fallbackWhatThisMeans(
	owner: string | null,
	deadline: string,
): string[] {
	const lines = [deadline];
	lines.push(owner ? `Owner on file: ${owner}` : "No owner assigned yet");
	return lines;
}

/**
 * Real action set per item. "approve" / "request_changes" / "claim" call
 * straight into the actual ContractApprovalWorkflowService routes
 * (perform-action.ts) — the server enforces the same assignee/override
 * rules it always has, so a button showing here is an offer to try the real
 * action, not a guarantee the clicking user is eligible for it. Reassigning
 * to a specific named person isn't a button here: it needs a user picker
 * that already exists at /contracts/approvals, so that stays a plain link.
 */
function approvalsHref(contractId: string, focus?: string): string {
	const params = new URLSearchParams({ contractId });
	if (focus) params.set("focus", focus);
	return `/contracts/approvals?${params.toString()}`;
}

function buildActionsFor(
	contract: DepartmentContractAtRisk,
	owner: string | null,
	isPendingReview: boolean,
): DailyBriefPriority["actions"] {
	const actions: DailyBriefPriority["actions"] = [];

	if (isPendingReview) {
		actions.push({
			id: `approve-${contract.$id}`,
			label: "Approve",
			kind: "navigate",
			href: approvalsHref(contract.$id, "approve"),
		});
		actions.push({
			id: `changes-${contract.$id}`,
			label: "Request changes",
			kind: "navigate",
			href: approvalsHref(contract.$id, "request_changes"),
		});
		if (!owner) {
			actions.push({
				id: `claim-${contract.$id}`,
				label: "Claim this step",
				kind: "navigate",
				href: approvalsHref(contract.$id, "claim"),
			});
		}
	} else {
		actions.push({
			id: `view-${contract.$id}`,
			label: "Review contract",
			kind: "navigate",
			href: approvalsHref(contract.$id),
		});
	}

	if (owner) {
		actions.push({
			id: `remind-${contract.$id}`,
			label: `Remind ${owner}`,
			kind: "navigate",
			href: approvalsHref(contract.$id, "remind"),
		});
	}

	return actions;
}

/**
 * Pure: assembles the FACTUAL half of each priority (entities, money, owner,
 * exact deadline, scope, resolved/open) straight from already-fetched
 * department dashboard data. No network, no LLM — every field here is either
 * a real record or an explicit null, never a guess. `narrate.ts` fills in
 * `why` / `whatThisMeans` / action copy with a nicer version when an LLM is
 * available; the values set here are the fallback if it isn't.
 */
export function buildDailyBriefPriorities(
	input: BuildPrioritiesInput,
): DailyBriefPriority[] {
	const { contractsAtRisk, recentActivity, ownerDisplayNames, now } = input;

	const ranked = [...contractsAtRisk].sort((a, b) => {
		const aUrgent = isPendingReviewStatus(a.status) ? -1 : 0;
		const bUrgent = isPendingReviewStatus(b.status) ? -1 : 0;
		if (aUrgent !== bUrgent) return aUrgent - bUrgent;
		const ad = a.daysUntilExpiry ?? 9999;
		const bd = b.daysUntilExpiry ?? 9999;
		return ad - bd;
	});

	const priorities: DailyBriefPriority[] = [];
	let n = 1;
	for (const contract of ranked.slice(0, MAX_PRIORITIES)) {
		const owner = ownerDisplay(contract.owner, ownerDisplayNames);
		const deadline = deadlineLabel(contract.status, contract.daysUntilExpiry);
		const scope = scopeFor(contract.status, contract.daysUntilExpiry);
		const resolution = findResolution(contract.contractName, recentActivity);
		const hasMoney = typeof contract.amount === "number" && contract.amount > 0;
		const isPendingReview = isPendingReviewStatus(contract.status);

		priorities.push({
			id: contract.$id,
			n: n++,
			title: contract.contractName,
			scope,
			status: resolution ? "RESOLVED" : "OPEN",
			resolvedAt: resolution?.resolvedAt ?? null,
			resolvedVia: resolution?.resolvedVia ?? null,
			resolvedAgoLabel: resolution
				? formatRelativeTime(now, resolution.resolvedAt)
				: null,
			financialImpact: hasMoney ? formatMoney(contract.amount as number) : null,
			entities: [
				{
					label: contract.contractName,
					dueLabel: deadline,
					href: "/contracts/approvals",
				},
			],
			assignee: owner,
			ownerUserId: contract.owner ?? null,
			deadlineLabel: deadline,
			relatedEvent: null,
			why: fallbackWhy(contract.status, contract.daysUntilExpiry, hasMoney),
			whatThisMeans: fallbackWhatThisMeans(owner, deadline),
			actions: resolution
				? []
				: buildActionsFor(contract, owner, isPendingReview),
			source: {
				kind: isPendingReview ? "contract_review" : "contract_expiry",
				refId: contract.$id,
			},
		});
	}

	return priorities;
}

export {
	deadlineLabel,
	findResolution,
	formatMoney,
	formatRelativeTime,
	scopeFor,
};
