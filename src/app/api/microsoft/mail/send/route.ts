import { type NextRequest, NextResponse } from "next/server";
import { sendMessage } from "@/lib/microsoft/mail-client";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";

export async function POST(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	try {
		const body = await request.json();
		const to = String(body.to || "").trim();
		const cc = String(body.cc || "").trim() || undefined;
		const subject = String(body.subject || "").trim();
		const text = String(body.body || body.text || "").trim();
		const contentType =
			body.contentType === "html" || body.isHtml === true ? "html" : "text";
		const replyToMessageId = body.replyToMessageId
			? String(body.replyToMessageId)
			: undefined;
		const attachments = Array.isArray(body.attachments)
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
			: undefined;

		if (!to || !subject) {
			return NextResponse.json(
				{ error: "To and subject are required" },
				{ status: 400 },
			);
		}

		const result = await sendMessage(access.accessToken, {
			to,
			cc,
			subject,
			body: text,
			contentType,
			replyToMessageId,
			attachments: attachments?.length ? attachments : undefined,
		});

		return NextResponse.json({ success: true, messageId: result.id });
	} catch (error) {
		console.error("[SERVER] Outlook mail send:", error);
		const raw = error instanceof Error ? error.message : "Unknown error";
		let details = raw;
		try {
			const start = raw.indexOf("{");
			if (start >= 0) {
				const parsed = JSON.parse(raw.slice(start)) as {
					error?: { message?: string; code?: string };
				};
				details =
					parsed.error?.message || parsed.error?.code || raw.slice(0, 300);
			}
		} catch {
			details = raw.slice(0, 300);
		}
		return NextResponse.json(
			{
				error: "Failed to send message",
				details,
			},
			{ status: 502 },
		);
	}
}
