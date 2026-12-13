import { type NextRequest, NextResponse } from "next/server";
import {
	lookupUserRow,
	parseWorkflowState,
} from "@/lib/approvals/ContractApprovalWorkflowService";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser, getUserByEmail } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { getDocumentAiSummary } from "@/lib/notifications/documentAiSummary";
import {
	notificationHrefFor,
	primaryActionLabelFor,
} from "@/lib/notifications/entityLinks";
import { resolveCalendarDueAt } from "@/lib/notifications/calendarDueAt";
import {
	approvalFactsFromMetadata,
	type Fact,
	factsFromMetadata,
} from "@/lib/notifications/metadataFacts";
import { TRIAL_EXPIRY_WARNING_TYPE_KEY } from "@/lib/billing/trial-expiry-notification-types";
import {
	ownsNotification,
	toNotificationSessionUser,
} from "@/lib/notifications/session";
import { getFileShareViewActionText } from "@/lib/files/fileShareNotification";
import {
	buildTicketFacts,
	isTicketNotificationType,
	ticketFactsFromMetadata,
	ticketIdFromNotification,
} from "@/lib/notifications/ticketFacts";
import { daysUntilExpiry } from "@/lib/renewals/autoRenew";
import { getNoticeThresholds } from "@/lib/renewals/expiryNotice";
import { isITDepartment } from "@/lib/rbac/it-department";
import { hasPermission } from "@/lib/rbac/permissions";
import { notificationService } from "@/lib/services/notificationService";
import { getTicketById } from "@/lib/tickets/ticket.repository";
import { formatInTimezone } from "@/lib/timezone";
import { getOrganizationTimezone } from "@/lib/timezone/org";
import { resolveAvatarDisplayUrl } from "@/lib/utils";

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

		// IT tickets: load the live row so priority/status/people stay current
		// even when the original notification metadata was sparse.
		const ticketId = ticketIdFromNotification({
			entityType,
			entityId,
			metadata: notification.metadata,
		});
		if (
			ticketId &&
			(isTicketNotificationType(notification.type) || entityType === "ticket")
		) {
			const includeGithub = isITDepartment({
				department:
					typeof currentUser.department === "string"
						? currentUser.department
						: null,
				departmentLabel:
					typeof currentUser.departmentLabel === "string"
						? currentUser.departmentLabel
						: null,
			});
			const ticket = await getTicketById(ticketId);
			const ticketActions = {
				primary: notification.actionUrl
					? {
							label: notification.actionText || "Open ticket",
							url: notification.actionUrl,
						}
					: {
							label: "Open ticket",
							url: `/tickets/${ticketId}`,
						},
				secondary: [] as { label: string; url: string }[],
			};

			if (!ticket) {
				return NextResponse.json({
					success: true,
					data: {
						facts:
							ticketFactsFromMetadata(notification.metadata, {
								includeGithub,
							}) ||
							factsFromMetadata(notification.type, notification.metadata),
						dueAt: notification.dueAt || null,
						reminders: [],
						actions: ticketActions,
					},
				});
			}

			const submitterRow = await lookupUserRow(ticket.submittedByUserId);
			const assigneeRow = ticket.assigneeCaalmUserId
				? await lookupUserRow(ticket.assigneeCaalmUserId)
				: null;
			const assigneeName =
				(typeof assigneeRow?.fullName === "string" &&
					assigneeRow.fullName.trim()) ||
				(typeof assigneeRow?.email === "string" && assigneeRow.email.trim()) ||
				null;

			return NextResponse.json({
				success: true,
				data: {
					facts: buildTicketFacts({
						ticket,
						includeGithub,
						submitterImageUrl: resolveAvatarDisplayUrl({
							avatar:
								typeof submitterRow?.avatar === "string"
									? submitterRow.avatar
									: null,
							profileImageId:
								typeof submitterRow?.profileImageId === "string"
									? submitterRow.profileImageId
									: null,
						}),
						assigneeName,
						assigneeImageUrl: assigneeRow
							? resolveAvatarDisplayUrl({
									avatar:
										typeof assigneeRow.avatar === "string"
											? assigneeRow.avatar
											: null,
									profileImageId:
										typeof assigneeRow.profileImageId === "string"
											? assigneeRow.profileImageId
											: null,
								})
							: null,
					}),
					dueAt: notification.dueAt || null,
					reminders: [],
					actions: ticketActions,
				},
			});
		}

		// No linked record, or an entity type we don't look up a live record for
		// (task/file/finding) — fall back to whatever the notification
		// itself stored, rather than wrongly reporting the record as deleted.
		if (!entityType || !entityId || !config) {
			const facts = await enrichMetadataFacts(
				notification.type,
				notification.metadata,
				notification.$createdAt,
			);
			const dueAt = await resolveNotificationDueAt(notification);
			return NextResponse.json({
				success: true,
				data: {
					facts,
					dueAt,
					reminders: [],
					actions: {
						primary: resolveMetadataPrimaryAction(notification),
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
		const ownerId = Array.isArray(record.assignedManagers)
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
			const dateLabel = formatInTimezone(expiry, "MMM d, yyyy", timeZone);
			facts.push({
				label: "Ends",
				value: dateLabel,
				...(daysLeft !== null
					? isExpired
						? { dangerText: `${Math.abs(daysLeft)} days ago` }
						: {
								subText:
									daysLeft === 1 ? "1 day left" : `${daysLeft} days left`,
							}
					: {}),
			});
		}
		if (ownerId) {
			const ownerRow = await lookupUserRow(ownerId);
			const ownerName =
				(typeof ownerRow?.fullName === "string" && ownerRow.fullName.trim()) ||
				(typeof ownerRow?.email === "string" && ownerRow.email.trim()) ||
				null;
			// Never surface the raw id as the display value when lookup fails.
			if (ownerName) {
				facts.push({
					label: "Owner",
					value: ownerName,
					ownerId: String(ownerRow?.$id || ownerId),
					ownerImageUrl: resolveAvatarDisplayUrl({
						avatar:
							typeof ownerRow?.avatar === "string" ? ownerRow.avatar : null,
						profileImageId:
							typeof ownerRow?.profileImageId === "string"
								? ownerRow.profileImageId
								: null,
					}),
				});
			}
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
				const totalSteps = workflowState.steps.length;
				facts.push({
					label: "Approval stage",
					value:
						currentStep?.label || String(record.currentApprovalStage || "—"),
				});
				facts.push({
					label: "Progress",
					value: `${completedCount} of ${totalSteps}`,
					progressCompleted: completedCount,
					progressTotal: totalSteps,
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

function parseMetadata(
	metadataRaw?: string | Record<string, unknown> | null,
): Record<string, unknown> | null {
	if (!metadataRaw) return null;
	if (typeof metadataRaw === "object" && !Array.isArray(metadataRaw)) {
		return metadataRaw;
	}
	if (typeof metadataRaw !== "string") return null;
	try {
		return JSON.parse(metadataRaw) as Record<string, unknown>;
	} catch {
		return null;
	}
}

/**
 * Calendar highlight date for non-entity notifications. Falls back to the
 * org's currentPeriodEnd for legacy trial-expiry rows that never stored dueAt.
 */
async function resolveNotificationDueAt(notification: {
	type: string;
	dueAt?: string | null;
	metadata?: string | null;
	message?: string | null;
	title?: string | null;
}): Promise<string | null> {
	const fromFields = resolveCalendarDueAt({
		dueAt: notification.dueAt,
		metadata: notification.metadata,
		message: notification.message,
		title: notification.title,
	});
	if (fromFields) return fromFields;

	if (notification.type !== TRIAL_EXPIRY_WARNING_TYPE_KEY) return null;

	const metadata = parseMetadata(notification.metadata);
	const organizationId =
		typeof metadata?.organizationId === "string"
			? metadata.organizationId.trim()
			: "";
	if (!organizationId) return null;

	try {
		const { getOrganization } = await import("@/lib/rbac/organizations");
		const org = await getOrganization(organizationId);
		const end = org?.currentPeriodEnd;
		if (end && !Number.isNaN(new Date(end).getTime())) return end;
	} catch {
		/* org missing or unreadable — calendar stays hidden */
	}
	return null;
}

/** Footer open action: stored actionUrl, or file previewer from metadata.fileId. */
function resolveMetadataPrimaryAction(notification: {
	type: string;
	actionUrl?: string | null;
	actionText?: string | null;
	metadata?: string | null;
}): { label: string; url: string } | null {
	if (notification.actionUrl) {
		return {
			label: notification.actionText || "View",
			url: notification.actionUrl,
		};
	}

	if (
		notification.type !== "file_shared" &&
		notification.type !== "file-uploaded" &&
		notification.type !== "file-shared"
	) {
		return null;
	}

	const metadata = parseMetadata(notification.metadata);
	const fileId =
		typeof metadata?.fileId === "string" ? metadata.fileId.trim() : "";
	if (!fileId) return null;

	const fileName =
		typeof metadata?.fileName === "string" ? metadata.fileName : undefined;
	const fileType =
		typeof metadata?.fileType === "string"
			? metadata.fileType
			: typeof metadata?.type === "string"
				? metadata.type
				: undefined;
	const extension =
		typeof metadata?.extension === "string" ? metadata.extension : undefined;

	return {
		url: `/shared/files/${fileId}`,
		label: getFileShareViewActionText({
			name: fileName,
			type: fileType,
			extension,
		}),
	};
}

function formatByteSize(bytes: number): string {
	const k = 1024;
	const sizes = ["Bytes", "KB", "MB", "GB"];
	const i = Math.min(
		sizes.length - 1,
		Math.floor(Math.log(bytes) / Math.log(k)),
	);
	return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
}

/**
 * Fill gaps in stamped metadata for access-request and file-share notices
 * so older sparse notifications still show the fields approvers/recipients need.
 */
async function enrichMetadataFacts(
	type: string,
	metadataRaw: string | null | undefined,
	createdAt?: string | null,
): Promise<Fact[] | null> {
	const metadata = parseMetadata(metadataRaw) || {};
	const requestedOnFallback =
		typeof createdAt === "string" ? createdAt.slice(0, 10) : null;

	if (type === "new-user-request") {
		const email =
			typeof metadata.userEmail === "string" ? metadata.userEmail.trim() : "";
		const requester = email ? await getUserByEmail(email).catch(() => null) : null;
		const enriched = {
			...metadata,
			userId: metadata.userId || requester?.$id || null,
			userFullName:
				metadata.userFullName || requester?.fullName || requester?.name || null,
			department:
				metadata.department ||
				requester?.department ||
				requester?.departmentLabel ||
				null,
			organization:
				metadata.organization || requester?.orgId || "default_organization",
			requestedAccess: metadata.requestedAccess || "CAALM account",
			requestStatus: metadata.requestStatus || "Pending review",
			requestedOn: metadata.requestedOn || requestedOnFallback,
			userImageUrl: requester
				? resolveAvatarDisplayUrl({
						avatar:
							typeof requester.avatar === "string" ? requester.avatar : null,
						profileImageId:
							typeof requester.profileImageId === "string"
								? requester.profileImageId
								: null,
					})
				: null,
		};
		return factsFromMetadata(type, JSON.stringify(enriched));
	}

	if (type === "file_shared" || type === "file-uploaded") {
		const fileId =
			typeof metadata.fileId === "string" ? metadata.fileId.trim() : "";
		let fileRow: Record<string, unknown> | null = null;
		if (fileId && appwriteConfig.filesCollectionId) {
			try {
				const { tablesDB } = await createAdminClient();
				fileRow = (await tablesDB.getRow({
					databaseId: appwriteConfig.databaseId!,
					tableId: appwriteConfig.filesCollectionId,
					rowId: fileId,
				})) as unknown as Record<string, unknown>;
			} catch {
				fileRow = null;
			}
		}

		const sharedById =
			typeof metadata.sharedBy === "string" ? metadata.sharedBy.trim() : "";
		const sharerRow = sharedById ? await lookupUserRow(sharedById) : null;
		const rawType = String(fileRow?.type || metadata.fileType || "").toLowerCase();
		const fileTypeLabel =
			typeof metadata.fileType === "string" && metadata.fileType.trim()
				? metadata.fileType
				: rawType === "image"
					? "Image"
					: rawType === "video" || rawType === "audio"
						? "Media"
						: rawType === "document"
							? "Document"
							: typeof fileRow?.extension === "string" && fileRow.extension
								? String(fileRow.extension).toUpperCase()
								: null;
		const sizeRaw = fileRow?.size;
		const sizeNum =
			typeof sizeRaw === "number"
				? sizeRaw
				: typeof sizeRaw === "string"
					? Number(sizeRaw)
					: null;
		const enriched = {
			...metadata,
			fileName: metadata.fileName || fileRow?.name || null,
			fileType: fileTypeLabel,
			fileSizeLabel:
				metadata.fileSizeLabel ||
				(typeof sizeNum === "number" &&
				Number.isFinite(sizeNum) &&
				sizeNum > 0
					? formatByteSize(sizeNum)
					: null),
			sharedBy: sharedById || null,
			sharedByName:
				metadata.sharedByName ||
				(typeof sharerRow?.fullName === "string" && sharerRow.fullName) ||
				(typeof sharerRow?.email === "string" && sharerRow.email) ||
				null,
			sharedByImageUrl: sharerRow
				? resolveAvatarDisplayUrl({
						avatar:
							typeof sharerRow.avatar === "string" ? sharerRow.avatar : null,
						profileImageId:
							typeof sharerRow.profileImageId === "string"
								? sharerRow.profileImageId
								: null,
					})
				: null,
			accessLabel: metadata.accessLabel || "Can view",
			department:
				metadata.department ||
				(typeof fileRow?.department === "string" && fileRow.department) ||
				null,
			sharedOn: metadata.sharedOn || requestedOnFallback,
		};
		return factsFromMetadata(type, JSON.stringify(enriched));
	}

	return factsFromMetadata(type, metadataRaw);
}
