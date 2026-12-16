import type { NextRequest } from "next/server";
import { POST as claimStepRoute } from "@/app/api/contracts/[id]/approval-workflow/claim/route";
import { POST as decideRoute } from "@/app/api/contracts/[id]/approval-workflow/decide/route";
import { notificationService } from "@/lib/services/notificationService";
import type { DailyBriefActionKind } from "./types";

export interface PerformDailyBriefActionParams {
	contractId: string;
	kind: DailyBriefActionKind;
	ownerUserId: string | null;
	title: string;
	/** Who triggered this, for the notification's `triggeredBy` field. */
	actingUserId: string;
	href: string;
}

export type PerformDailyBriefActionResult =
	| { ok: true; resolved: boolean; message: string }
	| { ok: false; error: string; status: number };

export interface PerformDailyBriefActionDeps {
	/** Injected in tests. Default: the real /approval-workflow/decide route handler, called in-process. */
	decide?: typeof decideRoute;
	/** Injected in tests. Default: the real /approval-workflow/claim route handler, called in-process. */
	claim?: typeof claimStepRoute;
	/** Injected in tests. Default: a real notification to the owner. */
	sendReminder?: (args: {
		ownerUserId: string;
		title: string;
		href: string;
		actingUserId: string;
	}) => Promise<void>;
}

/** Minimal NextRequest stand-in — every route this calls only ever reads `request.json()`. */
function jsonRequest(body: unknown): NextRequest {
	return { json: async () => body } as unknown as NextRequest;
}

async function readErrorMessage(response: Response): Promise<string> {
	try {
		const payload = (await response.json()) as { error?: string };
		return typeof payload.error === "string"
			? payload.error
			: "That action could not be completed.";
	} catch {
		return "That action could not be completed.";
	}
}

async function defaultSendReminder(args: {
	ownerUserId: string;
	title: string;
	href: string;
	actingUserId: string;
}): Promise<void> {
	await notificationService.createNotification({
		type: "info",
		title: "A reminder from today's briefing",
		message: `Please take a look at "${args.title}" — it's flagged in today's daily briefing.`,
		userId: args.ownerUserId,
		priority: "medium",
		actionUrl: args.href,
		actionText: "Open contract",
		triggeredBy: args.actingUserId,
		triggerType: "manual",
		entityType: "contract",
	});
}

/**
 * Runs the real action behind a "Today's priorities" button: this is the
 * deep-wiring the first pass of this feature deliberately deferred. Approve /
 * request changes / claim call straight into the real
 * ContractApprovalWorkflowService routes, in-process (same request's
 * ambient auth context — no extra HTTP hop, no duplicated permission
 * logic), so every permission check those routes already enforce
 * (assignee-only decisions, admin override, etc.) still applies exactly as
 * it does from /contracts/approvals. Remind sends a real notification to the
 * contract's owner. Reassigning to a specific named person still needs a
 * user picker this pass doesn't build — see DailyBriefDropdown's "navigate"
 * action for that one.
 */
export async function performDailyBriefAction(
	params: PerformDailyBriefActionParams,
	deps: PerformDailyBriefActionDeps = {},
): Promise<PerformDailyBriefActionResult> {
	const decide = deps.decide ?? decideRoute;
	const claim = deps.claim ?? claimStepRoute;
	const sendReminder = deps.sendReminder ?? defaultSendReminder;
	const routeParams = { params: Promise.resolve({ id: params.contractId }) };

	switch (params.kind) {
		case "approve":
		case "request_changes": {
			const response = await decide(
				jsonRequest({
					decision:
						params.kind === "approve" ? "approved" : "changes_requested",
					path: params.href,
				}),
				routeParams,
			);
			if (!response.ok) {
				return {
					ok: false,
					error: await readErrorMessage(response),
					status: response.status,
				};
			}
			return {
				ok: true,
				resolved: true,
				message:
					params.kind === "approve"
						? "Approved."
						: "Changes requested — the assignee has been notified.",
			};
		}

		case "claim": {
			const response = await claim(
				jsonRequest({ path: params.href }),
				routeParams,
			);
			if (!response.ok) {
				return {
					ok: false,
					error: await readErrorMessage(response),
					status: response.status,
				};
			}
			return {
				ok: true,
				resolved: false,
				message: "Step claimed — you can now approve or request changes.",
			};
		}

		case "remind": {
			if (!params.ownerUserId) {
				return { ok: false, error: "No owner to remind.", status: 400 };
			}
			try {
				await sendReminder({
					ownerUserId: params.ownerUserId,
					title: params.title,
					href: params.href,
					actingUserId: params.actingUserId,
				});
			} catch (error) {
				console.error("[SERVER] performDailyBriefAction: remind failed", error);
				return {
					ok: false,
					error: "Could not send the reminder.",
					status: 500,
				};
			}
			return { ok: true, resolved: false, message: "Reminder sent." };
		}

		default:
			return { ok: false, error: "Unsupported action.", status: 400 };
	}
}
