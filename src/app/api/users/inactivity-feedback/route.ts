import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { logAuditEvent } from "@/lib/services/audit-logger";

export async function POST(request: NextRequest) {
	const currentUser = await getCurrentUser();
	if (!currentUser) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	const body = await request.json();
	const comment =
		typeof body.comment === "string" ? body.comment.trim().slice(0, 500) : "";
	if (!comment) {
		return NextResponse.json({ error: "comment is required" }, { status: 400 });
	}
	const notificationId =
		typeof body.notificationId === "string" ? body.notificationId : undefined;

	await logAuditEvent({
		event_id: `inactivity_feedback_${Date.now()}`,
		event_title: "Inactivity nudge feedback",
		action: "create",
		source: "caalm",
		user_id: currentUser.$id,
		user_name: currentUser.fullName || currentUser.email || "User",
		user_email: currentUser.email || "",
		status: "success",
		module: "system",
		target_type: "inactivity_feedback",
		target_id: currentUser.$id,
		summary: "User left feedback on why they stepped away",
		metadata: { comment, notificationId },
	}).catch(() => undefined);

	return NextResponse.json({ success: true });
}
