import { Query } from "node-appwrite";
import { PERMISSIONS } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { isITDepartment } from "@/lib/rbac/it-department";
import { getUserPermissions } from "@/lib/rbac/permissions";
import {
	NotificationService,
	notificationService,
} from "@/lib/services/notificationService";
import { getUsersByRoleNames } from "@/lib/utils/get-users-by-role";
import { ticketNotificationMetadata } from "@/lib/notifications/ticketFacts";
import type { Ticket } from "./ticket.types";

type StaffRecipient = {
	userId: string;
	email: string;
	name: string;
};

const TICKET_NOTIFICATION_TYPES = [
	{
		type_key: "ticket-created",
		label: "Ticket Created",
		icon: "ticket",
		color_classes: "text-blue-600",
		bg_color_classes: "bg-blue-50",
		priority: "medium" as const,
		enabled: true,
		description: "In-app alert when a new support ticket is submitted",
	},
	{
		type_key: "ticket-received",
		label: "Ticket Received",
		icon: "ticket",
		color_classes: "text-green-600",
		bg_color_classes: "bg-green-50",
		priority: "medium" as const,
		enabled: true,
		description:
			"Confirmation for the submitter with their ticket reference number",
	},
	{
		type_key: "ticket-pr-opened",
		label: "Ticket PR Opened",
		icon: "git-pull-request",
		color_classes: "text-purple-600",
		bg_color_classes: "bg-purple-50",
		priority: "medium" as const,
		enabled: true,
		description: "In-app alert when a ticket pull request is ready for review",
	},
	{
		type_key: "ticket-completed",
		label: "Ticket Completed",
		icon: "check-circle",
		color_classes: "text-green-600",
		bg_color_classes: "bg-green-50",
		priority: "medium" as const,
		enabled: true,
		description: "Notice for the submitter when their ticket is resolved/closed",
	},
] as const;

let ticketTypesEnsured: Promise<void> | null = null;

/** Create ticket notification type rows once if they are missing from Appwrite. */
export async function ensureTicketNotificationTypes(): Promise<void> {
	if (!ticketTypesEnsured) {
		ticketTypesEnsured = (async () => {
			const service = new NotificationService();
			for (const type of TICKET_NOTIFICATION_TYPES) {
				try {
					const existing = await service.getNotificationType(type.type_key);
					if (!existing) {
						await service.createNotificationType({ ...type });
					}
				} catch (error) {
					console.warn(
						`[tickets] failed to ensure notification type ${type.type_key}`,
						error,
					);
				}
			}
		})();
	}
	await ticketTypesEnsured;
}

async function listOrgUserIds(orgId: string): Promise<string[]> {
	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: appwriteConfig.databaseId || "default-db",
		tableId: "user_organizations",
		queries: [Query.equal("orgId", orgId), Query.limit(500)],
	});
	return result.rows
		.map((row) => (row as { userId?: string }).userId)
		.filter((id): id is string => Boolean(id));
}

async function resolveUserProfile(userId: string): Promise<{
	$id: string;
	email?: string;
	fullName?: string;
	department?: string;
	departmentLabel?: string;
} | null> {
	const { tablesDB } = await createAdminClient();
	const databaseId = appwriteConfig.databaseId || "default-db";
	const tableId = appwriteConfig.usersCollectionId || "users";

	try {
		const user = await tablesDB.getRow({
			databaseId,
			tableId,
			rowId: userId,
		});
		return user as {
			$id: string;
			email?: string;
			fullName?: string;
			department?: string;
			departmentLabel?: string;
		};
	} catch {
		// user_organizations / user_roles often store Auth accountId
	}

	const byAccount = await tablesDB.listRows({
		databaseId,
		tableId,
		queries: [Query.equal("accountId", userId), Query.limit(1)],
	});
	const row = byAccount.rows[0];
	return row
		? (row as {
				$id: string;
				email?: string;
				fullName?: string;
				department?: string;
				departmentLabel?: string;
			})
		: null;
}

function toRecipient(user: {
	$id: string;
	email?: string;
	fullName?: string;
}): StaffRecipient {
	return {
		userId: user.$id,
		email: String(user.email || ""),
		name: String(user.fullName || user.email || "CAALM user"),
	};
}

/**
 * Who should get ticket alerts:
 * 1) Users with ticket-assign / platform elevate (IT staff + elevated ops)
 * 2) Department Managers whose department is IT
 *
 * Why both: tickets are IT work. DMs only have TICKETS.VIEW/CREATE in the seed,
 * so ASSIGN-only targeting silently skipped the IT department manager.
 */
