import { type NextRequest, NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite/admin";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	isCallerUserId,
	requirePermissionWithContext,
} from "@/lib/rbac/middleware";

export async function GET(request: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(request, {});
	if (denied) return denied;

	try {
		const { searchParams } = new URL(request.url);
		const userId = searchParams.get("userId");
		const limit = parseInt(searchParams.get("limit") || "10", 10);

		if (!userId) {
			return NextResponse.json(
				{ error: "User ID is required" },
				{ status: 400 },
			);
		}
		if (!isCallerUserId(context, userId)) {
			return NextResponse.json(
				{ error: "You can only access your own searches" },
				{ status: 403 },
			);
		}

		const { tablesDB } = await createAdminClient();

		// Get recent searches for the user
		const recentSearches = await tablesDB.listRows({
			databaseId: appwriteConfig.databaseId,
			tableId: "search_history",
			queries: [
				Query.equal("userId", userId),
				Query.orderDesc("timestamp"),
				Query.limit(limit),
			],
		});

		// Extract unique queries from recent searches
		const uniqueQueries = new Map();
		recentSearches.rows.forEach((search) => {
			if (!uniqueQueries.has(search.query)) {
				uniqueQueries.set(search.query, {
					query: search.query,
					timestamp: search.timestamp,
					resultCount: search.resultCount,
				});
			}
		});

		return NextResponse.json({
			recentSearches: Array.from(uniqueQueries.values()),
		});
	} catch (error) {
		console.error("Recent searches error:", error);
		return NextResponse.json(
			{ error: "Failed to fetch recent searches" },
			{ status: 500 },
		);
	}
}
