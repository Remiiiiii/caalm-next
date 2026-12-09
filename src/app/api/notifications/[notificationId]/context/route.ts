import { type NextRequest, NextResponse } from "next/server";
import { parseWorkflowState } from "@/lib/approvals/ContractApprovalWorkflowService";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { getDocumentAiSummary } from "@/lib/notifications/documentAiSummary";
import {
	notificationHrefFor,
	primaryActionLabelFor,
} from "@/lib/notifications/entityLinks";
import {
	approvalFactsFromMetadata,
	type Fact,
	factsFromMetadata,
} from "@/lib/notifications/metadataFacts";
import {
	ownsNotification,
	toNotificationSessionUser,
} from "@/lib/notifications/session";
import { daysUntilExpiry } from "@/lib/renewals/autoRenew";
import { getNoticeThresholds } from "@/lib/renewals/expiryNotice";
import { hasPermission } from "@/lib/rbac/permissions";
import { notificationService } from "@/lib/services/notificationService";
import { formatInTimezone } from "@/lib/timezone";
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
		const { notificationId } = await params;
		const [currentUser, notification] = await Promise.all([
			getCurrentUser(),
			notificationService.getNotificationById(notificationId),
		]);
		if (!currentUser) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}
		const session = toNotificationSessionUser(currentUser);

		if (!notification || !ownsNotification(notification, session)) {
			return NextResponse.json(
				{ error: "Notification not found" },
				{ status: 404 },
			);
		}

		const entityType = notification.entityType;
		const entityId = notification.entityId;
		const config = entityType ? ENTITY_CONFIG[entityType] : undefined;

		// No linked record, or an entity type we don't look up a live record for
		// (task/ticket/file/finding) — fall back to whatever the notification
		// itself stored, rather than wrongly reporting the record as deleted.
		if (!entityType || !entityId || !config) {
			return NextResponse.json({
				success: true,
				data: {
					facts: factsFromMetadata(notification.type, notification.metadata),
					dueAt: notification.dueAt || null,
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

		const isDocumentEntity = entityType === "contract" || entityType === "license";
		const [timeZone, documentSummary] = await Promise.all([
			getOrganizationTimezone(
				typeof record.orgId === "string" ? record.orgId : null,
			),
			isDocumentEntity
				? getDocumentAiSummary(entityType, entityId)
				: Promise.resolve(null),
		]);
		const expiry = record[config.expiryField] as string | undefined;
		const daysLeft = expiry
			? daysUntilExpiry(expiry, new Date(), timeZone)
			: null;
		const thresholds = getNoticeThresholds(
			record.renewalNoticeDays as number | string | null,
		);

		const entityLabel = entityType.charAt(0).toUpperCase() + entityType.slice(1);
		const owner = Array.isArray(record.assignedManagers)
			? (record.assignedManagers as string[])[0] || null
			: null;
		const facts: Fact[] = [
			{ label: entityLabel, value: (record[config.nameField] as string) || "Untitled" },
		];
		if (record.department) {
			facts.push({ label: "Department", value: String(record.department) });
		}
		if (expiry) {
			const isExpired = daysLeft !== null && daysLeft < 0;
			facts.push({
				label: "Ends",
				value: formatInTimezone(expiry, "MMM d, yyyy", timeZone),
				...(daysLeft !== null
					? isExpired
						? { dangerText: `${Math.abs(daysLeft)} days ago` }
						: { value: `${formatInTimezone(expiry, "MMM d, yyyy", timeZone)} · ${daysLeft} days left` }
					: {}),
			});
		}
		if (owner) {
			facts.push({ label: "Owner", value: owner });
		}
		if (isDocumentEntity) {
			if (documentSummary) {
				facts.push({ label: "Summary", value: documentSummary });
			}
			const workflowState = parseWorkflowState(
				record.approvalWorkflowState as string | null | undefined,
			);
			if (workflowState) {
				const currentStep = workflowState.steps[workflowState.currentStepIndex];
				const completedCount = workflowState.steps.filter(
					(s) => s.status === "complete",
				).length;
				facts.push({
					label: "Approval stage",
					value:
						currentStep?.label || String(record.currentApprovalStage || "—"),
				});
				facts.push({
					label: "Progress",
					value: `${completedCount} of ${workflowState.steps.length} steps complete`,
				});
			}
		}
		facts.push(...approvalFactsFromMetadata(notification.metadata));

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

		// Audits have no standalone detail page to deep-link to, so there's no
		// "Open audit" action — unlike contracts/licenses.
		const href =
			entityType === "audit" ? null : notificationHrefFor(entityType, entityId);

		return NextResponse.json({
			success: true,
			data: {
				facts,
				dueAt: expiry || null,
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
