import { type NextRequest, NextResponse } from "next/server";
import { createMailFolder, listMailFolders } from "@/lib/microsoft/mail-client";
import { createOutlookChildFolder } from "@/lib/microsoft/mail-settings";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { buildOutlookFolderTree } from "@/lib/mail/build-folder-tree";
import { requireOutlookMailAccess } from "@/lib/microsoft/require-mail-access";

export async function GET(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	try {
		const folders = await listMailFolders(access.accessToken);
		const tree = buildOutlookFolderTree(access.email, folders);
		return NextResponse.json({ ...tree, email: access.email });
	} catch (error) {
		console.error("[SERVER] Outlook mail list folders:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not load mail folders. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}

export async function POST(request: NextRequest) {
	const access = await requireOutlookMailAccess(request);
	if (!access.ok) return access.response;

	let body: { name?: string; parentFolderId?: string };
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Invalid request body" },
			{ status: 400 },
		);
	}

	const name = typeof body.name === "string" ? body.name.trim() : "";
	if (!name) {
		return NextResponse.json(
			{ error: "Enter a folder name" },
			{ status: 400 },
		);
	}

	const parentFolderId =
		typeof body.parentFolderId === "string" && body.parentFolderId.trim()
			? body.parentFolderId.trim()
			: undefined;

	try {
		if (parentFolderId) {
			const created = await createOutlookChildFolder(
				access.accessToken,
				name,
				parentFolderId,
			);
			return NextResponse.json({
				folder: {
					id: created.id,
					kind: "custom" as const,
					name: created.name,
				},
			});
		}
		const created = await createMailFolder(access.accessToken, name);
		return NextResponse.json({
			folder: {
				id: created.id,
				kind: "custom" as const,
				name: created.displayName,
			},
		});
	} catch (error) {
		console.error("[SERVER] Outlook mail create folder:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not create the folder. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}