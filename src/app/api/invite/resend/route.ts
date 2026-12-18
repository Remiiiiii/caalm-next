import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { createInvitation } from "@/lib/actions/user.actions";
import {
	isCallerUserId,
	requirePermissionWithContext,
} from "@/lib/rbac/middleware";

export async function POST(req: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(req, {
		permission: PERMISSIONS.USERS.INVITE,
	});
	if (denied) return denied;

	const { name, email, role, orgId, invitedBy, department, division } =
		await req.json();
	if (!name || !email || !role || !orgId || !invitedBy) {
		return NextResponse.json(
			{ error: "Missing required fields" },
			{ status: 400 },
		);
	}
	// Invites go out from the caller, in the caller's verified org only
	if (orgId !== context.orgId || !isCallerUserId(context, invitedBy)) {
		return NextResponse.json(
			{ error: "You can only resend invitations for your organization" },
			{ status: 403 },
		);
	}
	try {
		const result = await createInvitation({
			name,
			email,
			role,
			orgId,
			invitedBy,
			department: department ?? "",
			division,
		});
		return NextResponse.json(result, { status: 200 });
	} catch (err) {
		let message = "Internal Server Error";
		if (err instanceof Error) message = err.message;
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
