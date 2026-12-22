import { type NextRequest, NextResponse } from "next/server";
import { listLabels } from "@/lib/gmail/client";
import { createGmailLabel } from "@/lib/gmail/mail-settings";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { buildGmailFolderTree } from "@/lib/mail/build-folder-tree";
import { requireGmailAccess } from "@/lib/gmail/require-access";

export async function GET(request: NextRequest) {
	const access = await requireGmailAccess(request);
	if (!access.ok) return access.response;

	try {
		const labels = await listLabels(access.accessToken);
		const tree = buildGmailFolderTree(access.email, labels);
		return NextResponse.json({ ...tree, email: access.email });
	} catch (error) {
		console.error("[SERVER] Gmail list folders:", error);
		return NextResponse.json(
			{
				error: toUserFacingErrorMessage(
					error,
					"Could not load Gmail folders. Please try again.",
				),
			},
			{ status: 502 },
		);
	}
}

export async function POST(request: NextRequest) {
	const access = await requireGmailAccess(request);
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
		const label = await createGmailLabel(
			access.accessToken,
			name,
			parentFolderId,
		);
		return NextResponse.json({
			folder: {
				id: label.id,
				kind: "custom" as const,
				name: label.name,
			},
		});
	} catch (error) {
		console.error("[SERVER] Gmail create folder:", error);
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