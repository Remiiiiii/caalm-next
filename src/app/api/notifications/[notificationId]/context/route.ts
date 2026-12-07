import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	notificationHrefFor,
	primaryActionLabelFor,
} from "@/lib/notifications/entityLinks";
import {
	ownsNotification,
	toNotificationSessionUser,
} from "@/lib/notifications/session";
import { daysUntilExpiry } from "@/lib/renewals/autoRenew";
import { getNoticeThresholds } from "@/lib/renewals/expiryNotice";
import { hasPermission } from "@/lib/rbac/permissions";
import { notificationService } from "@/lib/services/notificationService";
import { getOrganizationTimezone } from "@/lib/timezone/org";

const ENTITY_CONFIG: Record<
	string,
	{
		collectionKey: keyof typeof appwriteConfig;
		viewPermission: string;
		nameField: string;
		expiryField: string;
	}
> = {
	contract: {
		collectionKey: "contractsCollectionId",
		viewPermission: PERMISSIONS.CONTRACTS.VIEW,
		nameField: "contractName",
		expiryField: "contractExpiryDate",
	},
	license: {
		collectionKey: "licensesCollectionId",
		viewPermission: PERMISSIONS.LICENSES.VIEW,
		nameField: "licenseName",
		expiryField: "licenseExpiryDate",
	},
	audit: {
		collectionKey: "auditsCollectionId",
		viewPermission: PERMISSIONS.AUDIT.VIEW,
		nameField: "auditName",
		expiryField: "auditExpiryDate",
	},
};

/**
 * Detail-pane context for one notification (spec §7.4): facts, the reminder
 * schedule, and the actions this person may take, or { unavailable: true }
 * when the linked record is gone or out of their scope.
 */
export async function GET(
	_request: NextRequest,
	{ params }: { params: Promise<{ notificationId: string }> },
) {
	try {
		const currentUser = await getCurrentUser();
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const session = toNotificationSessionUser(currentUser);

		const { notificationId } = await params;
		const notification =
			await notificationService.getNotificationById(notificationId);
		if (!notification || !ownsNotification(notification, session)) {
			return NextResponse.json(
				{ error: "Notification not found" },
				{ status: 404 },
			);
		}

		const entityType = notification.entityType;
		const entityId = notification.entityId;

		// No linked record: fall back to whatever the notification itself stored.
		if (!entityType || !entityId) {
			return NextResponse.json({
				success: true,
				data: {
					facts: null,
					reminders: [],
					actions: {
						primary: notification.actionUrl
							? { label: notification.actionText || "View", url: notification.actionUrl }
							: null,
						secondary: [],
					},
				},
			});
		}

		const config = ENTITY_CONFIG[entityType];
		if (!config) {
			return NextResponse.json({ success: true, data: { unavailable: true } });
		}

		const allowed = await hasPermission(
			session.profileId,
			config.viewPermission,
		);
		if (!allowed) {
			return NextResponse.json({ success: true, data: { unavailable: true } });
		}

		const { tablesDB } = await createAdminClient();
		const collectionId = appwriteConfig[config.collectionKey] as
			| string
			| undefined;
		if (!collectionId) {
			return NextResponse.json({ success: true, data: { unavailable: true } });
		}

		let record: Record<string, unknown>;
		try {
			record = (await tablesDB.getRow({
				databaseId: appwriteConfig.databaseId!,
				tableId: collectionId,
				rowId: entityId,
			})) as unknown as Record<string, unknown>;
		} catch {
			return NextResponse.json({ success: true, data: { unavailable: true } });
		}

		const timeZone = await getOrganizationTimezone(
			typeof record.orgId === "string" ? record.orgId : null,
		);
		const expiry = record[config.expiryField] as string | undefined;
		const daysLeft = expiry
			? daysUntilExpiry(expiry, new Date(), timeZone)
			: null;
		const thresholds = getNoticeThresholds(
			record.renewalNoticeDays as number | string | null,
		);

		const facts = {
			entityLabel: entityType.charAt(0).toUpperCase() + entityType.slice(1),
			name: (record[config.nameField] as string) || "Untitled",
			department: (record.department as string) || null,
			dueAt: expiry || null,
			daysLeft,
			owner: Array.isArray(record.assignedManagers)
				? (record.assignedManagers as string[])[0] || null
				: null,
		};

		const expiryDate = expiry ? new Date(expiry) : null;
		const reminders = thresholds
			.sort((a, b) => b - a)
			.map((days) => {
				const date = expiryDate
					? new Date(expiryDate.getTime() - days * 24 * 60 * 60 * 1000).toISOString()
					: null;
				return {
					days,
					date,
					status:
						daysLeft === null
							? "upcoming"
							: daysLeft === days
								? "this_one"
								: daysLeft < days
									? "sent"
									: "upcoming",
				};
			});

		const href = notificationHrefFor(entityType, entityId);

		return NextResponse.json({
			success: true,
			data: {
				facts,
				reminders,
				actions: {
					primary: href
						? { label: primaryActionLabelFor(entityType), url: href }
						: null,
					secondary: [],
				},
			},
		});
	} catch (error) {
		console.error("Failed to build notification context:", error);
		return NextResponse.json(
			{ error: "Failed to build notification context" },
			{ status: 500 },
		);
	}
}