export async function listTicketStaffRecipients(
	orgId: string,
): Promise<StaffRecipient[]> {
	const byDocId = new Map<string, StaffRecipient>();

	const userIds = await listOrgUserIds(orgId);
	for (const userId of userIds) {
		try {
			const permissions = await getUserPermissions(userId, orgId);
			const isStaff =
				permissions.includes(PERMISSIONS.TICKETS.ASSIGN) ||
				permissions.includes(PERMISSIONS.PLATFORM.ELEVATE);
			if (!isStaff) continue;

			const user = await resolveUserProfile(userId);
			if (!user?.$id) continue;
			byDocId.set(user.$id, toRecipient(user));
		} catch (error) {
			console.warn("[tickets] staff recipient lookup failed", userId, error);
		}
	}

	try {
		// Do not filter status=active — many profiles have null status.
		const managers = await getUsersByRoleNames(
			["Department Manager", "manager"],
			orgId,
		);
		for (const manager of managers) {
			if (
				!isITDepartment({
					department: manager.department,
					departmentLabel: manager.departmentLabel,
				})
			) {
				continue;
			}
			const docId = String(manager.$id || "").trim();
			if (!docId || byDocId.has(docId)) continue;
			byDocId.set(docId, toRecipient(manager));
		}
	} catch (error) {
		console.warn("[tickets] IT department manager lookup failed", error);
	}

	return [...byDocId.values()];
}

export async function notifyTicketSubmitter(input: {
	ticket: Ticket;
}): Promise<void> {
	await ensureTicketNotificationTypes();

	const ticketNumber = input.ticket.ticketNumber || input.ticket.$id;
	const caalmUrl = `/tickets/${input.ticket.$id}`;
	const title = `Ticket received: ${ticketNumber}`;
	const message = `Your ticket "${input.ticket.title}" was submitted. Save this number for reference: ${ticketNumber}.`;

	try {
		await notificationService.createNotification({
			type: "ticket-received",
			title,
			message,
			userId: input.ticket.submittedByUserId,
			priority: "medium",
			actionUrl: caalmUrl,
			actionText: "View ticket",
			entityType: "ticket",
			entityId: input.ticket.$id,
			metadata: ticketNotificationMetadata(input.ticket),
		});
	} catch (error) {
		console.warn("[tickets] submitter in-app notification failed", error);
	}

	const profile = await resolveUserProfile(input.ticket.submittedByUserId);
	const email = profile?.email?.trim();
	if (!email) {
		console.warn(
			`[tickets] no email for submitter ${input.ticket.submittedByUserId}`,
		);
		return;
	}

	try {
		const { mailgunService } = await import("@/lib/services/mailgun");
		const { brandButton, renderBrandedEmail } = await import(
			"@/lib/email/brand-layout"
		);
		const { escapeHtml } = await import("@/lib/email/signature");
		await mailgunService.sendEmail({
			to: email,
			subject: title,
			text: `${message}\n\nOpen in CAALM: ${caalmUrl}`,
			html: renderBrandedEmail(
				"Your support ticket was received",
				`<div style="background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 16px 18px; margin: 0 0 8px 0; color: rgba(255,255,255,.9); font-size: 14px; line-height: 1.55;">
<p style="margin: 0;"><strong>Ticket number:</strong> ${escapeHtml(ticketNumber)}</p>
<p style="margin: 8px 0 0 0;"><strong>Title:</strong> ${escapeHtml(input.ticket.title)}</p>
</div>
<p style="margin: 14px 0 0 0; color: rgba(255,255,255,.7); font-size: 13px;">Save this number if you need to follow up.</p>
${brandButton(caalmUrl, "View ticket in CAALM")}`,
			),
			orgId: input.ticket.orgId,
		});
	} catch (error) {
		console.warn("[tickets] submitter email notification failed", error);
	}
}

