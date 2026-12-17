import { type NextRequest, NextResponse } from "next/server";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	getOutlookAutomaticReplies,
	patchOutlookAutomaticReplies,
} from "@/lib/microsoft/mail-settings";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";
import { logAuditEvent } from "@/lib/services/audit-logger";

export async function GET(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;
	try {
		const state = await getOutlookAutomaticReplies(access.accessToken);
		return NextResponse.json({ automaticReplies: state });
	} catch (error) {
		console.error("[SERVER] Outlook automatic replies GET:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not load automatic replies. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}

export async function PATCH(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	let body: Record<string, unknown>;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
	}

	try {
		const current = await getOutlookAutomaticReplies(access.accessToken);
		if (current.needsReconnect) {
			return NextResponse.json(
				{
					error:
						"Reconnect Outlook mail to update automatic replies. CAALM needs mailbox settings permission.",
					code: "outlook_mail_reconnect_required",
				},
				{ status: 403 },
			);
		}

		const next = await patchOutlookAutomaticReplies(access.accessToken, {
			enabled: typeof body.enabled === "boolean" ? body.enabled : current.enabled,
			scheduledOnly:
				typeof body.scheduledOnly === "boolean"
					? body.scheduledOnly
					: current.scheduledOnly,
			startAt:
				typeof body.startAt === "string" || body.startAt === null
					? (body.startAt as string | null)
					: current.startAt,
			endAt:
				typeof body.endAt === "string" || body.endAt === null
					? (body.endAt as string | null)
					: current.endAt,
			restrictToContacts:
				typeof body.restrictToContacts === "boolean"
					? body.restrictToContacts
					: current.restrictToContacts,
			message:
				typeof body.message === "string" ? body.message : current.message,
		});

		await logAuditEvent({
			event_id: `outlook_automatic_replies_${access.userId}_${Date.now()}`,
			event_title: "Outlook automatic replies updated",
			action: "update",
			source: "caalm",
			user_id: access.userId,
			user_name: "",
			user_email: access.email || "",
			status: "success",
			module: "system",
			target_type: "outlook_mailbox",
			target_id: access.userId,
			target_label: access.email || "Outlook",
			summary: next.enabled
				? "Turned on Outlook automatic replies"
				: "Turned off Outlook automatic replies",
		}).catch((err) => {
			console.error("[SERVER] Outlook automatic replies audit:", err);
		});

		return NextResponse.json({ automaticReplies: next });
	} catch (error) {
		console.error("[SERVER] Outlook automatic replies PATCH:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not update automatic replies. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}