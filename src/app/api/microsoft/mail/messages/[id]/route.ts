import { type NextRequest, NextResponse } from "next/server";
import type { MailFolderKind } from "@/lib/mail/folders";
import {
	syncRecordMailDeleted,
	syncRemoveMailDeleted,
} from "@/lib/mail/deleted-items-sync";
import { folderAcceptsMailDrop } from "@/lib/mail/move-to-folder";
import {
	applyMessageAction,
	getMessage,
	moveMessageToFolder,
	type OutlookMailAction,
} from "@/lib/microsoft/mail-client";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";

const ALLOWED_ACTIONS = new Set<OutlookMailAction | "move">([
	"archive",
	"unarchive",
	"trash",
	"untrash",
	"markRead",
	"markUnread",
	"flag",
	"unflag",
	"pin",
	"unpin",
	"move",
]);

export async function GET(
	request: NextRequest,
	context: { params: Promise<{ id: string }> },
) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	const { id } = await context.params;

	try {
		const message = await getMessage(access.accessToken, id);
		return NextResponse.json({ message });
	} catch (error) {
		console.error("[SERVER] Outlook mail get message:", error);
		return NextResponse.json(
			{
				error: "Failed to load message",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 502 },
		);
	}
}

export async function PATCH(
	request: NextRequest,
	context: { params: Promise<{ id: string }> },
) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	const { id } = await context.params;

	try {
		const body = await request.json();
		const action = String(body.action || "") as OutlookMailAction | "move";
		if (!ALLOWED_ACTIONS.has(action)) {
			return NextResponse.json(
				{ error: "Invalid action", allowed: [...ALLOWED_ACTIONS] },
				{ status: 400 },
			);
		}

		if (action === "move") {
			const folderId = String(body.folderId || "").trim();
			const folderKind = String(body.folderKind || "").trim() as MailFolderKind;
			const folderName = String(body.folderName || folderId).trim() || folderId;
			if (!folderId || !folderKind) {
				return NextResponse.json(
					{ error: "folderId and folderKind are required for move" },
					{ status: 400 },
				);
			}
			const destination = {
				id: folderId,
				kind: folderKind,
				name: folderName,
			};
			if (!folderAcceptsMailDrop(destination)) {
				return NextResponse.json(
					{ error: "Cannot move messages into this folder" },
					{ status: 400 },
				);
			}
			const sourceKind = String(
				body.sourceFolderKind || "",
			).trim() as MailFolderKind;

			let snapshot: Awaited<ReturnType<typeof getMessage>> | undefined;
			if (folderKind === "deleted" || sourceKind === "deleted") {
				try {
					snapshot = await getMessage(access.accessToken, id);
				} catch {
					snapshot = undefined;
				}
			}

			await moveMessageToFolder(access.accessToken, id, {
				id: folderId,
				kind: folderKind,
			});

			if (folderKind === "deleted") {
				await syncRecordMailDeleted({
					userId: access.userId,
					provider: "outlook",
					mailboxEmail: access.email,
					snapshot: {
						providerMessageId: id,
						threadId: snapshot?.threadId,
						subject: snapshot?.subject,
						fromAddress: snapshot?.from,
						snippet: snapshot?.snippet,
						messageDate: snapshot?.date,
						unread: snapshot?.unread,
					},
				});
			} else if (sourceKind === "deleted") {
				await syncRemoveMailDeleted({
					userId: access.userId,
					provider: "outlook",
					providerMessageId: id,
				});
			}

			return NextResponse.json({ success: true, action });
		}

		if (action === "trash") {
			let snapshot: Awaited<ReturnType<typeof getMessage>> | undefined;
			try {
				snapshot = await getMessage(access.accessToken, id);
			} catch {
				snapshot = undefined;
			}
			await applyMessageAction(access.accessToken, id, action);
			await syncRecordMailDeleted({
				userId: access.userId,
				provider: "outlook",
				mailboxEmail: access.email,
				snapshot: {
					providerMessageId: id,
					threadId: snapshot?.threadId,
					subject: snapshot?.subject,
					fromAddress: snapshot?.from,
					snippet: snapshot?.snippet,
					messageDate: snapshot?.date,
					unread: snapshot?.unread,
				},
			});
			return NextResponse.json({ success: true, action });
		}

		if (action === "untrash") {
			await applyMessageAction(access.accessToken, id, action);
			await syncRemoveMailDeleted({
				userId: access.userId,
				provider: "outlook",
				providerMessageId: id,
			});
			return NextResponse.json({ success: true, action });
		}

		await applyMessageAction(access.accessToken, id, action);
		return NextResponse.json({ success: true, action });
	} catch (error) {
		console.error("[SERVER] Outlook mail message action:", error);
		const details = error instanceof Error ? error.message : "Unknown error";
		const needsReconnect =
			/insufficient|AccessDenied|403|MailboxNotEnabledForRESTAPI/i.test(
				details,
			);
		return NextResponse.json(
			{
				error: needsReconnect
					? "Outlook Mail needs to be reconnected to allow archive and delete. Disconnect and connect again in Settings."
					: "Failed to update message",
				code: needsReconnect ? "outlook_mail_reconnect_required" : undefined,
				details,
			},
			{ status: needsReconnect ? 403 : 502 },
		);
	}
}
