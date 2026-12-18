import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { revokeInvitation } from "@/lib/actions/user.actions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

export async function POST(req: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(req, {
		permission: PERMISSIONS.USERS.INVITE,
	});
	if (denied) return denied;

	if (!context.orgId) {
		return NextResponse.json(
			{ error: "Organization context required" },
			{ status: 400 },
		);
	}

	const { token } = await req.json();
	if (!token)
		return NextResponse.json({ error: "Missing token" }, { status: 400 });
	try {
		// Only invitations from the caller's verified org can be revoked
		const result = await revokeInvitation({ token, orgId: context.orgId });
		return NextResponse.json(result, { status: 200 });
	} catch (err) {
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(err, "Could not revoke the invitation"),
			},
			{ status: 500 },
		);
	}
}
