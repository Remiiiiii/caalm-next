import { type NextRequest, NextResponse } from "next/server";
import {
	getOutlookMailSignaturesStore,
	saveOutlookMailSignaturesStore,
} from "@/lib/actions/outlook-mail-integration.actions";
import {
	type MailboxSignatureFields,
	parseMailboxSignatureFields,
} from "@/lib/email/mailbox-signature-builder";
import {
	deleteMailboxSignature,
	EMPTY_MAILBOX_SIGNATURES,
	getActiveMailboxSignatureHtml,
	setActiveMailboxSignature,
	upsertMailboxSignature,
} from "@/lib/email/mailbox-signatures";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { fetchOutlookSignatureHtml } from "@/lib/microsoft/mail-client";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";
import { logAuditEvent } from "@/lib/services/audit-logger";

export async function GET(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	try {
		const store =
			(await getOutlookMailSignaturesStore(access.userId)) ||
			EMPTY_MAILBOX_SIGNATURES;
		const signatureHtml = getActiveMailboxSignatureHtml(store);
		return NextResponse.json({
			signatureHtml,
			email: access.email,
			source: signatureHtml ? "caalm_saved" : null,
			activeId: store.activeId,
			signatures: store.items.map((item) => ({
				id: item.id,
				name: item.name,
				html: item.html,
				updatedAt: item.updatedAt,
				fields: item.fields,
			})),
			canImport: true,
		});
	} catch (error) {
		console.error("[SERVER] Outlook mail signature GET:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Failed to load Outlook signatures",
				),
			},
			{ status: 502 },
		);
	}
}

type SignatureWriteBody = {
	action?: "upsert" | "delete" | "setActive";
	id?: string;
	name?: string;
	html?: string;
	fields?: MailboxSignatureFields;
	/** Legacy single-html save */
	signatureHtml?: string | null;
};

export async function PUT(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	try {
		const body = (await request.json().catch(() => ({}))) as SignatureWriteBody;
		const existing =
			(await getOutlookMailSignaturesStore(access.userId)) ||
			EMPTY_MAILBOX_SIGNATURES;

		let next = existing;
		let title = "Outlook mailbox signature updated";

		if (body.action === "delete" && body.id) {
			next = deleteMailboxSignature(existing, body.id);
			title = "Outlook mailbox signature deleted";
		} else if (body.action === "setActive" && body.id) {
			next = setActiveMailboxSignature(existing, body.id);
			title = "Outlook mailbox signature selected";
		} else if (body.action === "upsert" || body.name || body.html) {
			const fields = parseMailboxSignatureFields(body.fields) || undefined;
			next = upsertMailboxSignature(existing, {
				id: body.id,
				name: body.name || "Signature",
				html: body.html || "",
				fields,
			});
			title = body.id
				? "Outlook mailbox signature updated"
				: "Outlook mailbox signature created";
		} else if (body.signatureHtml !== undefined) {
			if (!body.signatureHtml?.trim()) {
				next = EMPTY_MAILBOX_SIGNATURES;
				title = "Outlook mailbox signature cleared";
			} else {
				const active = existing.items.find((i) => i.id === existing.activeId);
				next = upsertMailboxSignature(existing, {
					id: active?.id,
					name: active?.name || "Signature",
					html: body.signatureHtml,
				});
			}
		} else {
			return NextResponse.json(
				{ error: "Missing signature action." },
				{ status: 400 },
			);
		}

		await saveOutlookMailSignaturesStore(access.userId, next);
		const signatureHtml = getActiveMailboxSignatureHtml(next);

		await logAuditEvent({
			event_id: `outlook_mail_signature_${access.userId}_${Date.now()}`,
			event_title: title,
			action: body.action === "delete" ? "delete" : "update",
			source: "caalm",
			user_id: access.userId,
			user_name: "",
			user_email: access.email || "",
			status: "success",
			module: "system",
			target_type: "outlook_mail_signature",
			target_id: access.userId,
			target_label: access.email || "Outlook mailbox",
			summary: title,
		}).catch((err) => {
			console.error("[SERVER] Outlook signature audit:", err);
		});

		return NextResponse.json({
			signatureHtml,
			email: access.email,
			source: signatureHtml ? "caalm_saved" : null,
			activeId: next.activeId,
			signatures: next.items,
		});
	} catch (error) {
		console.error("[SERVER] Outlook mail signature PUT:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Failed to save Outlook signature",
				),
			},
			{ status: 400 },
		);
	}
}

/** Optional: import from Sent Items into the signature library as a new item. */
export async function POST(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	try {
		const imported = await fetchOutlookSignatureHtml(
			access.accessToken,
			access.email,
		);
		if (!imported?.trim()) {
			return NextResponse.json(
				{
					error:
						"No signature found in recent Sent mail. Create one with Add signature instead.",
					signatureHtml: null,
				},
				{ status: 404 },
			);
		}

		const existing =
			(await getOutlookMailSignaturesStore(access.userId)) ||
			EMPTY_MAILBOX_SIGNATURES;
		const next = upsertMailboxSignature(existing, {
			name: "Imported from Outlook",
			html: imported,
		});
		await saveOutlookMailSignaturesStore(access.userId, next);
		const signatureHtml = getActiveMailboxSignatureHtml(next);

		return NextResponse.json({
			signatureHtml,
			email: access.email,
			source: "caalm_saved",
			activeId: next.activeId,
			signatures: next.items,
			importedFrom: "outlook_sent_items",
		});
	} catch (error) {
		console.error("[SERVER] Outlook mail signature POST:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Failed to import Outlook signature",
				),
			},
			{ status: 502 },
		);
	}
}