/** Submitter notice when their ticket is resolved/closed, however it closed. */
export async function notifyTicketSubmitterOnCompletion(input: {
	ticket: Ticket;
}): Promise<void> {
	await ensureTicketNotificationTypes();

	const ticketNumber = input.ticket.ticketNumber || input.ticket.$id;
	const caalmUrl = `/tickets/${input.ticket.$id}`;
	const title = `Ticket resolved: ${ticketNumber}`;
	const message = `Your ticket "${input.ticket.title}" (${ticketNumber}) has been resolved.`;

	try {
		await notificationService.createNotification({
			type: "ticket-completed",
			title,
			message,
			userId: input.ticket.submittedByUserId,
			priority: "medium",
			actionUrl: caalmUrl,
			actionText: "View ticket",
			entityType: "ticket",
			entityId: input.ticket.$id,
			metadata: ticketNotificationMetadata(input.ticket),
		});
	} catch (error) {
		console.warn("[tickets] submitter completion notification failed", error);
	}

	const profile = await resolveUserProfile(input.ticket.submittedByUserId);
	const email = profile?.email?.trim();
	if (!email) return;

	try {
		const { mailgunService } = await import("@/lib/services/mailgun");
		const { brandButton, renderBrandedEmail } = await import(
			"@/lib/email/brand-layout"
		);
		const { escapeHtml } = await import("@/lib/email/signature");
		await mailgunService.sendEmail({
			to: email,
			subject: title,
			text: `${message}\n\nOpen in CAALM: ${caalmUrl}`,
			html: renderBrandedEmail(
				"Your support ticket was resolved",
				`<div style="background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 16px 18px; margin: 0 0 8px 0; color: rgba(255,255,255,.9); font-size: 14px; line-height: 1.55;">
<p style="margin: 0;"><strong>Ticket number:</strong> ${escapeHtml(ticketNumber)}</p>
<p style="margin: 8px 0 0 0;"><strong>Title:</strong> ${escapeHtml(input.ticket.title)}</p>
</div>
${brandButton(caalmUrl, "View ticket in CAALM")}`,
			),
		});
	} catch (error) {
		console.warn("[tickets] submitter completion email failed", error);
	}
}

export async function notifyTicketStaff(input: {
	ticket: Ticket;
	kind: "issue_created" | "pr_opened";
}): Promise<void> {
	await ensureTicketNotificationTypes();

	const recipients = await listTicketStaffRecipients(input.ticket.orgId);
	if (recipients.length === 0) {
		console.warn(
			`[tickets] no staff recipients for org ${input.ticket.orgId} (ticket ${input.ticket.$id})`,
		);
		return;
	}

	const ticketNumber = input.ticket.ticketNumber || input.ticket.$id;
	const isIssue = input.kind === "issue_created";
	const title = isIssue
		? `New ticket ${ticketNumber}: ${input.ticket.title}`
		: `PR ready for review: ${ticketNumber}`;
	const githubUrl = isIssue ? input.ticket.githubIssueUrl : input.ticket.prUrl;
	// Ticket detail page works for staff + IT DMs (IT portal may redirect non-IT dept).
	const caalmUrl = `/tickets/${input.ticket.$id}`;
	const message = isIssue
		? `${input.ticket.submittedByName} submitted a ${input.ticket.severity} ticket (${ticketNumber}) from ${input.ticket.department}.`
		: `A pull request is ready for ${ticketNumber}: ${input.ticket.title}.`;

	for (const recipient of recipients) {
		try {
			await notificationService.createNotification({
				type: isIssue ? "ticket-created" : "ticket-pr-opened",
				title,
				message,
				userId: recipient.userId,
				priority: input.ticket.severity === "critical" ? "high" : "medium",
				actionUrl: caalmUrl,
				actionText: "Open ticket",
				entityType: "ticket",
				entityId: input.ticket.$id,
				metadata: {
					...ticketNotificationMetadata(input.ticket),
					githubUrl: githubUrl || null,
				},
			});
		} catch (error) {
			console.warn("[tickets] in-app notification failed", error);
		}

		if (recipient.email) {
			try {
				const { mailgunService } = await import("@/lib/services/mailgun");
				const { brandButton, renderBrandedEmail } = await import(
					"@/lib/email/brand-layout"
				);
				const { escapeHtml } = await import("@/lib/email/signature");
				await mailgunService.sendEmail({
					to: recipient.email,
					subject: title,
					text: `${message}\n\nTicket: ${ticketNumber}\nCAALM: ${caalmUrl}\nGitHub: ${githubUrl || "n/a"}`,
					html: renderBrandedEmail(
						"",
						`<p style="margin: 0 0 12px 0; color: rgba(255,255,255,.9); font-size: 15px; line-height: 1.55;">${escapeHtml(message)}</p>
<p style="margin: 0 0 8px 0; color: #ffffff; font-size: 14px; font-weight: 700;">${escapeHtml(ticketNumber)}</p>
${brandButton(caalmUrl, "Open in CAALM")}
${
	githubUrl
		? `<p style="margin: 0; text-align: center;"><a href="${escapeHtml(githubUrl)}" style="color: #0BC7D4; font-size: 13px;">Open on GitHub</a></p>`
		: ""
}`,
					),
		orgId: input.ticket.orgId,
				});
			} catch (error) {
				console.warn("[tickets] email notification failed", error);
			}
		}
	}
}
