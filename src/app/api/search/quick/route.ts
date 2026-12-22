import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { performQuickSearch } from "@/lib/actions/search.actions";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

export async function GET(request: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(request, {
		permission: PERMISSIONS.CONTRACTS.VIEW,
	});
	if (denied) return denied;
	if (!context.orgId) {
		return NextResponse.json(
			{ error: "Organization context required" },
			{ status: 400 },
		);
	}

	try {
		const { searchParams } = new URL(request.url);
		const searchType = searchParams.get("type") as
			| "all-contracts"
			| "departments"
			| "vendors"
			| "active";
		// Search as the signed-in user, not a userId from the query string
		const userId = context.userId;
		const userRole = searchParams.get("userRole") || undefined;
		const userDepartment = searchParams.get("userDepartment") || undefined;
		const limit = parseInt(searchParams.get("limit") || "25", 10);
		const offset = parseInt(searchParams.get("offset") || "0", 10);

		if (!searchType) {
			return NextResponse.json(
				{ error: "Search type is required" },
				{ status: 400 },
			);
		}

		const validSearchTypes = [
			"all-contracts",
			"departments",
			"vendors",
			"active",
		];
		if (!validSearchTypes.includes(searchType)) {
			return NextResponse.json(
				{ error: "Invalid search type" },
				{ status: 400 },
			);
		}

		const results = await performQuickSearch({
			searchType,
			userId,
			orgId: context.orgId,
			userRole,
			userDepartment,
			limit,
			offset,
		});

		return NextResponse.json(results);
	} catch (error) {
		console.error("Quick search error:", error);
		return NextResponse.json(
			{ error: "Failed to perform quick search" },
			{ status: 500 },
		);
	}
}
