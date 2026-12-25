import { type NextRequest, NextResponse } from "next/server";
import { sendMessage } from "@/lib/gmail/client";
import { requireGmailAccess } from "@/lib/gmail/require-access";
import { assertMailAttachmentsSafe } from "@/lib/mail/attachment-security";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

export async function POST(request: NextRequest) {
	const access = await requireGmailAccess(request);
	if (!access.ok) return access.response;

	try {
		const body = await request.json();
		const to = String(body.to || "").trim();
		const cc = String(body.cc || "").trim() || undefined;
		const subject = String(body.subject || "").trim();
		const text = String(body.body || body.text || "").trim();
		const contentType =
			body.contentType === "html" || body.isHtml === true ? "html" : "text";
		const threadId = body.threadId ? String(body.threadId) : undefined;
		const inReplyTo = body.inReplyTo ? String(body.inReplyTo) : undefined;
		const references = body.references ? String(body.references) : undefined;
		const rawAttachments = Array.isArray(body.attachments)
			? (
					body.attachments as {
						filename?: unknown;
						mimeType?: unknown;
						contentBase64?: unknown;
					}[]
				)
					.map((item) => {
						const filename = String(item?.filename || "").trim();
						const contentBase64 = String(item?.contentBase64 || "").trim();
						if (!filename || !contentBase64) return null;
						return {
							filename,
							mimeType:
								String(item?.mimeType || "").trim() ||
								"application/octet-stream",
							contentBase64,
						};
					})
					.filter(
						(
							item,
						): item is {
							filename: string;
							mimeType: string;
							contentBase64: string;
						} => item !== null,
					)
			: [];

		if (!to || !subject) {
			return NextResponse.json(
				{ error: "To and subject are required" },
				{ status: 400 },
			);
		}

		let attachments:
			| {
					filename: string;
					mimeType: string;
					contentBase64: string;
			  }[]
			| undefined;
		if (rawAttachments.length > 0) {
			const checked = await assertMailAttachmentsSafe(rawAttachments);
			if (!checked.ok) {
				return NextResponse.json({ error: checked.reason }, { status: 400 });
			}
			attachments = checked.attachments;
		}

		const result = await sendMessage(access.accessToken, {
			to,
			cc,
			subject,
			body: text,
			fromEmail: access.email,
			threadId,
			inReplyTo,
			references,
			contentType,
			attachments,
		});

		return NextResponse.json({ success: true, messageId: result.id });
	} catch (error) {
		console.error("[SERVER] Gmail send:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Failed to send message. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}
