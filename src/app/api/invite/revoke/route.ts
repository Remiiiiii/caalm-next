import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { revokeInvitation } from "@/lib/actions/user.actions";
import { requirePermission } from "@/lib/rbac/middleware";

export async function POST(req: NextRequest) {
	const denied = await requirePermission(req, {
		permission: PERMISSIONS.USERS.INVITE,
	});
	if (denied) return denied;

	const { token } = await req.json();
	if (!token)
		return NextResponse.json({ error: "Missing token" }, { status: 400 });
	try {
		const result = await revokeInvitation({ token });
		return NextResponse.json(result, { status: 200 });
	} catch (err) {
		let message = "Internal Server Error";
		if (err instanceof Error) message = err.message;
		return NextResponse.json({ error: message }, { status: 500 });
	}
}
