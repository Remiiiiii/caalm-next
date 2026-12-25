/**
 * Optimized search API with debouncing support, caching, and streaming
 */

import { type NextRequest, NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { logApiPerformance } from "@/lib/monitoring/performance";
import {
	type PermissionContext,
	requirePermissionWithContext,
} from "@/lib/rbac/middleware";
import { getOrgMemberIdSet, isUserRowInOrg } from "@/lib/rbac/org-members";
import { CACHE_KEYS, CACHE_TTLS } from "@/lib/services/cache-keys";
import CacheManager from "@/lib/services/cache-manager";
import { excludeSoftDeletedQuery } from "@/lib/soft-delete";

export async function GET(request: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(request, {});
	if (denied) return denied;
	// Every query below is scoped to the caller's verified org (reports: their own)
	const orgId = context.orgId;
	if (!orgId) {
		return NextResponse.json(
			{ success: false, error: "Organization context required" },
			{ status: 400 },
		);
	}

	const startTime = Date.now();

	try {
		const { searchParams } = new URL(request.url);
		const query = searchParams.get("q") || "";
		const type = searchParams.get("type") || "all"; // all, users, contracts, reports
		const limit = parseInt(searchParams.get("limit") || "20", 10);

		// Build cache key
		const cacheKey = `${CACHE_KEYS.search.global(query)}:${type}:${limit}:${orgId}:${context.userId}`;

		// Check cache (short TTL for search results)
		const results = await CacheManager.withCache(
			"search",
			cacheKey,
			async () => {
				const { tablesDB } = await createAdminClient();

				// Search based on type
				switch (type) {
					case "users":
						return await searchUsers(tablesDB, orgId, query, limit);
					case "contracts":
						return await searchContracts(tablesDB, orgId, query, limit);
					case "reports":
						return await searchReports(tablesDB, context, query, limit);
					default: {
						// Search all types in parallel
						const [users, contracts, reports] = await Promise.all([
							searchUsers(tablesDB, orgId, query, Math.ceil(limit / 3)),
							searchContracts(tablesDB, orgId, query, Math.ceil(limit / 3)),
							searchReports(tablesDB, context, query, Math.ceil(limit / 3)),
						]);

						return {
							users,
							contracts,
							reports,
							total: users.length + contracts.length + reports.length,
						};
					}
				}
			},
			CACHE_TTLS.short, // 2 minutes for search
		);

		const duration = Date.now() - startTime;
		logApiPerformance("/api/search", "GET", duration, 200);

		return NextResponse.json({
			success: true,
			data: results,
			cached: true,
			duration,
		});
	} catch (error) {
		const duration = Date.now() - startTime;
		logApiPerformance("/api/search", "GET", duration, 500);

		console.error("Search API error:", error);
		return NextResponse.json(
			{
				success: false,
				error: toUserFacingErrorMessage(error, "Search failed"),
			},
			{ status: 500 },
		);
	}
}

/**
 * Search users
 */
async function searchUsers(
	tablesDB: any,
	orgId: string,
	query: string,
	limit: number,
) {
	if (!query) return [];

	const response = await tablesDB.listRows(
		appwriteConfig.databaseId,
		appwriteConfig.usersCollectionId,
		[
			Query.or([
				Query.contains("fullName", query),
				Query.contains("email", query),
			]),
			// Over-fetch, then keep only the caller's org members
			Query.limit(100),
		],
	);
	const memberIds = await getOrgMemberIdSet(orgId);

	return response.rows
		.filter((user: any) => isUserRowInOrg(user, orgId, memberIds))
		.slice(0, limit)
		.map((user: any) => ({
			id: user.$id,
			type: "user",
			name: user.fullName,
			email: user.email,
		}));
}

/**
 * Search contracts
 */
async function searchContracts(
	tablesDB: any,
	orgId: string,
	query: string,
	limit: number,
) {
	if (!query) return [];

	const response = await tablesDB.listRows(
		appwriteConfig.databaseId,
		appwriteConfig.contractsCollectionId,
		[
			Query.equal("orgId", orgId),
			excludeSoftDeletedQuery(),
			Query.or([
				Query.contains("title", query),
				Query.contains("description", query),
			]),
			Query.limit(limit),
		],
	);

	return response.rows.map((contract: any) => ({
		id: contract.$id,
		type: "contract",
		name: contract.title,
		description: contract.description,
	}));
}

/**
 * Search reports
 */
async function searchReports(
	tablesDB: any,
	context: Pick<PermissionContext, "userId" | "accountId">,
	query: string,
	limit: number,
) {
	if (!query) return [];
	const ownerIds = [context.userId, context.accountId].filter(
		(id): id is string => Boolean(id),
	);

	const response = await tablesDB.listRows(
		appwriteConfig.databaseId,
		appwriteConfig.reportsCollectionId,
		[
			Query.equal("userId", ownerIds),
			Query.contains("title", query),
			Query.limit(limit),
		],
	);

	return response.rows.map((report: any) => ({
		id: report.$id,
		type: "report",
		name: report.title,
	}));
}
