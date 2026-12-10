import { Query } from "node-appwrite";
import { issueApprovalActionToken } from "@/lib/approvals/approvalActionTokens";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { flattenTableRow } from "@/lib/appwrite/flatten-row";
import { isDemoMode } from "@/lib/config/demo-mode";
import { notificationHrefFor } from "@/lib/notifications/entityLinks";
import { triggerNotification } from "@/lib/utils/notificationTriggers";

function uniqueIds(ids: Array<string | undefined | null>): string[] {
	return [
		...new Set(ids.filter((id): id is string => !!id && id.trim().length > 0)),
	];
}

function appBaseUrl(): string {
	return (
		process.env.NEXT_PUBLIC_APP_URL ||
		process.env.APP_URL ||
		"https://www.caalmsolutions.com"
	).replace(/\/$/, "");
}

async function lookupUserEmail(userId: string): Promise<string | null> {
	try {
		const { tablesDB } = await createAdminClient();
		try {
			const row = await tablesDB.getRow({
				databaseId: appwriteConfig.databaseId!,
				tableId: appwriteConfig.usersCollectionId!,
				rowId: userId,
			});
			const flat = flattenTableRow(row as Record<string, unknown>);
			return String(flat.email || "").trim() || null;
		} catch {
			const listed = await tablesDB.listRows({
				databaseId: appwriteConfig.databaseId!,
				tableId: appwriteConfig.usersCollectionId!,
				queries: [Query.equal("accountId", userId), Query.limit(1)],
			});
			const row = listed.rows?.[0] as Record<string, unknown> | undefined;
			if (!row) return null;
			const flat = flattenTableRow(row);
			return String(flat.email || "").trim() || null;
		}
	} catch {
		return null;
	}
}

async function sendApprovalActionEmail(input: {
	to: string;
	title: string;
	message: string;
	actionUrl: string;
}): Promise<void> {
	if (isDemoMode()) {
		console.log("[demo] Approval email no-op:", {
			to: input.to,
			title: input.title,
		});
		return;
	}
	const { mailgunService } = await import("@/lib/services/mailgun");
	const { brandButton, renderBrandedEmail } = await import(
		"@/lib/email/brand-layout"
	);
	const { escapeHtml } = await import("@/lib/email/signature");
	await mailgunService.sendEmail({
		to: input.to,
		subject: input.title,
		text: `${input.message}\n\nReview: ${input.actionUrl}`,
		html: renderBrandedEmail(
			"",
			`<p style="margin: 0 0 8px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">${escapeHtml(input.message)}</p>
      ${brandButton(input.actionUrl, "Review &amp; decide")}
      <p style="margin: 0; color: rgba(255,255,255,.55); font-size: 12px; word-break: break-all;">Or open: ${escapeHtml(input.actionUrl)}</p>`,
		),
	});
}

/**
 * Notify assignees with an in-app notification and a one-time email approve link.
 * actionUrl is stored as a top-level notification field via trigger metadata.
 */
export async function notifyApprovalAssignees(input: {
	entityType: "contract" | "license";
	entityId: string;
	userIds: string[];
	title: string;
	message: string;
	metadata?: Record<string, unknown>;
}): Promise<void> {
	const base = appBaseUrl();
	// The in-app action always deep-links to the contract/license itself (the
	// "exact page" signature/review/activation happens on), not the generic
	// approvals queue — that's only the fallback when there's no entityId.
	const inAppActionUrl =
		notificationHrefFor(input.entityType, input.entityId) ||
		(input.entityType === "license" ? "/licenses/approvals" : "/contracts/approvals");

	for (const userId of uniqueIds(input.userIds)) {
		try {
			let emailActionUrl: string | null = null;
			try {
				const token = await issueApprovalActionToken({
					entityType: input.entityType,
					entityId: input.entityId,
					userId,
				});
				emailActionUrl = `${base}/approve/${token}`;
			} catch {
				/* token collection may not exist yet */
			}

			await triggerNotification("info", {
				userId,
				title: input.title,
				message: input.message,
				priority: "high",
				metadata: {
					...(input.metadata || {}),
					[input.entityType === "license" ? "licenseId" : "contractId"]:
						input.entityId,
					entityType: input.entityType,
					entityId: input.entityId,
					actionUrl: inAppActionUrl,
					actionText: input.entityType === "license" ? "Open license" : "Open contract",
				},
			});

			if (emailActionUrl) {
				const email = await lookupUserEmail(userId);
				if (email) {
					try {
						await sendApprovalActionEmail({
							to: email,
							title: input.title,
							message: input.message,
							actionUrl: emailActionUrl,
						});
					} catch (emailError) {
						console.warn(`Approval email failed for ${userId}:`, emailError);
					}
				}
			}
		} catch (error) {
			console.error(`Failed to notify approval assignee ${userId}:`, error);
		}
	}
}
