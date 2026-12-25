import { type NextRequest, NextResponse } from "next/server";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { emptyOutlookMailFolder } from "@/lib/microsoft/mail-settings";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";
import { logAuditEvent } from "@/lib/services/audit-logger";

type RouteContext = { params: Promise<{ folderId: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	const { folderId } = await context.params;
	const id = decodeURIComponent(folderId || "").trim();
	if (!id) {
		return NextResponse.json({ error: "Folder is required" }, { status: 400 });
	}

	let folderName = id;
	try {
		const body = await request.json();
		if (typeof body?.folderName === "string" && body.folderName.trim()) {
			folderName = body.folderName.trim();
		}
	} catch {
		// optional body
	}

	try {
		const result = await emptyOutlookMailFolder(access.accessToken, id);
		await logAuditEvent({
			event_id: `outlook_empty_folder_${access.userId}_${Date.now()}`,
			event_title: "Outlook folder emptied",
			action: "delete",
			source: "caalm",
			user_id: access.userId,
			user_name: "",
			user_email: access.email || "",
			status: "success",
			module: "system",
			target_type: "outlook_mail_folder",
			target_id: id,
			target_label: folderName,
			summary: `Emptied Outlook folder "${folderName}" (${result.deleted} messages)`,
		}).catch((err) => {
			console.error("[SERVER] Outlook empty folder audit:", err);
		});
		return NextResponse.json({ deleted: result.deleted });
	} catch (error) {
		console.error("[SERVER] Outlook empty folder:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not empty that folder. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}