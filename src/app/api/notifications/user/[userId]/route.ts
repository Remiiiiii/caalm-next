import { NextResponse } from "next/server";
import { Query } from "node-appwrite";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { createAdminClient } from "@/lib/appwrite";
import { toNotificationSessionUser } from "@/lib/notifications/session";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ userId: string }> },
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

		const { userId } = await params;
		if (userId !== session.profileId && userId !== session.accountId) {
			return NextResponse.json({ error: "Forbidden" }, { status: 403 });
		}

		const client = await createAdminClient();

		const res = await client.tablesDB.listRows({
			databaseId: "685ed87c0009d8189fc7",
			tableId: "notifications",
			queries: [Query.equal("userId", userId)],
		});

		return NextResponse.json(res);
	} catch (error) {
		console.error("Error fetching notifications:", error);
		return NextResponse.json(
			{ error: "Failed to fetch notifications" },
			{ status: 500 },
		);
	}
}
