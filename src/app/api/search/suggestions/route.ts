import { type NextRequest, NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { PERMISSIONS } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite/admin";
import { appwriteConfig } from "@/lib/appwrite/config";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

export async function GET(request: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(request, {
		permission: PERMISSIONS.CONTRACTS.VIEW,
	});
	if (denied) return denied;
	if (!context.orgId) {
		return NextResponse.json({ suggestions: [] });
	}

	try {
		const { searchParams } = new URL(request.url);
		const query = searchParams.get("q");
		const limit = parseInt(searchParams.get("limit") || "10", 10);

		if (!query || query.length < 2) {
			return NextResponse.json({ suggestions: [] });
		}

		const { tablesDB } = await createAdminClient();

		// Get all contracts and filter client-side to avoid fulltext index requirement
		const allContracts = await tablesDB.listRows(
			appwriteConfig.databaseId,
			appwriteConfig.contractsCollectionId,
			[
				// Only suggest from the caller's own org
				Query.equal("orgId", context.orgId),
				Query.limit(100), // Get more documents to filter client-side
				Query.select(["contractName", "vendor", "contractType", "department"]),
			],
		);

		// Combine and deduplicate suggestions
		const suggestions = new Set<string>();

		allContracts.rows.forEach((doc) => {
			if (doc.contractName?.toLowerCase().includes(query.toLowerCase())) {
				suggestions.add(doc.contractName);
			}
			if (doc.vendor?.toLowerCase().includes(query.toLowerCase())) {
				suggestions.add(doc.vendor);
			}
			if (doc.contractType?.toLowerCase().includes(query.toLowerCase())) {
				suggestions.add(doc.contractType);
			}
			if (doc.department?.toLowerCase().includes(query.toLowerCase())) {
				suggestions.add(doc.department);
			}
		});

		// Convert to array and sort by relevance
		const suggestionArray = Array.from(suggestions)
			.filter((suggestion) =>
				suggestion.toLowerCase().includes(query.toLowerCase()),
			)
			.sort((a, b) => {
				const aLower = a.toLowerCase();
				const bLower = b.toLowerCase();
				const queryLower = query.toLowerCase();

				// Prioritize exact matches and starts-with matches
				if (aLower.startsWith(queryLower) && !bLower.startsWith(queryLower))
					return -1;
				if (!aLower.startsWith(queryLower) && bLower.startsWith(queryLower))
					return 1;

				return a.length - b.length; // Shorter matches first
			})
			.slice(0, limit);

		return NextResponse.json({
			suggestions: suggestionArray,
			query,
			count: suggestionArray.length,
		});
	} catch (error) {
		console.error("Search suggestions error:", error);
		return NextResponse.json(
			{ error: "Failed to get suggestions" },
			{ status: 500 },
		);
	}
}
