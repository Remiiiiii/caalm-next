import type { NextRequest } from "next/server";
import { Query } from "node-appwrite";
import { isVisiblePendingInvitation } from "@/constants/status";
import { getActiveUsersCount } from "@/lib/actions/user.actions";
import { LicenseService } from "@/lib/api/licenses/services/LicenseService";
import { createApiAdminClient } from "@/lib/appwrite/api-client";
import { appwriteConfig } from "@/lib/appwrite/config";
import { flattenTableRow } from "@/lib/contracts/contract-row-to-file";
import { computeContractKpis } from "@/lib/dashboard/contract-kpis";
import { computeRiskImpact } from "@/lib/dashboard/risk-impact.service";
import { getDashboardUserComposition } from "@/lib/dashboard/user-composition";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { CACHE_KEYS, CACHE_TTLS } from "@/lib/services/cache-keys";
import CacheManager from "@/lib/services/cache-manager";
import { constructFileUrl } from "@/lib/utils";

export async function GET(request: NextRequest) {
	// Org member gate; orgId and userId come from the verified session, not the query
	const { denied, context } = await requirePermissionWithContext(request, {});
	if (denied) return denied;

	try {
		const { searchParams } = new URL(request.url);
		const orgId = context.orgId || "default_organization";
		const userId = context.userId;

		// Pagination parameters
		const page = parseInt(searchParams.get("page") || "1", 10);
		const limit = parseInt(searchParams.get("limit") || "20", 10);
		const offset = (page - 1) * limit;

		// Check ETag for conditional requests (304 Not Modified)
		const ifNoneMatch = request.headers.get("if-none-match");
		const isWarmUp = request.headers.get("X-Warm-Up") === "true";

		if (process.env.NODE_ENV === "development" && !isWarmUp) {
			console.log("Unified dashboard API called with:", {
				orgId,
				userId,
				page,
				limit,
			});
		}

		if (!userId) {
			console.error("Unified dashboard API: Missing userId parameter");
			return new Response(JSON.stringify({ error: "User ID is required" }), {
				status: 400,
				headers: { "content-type": "application/json" },
			});
		}

		// Check cache first (include pagination in cache key)
		// v20: contract file urls for expiry alert "More details"
		const cacheKey = `${CACHE_KEYS.dashboard.unified(orgId, userId)}:v20:page:${page}:limit:${limit}`;

		// Try to get cached data first to check ETag
		const existingCache = (await import("@/lib/services/redis-cache").then(
			(m) => m.get(cacheKey),
		)) as { timestamp?: string | number } | null;
		if (existingCache && ifNoneMatch && existingCache.timestamp) {
			const etag = `"${existingCache.timestamp}"`;
			if (ifNoneMatch === etag) {
				return new Response(null, {
					status: 304,
					headers: {
						ETag: etag,
						"Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
					},
				});
			}
		}

		// For warm-up requests with existing cache, return immediately
		if (isWarmUp && existingCache) {
			return new Response(JSON.stringify({ warmed: true, cached: true }), {
				status: 200,
				headers: {
					"content-type": "application/json",
				},
			});
		}

		const cachedData = await CacheManager.withCache(
			"dashboard/unified",
			cacheKey,
			async () => {
				const { tablesDB } = await createApiAdminClient();

				// Fetch all data simultaneously using Promise.allSettled for error handling
				const [
					contractsResult,
					usersResult,
					invitationsResult,
					filesResult,
					reportsResult,
					departmentsResult,
					reportTemplatesResult,
					notificationsResult,
					notificationsStatsResult,
					recentActivitiesResult,
					calendarEventsResult,
				] = await Promise.allSettled([
					// Contracts data - Paginated for performance
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId: appwriteConfig.contractsCollectionId || "contracts",
						queries: [
							Query.orderDesc("$createdAt"),
							Query.limit(limit),
							Query.offset(offset),
						],
					}),

					// Users data - Paginated for performance
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId: appwriteConfig.usersCollectionId || "users",
						queries: [
							Query.orderDesc("$createdAt"),
							Query.limit(limit),
							Query.offset(offset),
						],
					}),

					// Invitations data - reduced limit for faster initial load
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId: appwriteConfig.invitationsCollectionId || "invitations",
						queries: [Query.equal("orgId", orgId), Query.limit(50)],
					}),

					// Files data - reduced limit
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId: appwriteConfig.filesCollectionId || "files",
						queries: [Query.orderDesc("$createdAt"), Query.limit(20)],
					}),

					// Reports data - reduced limit
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId: appwriteConfig.reportsCollectionId || "reports",
						queries: [
							Query.equal("userId", userId),
							Query.orderDesc("$createdAt"),
							Query.limit(10),
						],
					}),

					// Departments data (static)
					Promise.resolve({ documents: [] }), // Placeholder for departments

					// Report templates data (static)
					Promise.resolve({ documents: [] }), // Placeholder for report templates

					// Notifications data - reduced limit
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId:
							appwriteConfig.notificationsCollectionId || "notifications",
						queries: [
							Query.equal("userId", userId),
							Query.orderDesc("$createdAt"),
							Query.limit(20),
						],
					}),

					// Notifications stats - use count query instead of full list
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId:
							appwriteConfig.notificationsCollectionId || "notifications",
						queries: [
							Query.equal("userId", userId),
							Query.limit(1), // Just need count, not full data
						],
					}),

					// Recent activities
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId:
							appwriteConfig.recentActivityCollectionId || "recent-activity",
						queries: [Query.orderDesc("$createdAt"), Query.limit(25)],
					}),

					// Calendar events - reduced limit
					tablesDB.listRows({
						databaseId: appwriteConfig.databaseId || "default-db",
						tableId:
							appwriteConfig.calendarEventsCollectionId || "calendar-events",
						queries: [Query.orderDesc("$createdAt"), Query.limit(20)],
					}),
				]);

				// Helper function to safely get results
				const getResult = (result: any) => {
					if (result.status === "fulfilled") {
						return {
							...result.value,
							documents: result.value.rows || result.value.documents || [],
						};
					}
					console.error("Database query failed:", result.reason);
					return { documents: [], total: 0 };
				};

				// Extract results safely
				const contracts = getResult(contractsResult);
				const users = getResult(usersResult);
				const invitations = getResult(invitationsResult);
				const files = getResult(filesResult);
				const reports = getResult(reportsResult);
				const notifications = getResult(notificationsResult);
				const notificationsStats = getResult(notificationsStatsResult);
				const recentActivities = getResult(recentActivitiesResult);
				const calendarEvents = getResult(calendarEventsResult);

				const [kpiContractsResult, activeUsers, userComposition] =
					await Promise.all([
						tablesDB.listRows({
							databaseId: appwriteConfig.databaseId || "default-db",
							tableId: appwriteConfig.contractsCollectionId || "contracts",
							queries: [Query.limit(500)],
						}),
						getActiveUsersCount(),
						getDashboardUserComposition(orgId),
					]);
				const kpiRows =
					kpiContractsResult.rows ||
					(kpiContractsResult as { documents?: typeof kpiContractsResult.rows })
						.documents ||
					[];
				const {
					totalContracts,
					expiringContracts,
					complianceRate,
					statusBreakdown,
				} = computeContractKpis(
					kpiRows,
					kpiContractsResult.total ?? kpiRows.length,
				);

				// Join Files rows so expiry alert "More details" can show the PDF
				// (same link the contract details page uses).
				const fileIds = Array.from(
					new Set(
						kpiRows
							.map((row: Record<string, unknown>) => {
								const flat = flattenTableRow(row);
								return typeof flat.fileId === "string" ? flat.fileId : null;
							})
							.filter((id): id is string => !!id),
					),
				);
				const filesById = new Map<string, Record<string, unknown>>();
				const FILE_ID_BATCH = 80;
				if (fileIds.length > 0 && appwriteConfig.filesCollectionId) {
					const batches: string[][] = [];
					for (let i = 0; i < fileIds.length; i += FILE_ID_BATCH) {
						batches.push(fileIds.slice(i, i + FILE_ID_BATCH));
					}
					const batchResults = await Promise.all(
						batches.map((batch) => {
							const fileQueries =
								batch.length === 1
									? [Query.equal("$id", batch[0]), Query.limit(batch.length)]
									: [
											Query.or(batch.map((id) => Query.equal("$id", id))),
											Query.limit(batch.length),
										];
							return tablesDB.listRows({
								databaseId: appwriteConfig.databaseId || "default-db",
								tableId: appwriteConfig.filesCollectionId!,
								queries: fileQueries,
							});
						}),
					);
					for (const result of batchResults) {
						for (const file of result.rows || []) {
							const flat = flattenTableRow(file as Record<string, unknown>);
							filesById.set(String(flat.$id), flat);
						}
					}
				}

				// Same 500-row scan as /contracts metrics — widget counts stay in sync
				const now = new Date();
				now.setHours(0, 0, 0, 0);
				const mappedDashboardContracts = kpiRows.map(
					(contract: Record<string, unknown>) => {
						const flat = flattenTableRow(contract);
						// Always recompute from expiry date — stored daysUntilExpiry goes stale.
						let daysUntilExpiry: number | undefined;
						let contractStatus =
							typeof flat.status === "string" ? flat.status : undefined;
						let expiredByDate = false;
						const expiryRaw = flat.contractExpiryDate;
						if (typeof expiryRaw === "string" && expiryRaw) {
							const expiryStr = expiryRaw.split("T")[0];
							const [year, month, day] = expiryStr.split("-").map(Number);
							const expiryDate = new Date(year, month - 1, day);
							expiryDate.setHours(0, 0, 0, 0);
							daysUntilExpiry = Math.floor(
								(expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
							);
							if (expiryDate < now) {
								expiredByDate = true;
								contractStatus = "expired";
							}
						}
						const amountRaw = flat.amount;
						const amount =
							typeof amountRaw === "number"
								? amountRaw
								: typeof amountRaw === "string" && amountRaw.trim() !== ""
									? Number.parseFloat(amountRaw)
									: undefined;

						const fileId =
							typeof flat.fileId === "string" ? flat.fileId : undefined;
						const fileRow = fileId ? filesById.get(fileId) : undefined;
						const bucketFileId =
							(typeof fileRow?.bucketFileId === "string" &&
								fileRow.bucketFileId) ||
							(typeof flat.bucketFileId === "string" && flat.bucketFileId) ||
							undefined;
						const urlFromFile =
							(typeof fileRow?.url === "string" && fileRow.url.trim()) ||
							(bucketFileId ? constructFileUrl(bucketFileId) : "") ||
							"";

						return {
							$id: flat.$id,
							$createdAt: flat.$createdAt,
							$updatedAt: flat.$updatedAt,
							type: "contract",
							name: flat.contractName || "Unnamed Contract",
							contractName: flat.contractName || "Unnamed Contract",
							contractExpiryDate: flat.contractExpiryDate,
							startDate: flat.startDate,
							isExpired: Boolean(flat.isExpired) || expiredByDate,
							daysUntilExpiry,
							status: contractStatus,
							department: flat.department,
							snoozedUntil: flat.snoozedUntil || null,
							amount: Number.isFinite(amount) ? amount : undefined,
							contractType:
								typeof flat.contractType === "string"
									? flat.contractType
									: undefined,
							vendor:
								(typeof flat.vendor === "string" && flat.vendor) ||
								(typeof flat.counterpartyLegalName === "string" &&
									flat.counterpartyLegalName) ||
								undefined,
							counterpartyLegalName:
								typeof flat.counterpartyLegalName === "string"
									? flat.counterpartyLegalName
									: undefined,
							counterpartyContactEmail:
								typeof flat.counterpartyContactEmail === "string"
									? flat.counterpartyContactEmail
									: undefined,
							counterpartyContactPhone:
								typeof flat.counterpartyContactPhone === "string"
									? flat.counterpartyContactPhone
									: undefined,
							fileId,
							bucketFileId,
							url: urlFromFile,
							owner:
								(typeof flat.contractOwnerId === "string" &&
									flat.contractOwnerId) ||
								(typeof flat.owner === "string" && flat.owner) ||
								undefined,
							assignedManagers: Array.isArray(flat.assignedManagers)
								? flat.assignedManagers
								: undefined,
						};
					},
				);

				// Calculate notifications stats
				const unreadNotifications = notificationsStats.documents.filter(
					(notification: any) => !notification.read,
				).length;
				const totalNotifications = notificationsStats.total;

				// Uninvited users load via /api/users/uninvited (not on critical path)
				const uninvitedUsers: unknown[] = [];

				const [riskImpactResult, licensesResult] = await Promise.allSettled([
					computeRiskImpact({
						userId,
						orgId,
						period: "ytd",
					}),
					LicenseService.listLicenses(orgId, {}, { limit: 500, offset: 0 }),
				]);

				const riskImpact =
					riskImpactResult.status === "fulfilled"
						? riskImpactResult.value
						: null;
				const dashboardLicenses =
					licensesResult.status === "fulfilled"
						? licensesResult.value.licenses
						: [];

				const unifiedData = {
					stats: {
						totalContracts,
						expiringContracts,
						activeUsers,
						complianceRate: `${complianceRate}%`,
						statusBreakdown,
						userComposition,
					},
					files: files.documents,
					invitations: invitations.documents.filter(
						(invitation: Record<string, unknown>) =>
							isVisiblePendingInvitation({
								status: String(invitation.status ?? ""),
								revoked: invitation.revoked,
							}),
					),
					authUsers: users.documents,
					uninvitedUsers: uninvitedUsers,
					contracts: mappedDashboardContracts,
					reports: reports.documents,
					departments: getResult(departmentsResult).documents,
					reportTemplates: getResult(reportTemplatesResult).documents,
					notifications: notifications.documents,
					notificationsStats: {
						unread: unreadNotifications,
						total: totalNotifications,
					},
					recentActivities: recentActivities.documents,
					calendarEvents: calendarEvents.documents,
					riskImpact,
					dashboardLicenses,
					// Pagination metadata
					pagination: {
						contracts: {
							page,
							limit,
							total: contracts.total,
							hasMore: offset + limit < contracts.total,
						},
						users: {
							page,
							limit,
							total: users.total,
							hasMore: offset + limit < users.total,
						},
					},
				};

				return {
					data: unifiedData,
					timestamp: Date.now(),
				};
			},
			CACHE_TTLS.veryLong,
		);

		// For warm-up requests, return immediately after triggering cache
		if (isWarmUp) {
			return new Response(JSON.stringify({ warmed: true }), {
				status: 200,
				headers: {
					"content-type": "application/json",
				},
			});
		}

		// Determine if this is a cache hit or miss
		const isCacheHit =
			cachedData.timestamp && Date.now() - cachedData.timestamp < 1000;

		return new Response(JSON.stringify(cachedData), {
			status: 200,
			headers: {
				"content-type": "application/json",
				"X-Cache": isCacheHit ? "HIT" : "MISS",
				// Cache response for 5 minutes in browser/CDN
				"Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
				// ETag for conditional requests
				ETag: `"${cachedData.timestamp}"`,
			},
		});
	} catch (error: unknown) {
		console.error("Error fetching unified dashboard data:", {
			error: error instanceof Error ? error.message : "Unknown error",
			stack: error instanceof Error ? error.stack : undefined,
			timestamp: new Date().toISOString(),
		});

		return new Response(
			JSON.stringify({
				error: (error as Error)?.message || "Failed to load dashboard data",
				timestamp: new Date().toISOString(),
				debug:
					process.env.NODE_ENV === "development"
						? {
								stack: error instanceof Error ? error.stack : undefined,
							}
						: undefined,
			}),
			{ status: 500, headers: { "content-type": "application/json" } },
		);
	}
}
