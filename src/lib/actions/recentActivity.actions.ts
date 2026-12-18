"use server";

import { ID, Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { buildActivityAuditEntry } from "@/lib/audits/mirror-activity";
import { logAuditEvent } from "@/lib/services/audit-logger";

export interface RecentActivity {
	$id: string;
	action: string;
	description: string;
	userId?: string;
	userName?: string;
	contractId?: string;
	contractName?: string;
	eventId?: string;
	eventTitle?: string;
	department?: string;
	timestamp: string;
	type: "contract" | "user" | "event" | "notification" | "file";
	$createdAt: string;
	$updatedAt: string;
}

export interface CreateRecentActivityData {
	action: string;
	description: string;
	userId?: string;
	userName?: string;
	contractId?: string;
	contractName?: string;
	eventId?: string;
	eventTitle?: string;
	department?: string;
	type: "contract" | "user" | "event" | "notification" | "file";
	orgId?: string;
	/** Skip the audit mirror when the caller already wrote a richer log. */
	skipAudit?: boolean;
}

/**
 * Get recent activities from the database
 */
export async function getRecentActivities(
	limit: number = 15,
	/** Tenant scope. Callers serving a user must pass their verified org. */
	orgId?: string,
): Promise<RecentActivity[]> {
	try {
		if (!appwriteConfig.recentActivityCollectionId) {
			console.warn("Recent Activity collection ID not configured");
			return [];
		}

		const adminClient = await createAdminClient();
		const response = await adminClient.tablesDB.listRows({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.recentActivityCollectionId,
			queries: [
				...(orgId ? [Query.equal("orgId", orgId)] : []),
				Query.orderDesc("$createdAt"),
				Query.limit(limit),
			],
		});

		return response.rows as unknown as RecentActivity[];
	} catch (error) {
		console.error("Error fetching recent activities:", error);
		return [];
	}
}

/**
 * Create a new recent activity
 */
export async function createRecentActivity(
	data: CreateRecentActivityData,
): Promise<RecentActivity | null> {
	try {
		if (!appwriteConfig.recentActivityCollectionId) {
			console.warn("Recent Activity collection ID not configured");
			return null;
		}

		// Use default organization if orgId is not provided
		const orgId = data.orgId || "default_organization";

		// Exclude fields that are not in the Recent Activity collection schema
		const { department, skipAudit, ...dataWithoutExtras } = data;

		const activityData = {
			...dataWithoutExtras,
			orgId: orgId,
			timestamp: new Date().toISOString(),
		};

		const adminClient = await createAdminClient();
		const response = await adminClient.tablesDB.createRow({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.recentActivityCollectionId,
			rowId: ID.unique(),
			data: activityData,
		});

		const created = response as unknown as RecentActivity;

		if (!skipAudit) {
			void logAuditEvent(
				buildActivityAuditEntry({
					$id: created.$id,
					action: created.action || data.action,
					description: created.description || data.description,
					type: created.type || data.type,
					userId: data.userId,
					userName: data.userName,
					orgId,
					contractId: data.contractId,
					eventId: data.eventId,
				}),
			);
		}

		return created;
	} catch (error) {
		console.error("Error creating recent activity:", error);
		return null;
	}
}

/**
 * Create activity for contract events
 */
export async function createContractActivity(
	action: string,
	contractName: string,
	contractId?: string,
	userId?: string,
	userName?: string,
	options?: { skipAudit?: boolean },
): Promise<RecentActivity | null> {
	return createRecentActivity({
		action,
		description: contractName,
		contractId,
		contractName,
		userId,
		userName,
		type: "contract",
		skipAudit: options?.skipAudit,
	});
}

/**
 * Create activity for user events
 */
export async function createUserActivity(
	action: string,
	userName: string,
	userId?: string,
	department?: string,
): Promise<RecentActivity | null> {
	return createRecentActivity({
		action,
		description: userName,
		userId,
		userName,
		department,
		type: "user",
	});
}

/**
 * Create activity for event events
 */
export async function createEventActivity(
	action: string,
	eventTitle: string,
	eventId?: string,
	userId?: string,
	userName?: string,
	orgId?: string,
): Promise<RecentActivity | null> {
	return createRecentActivity({
		action,
		description: eventTitle,
		eventId,
		eventTitle,
		userId,
		userName,
		type: "event",
		orgId,
	});
}

/**
 * Create activity for file uploads
 */
export async function createFileActivity(
	action: string,
	fileName: string,
	userId?: string,
	userName?: string,
): Promise<RecentActivity | null> {
	return createRecentActivity({
		action,
		description: fileName,
		userId,
		userName,
		type: "file",
	});
}

/**
 * Create activity for notifications
 */
export async function createNotificationActivity(
	action: string,
	description: string,
	userId?: string,
	userName?: string,
	department?: string,
): Promise<RecentActivity | null> {
	return createRecentActivity({
		action,
		description,
		userId,
		userName,
		department,
		type: "notification",
	});
}

/**
 * Delete old activities (keep only the last 100)
 */
export async function cleanupOldActivities(): Promise<void> {
	try {
		if (!appwriteConfig.recentActivityCollectionId) {
			return;
		}

		// Get all activities ordered by creation date
		const adminClient = await createAdminClient();
		const response = await adminClient.tablesDB.listRows({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.recentActivityCollectionId,
			queries: [
				Query.orderDesc("$createdAt"),
				Query.limit(1000), // Get a large number to find old ones
			],
		});

		const activities = response.rows as unknown as RecentActivity[];

		// Keep only the first 100 (most recent)
		if (activities.length > 100) {
			const activitiesToDelete = activities.slice(100);

			// Delete old activities
			for (const activity of activitiesToDelete) {
				try {
					const adminClient = await createAdminClient();
					await adminClient.tablesDB.deleteRow({
						databaseId: appwriteConfig.databaseId,
						tableId: appwriteConfig.recentActivityCollectionId,
						rowId: activity.$id,
					});
				} catch (error) {
					console.error(`Error deleting activity ${activity.$id}:`, error);
				}
			}
		}
	} catch (error) {
		console.error("Error cleaning up old activities:", error);
	}
}
