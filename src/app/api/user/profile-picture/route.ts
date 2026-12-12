import { type NextRequest, NextResponse } from "next/server";
import { Client, ID, Storage, TablesDB } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { appwriteConfig } from "@/lib/appwrite/config";
import CacheManager from "@/lib/services/cache-manager";
import {
	getProfilePictureUrl,
	resolveStoredAvatarFileId,
} from "@/lib/utils";

const client = new Client()
	.setEndpoint(appwriteConfig.endpointUrl!)
	.setProject(appwriteConfig.projectId!)
	.setKey(appwriteConfig.secretKey!);

const storage = new Storage(client);
const tablesDB = new TablesDB(client);

const AVATAR_FILE_ID_RE = /^[A-Za-z0-9._-]{1,36}$/;

function toBuffer(fileContent: unknown): Buffer {
	if (Buffer.isBuffer(fileContent)) return fileContent;
	if (fileContent instanceof ArrayBuffer) return Buffer.from(fileContent);
	if (fileContent instanceof Uint8Array) return Buffer.from(fileContent);
	return Buffer.from(fileContent as ArrayBuffer);
}

function dbId(): string {
	return appwriteConfig.databaseId!;
}

function usersTableId(): string {
	return appwriteConfig.usersCollectionId!;
}

export async function GET(request: NextRequest) {
	const currentUser = await getCurrentUser();
	if (!currentUser) {
		return NextResponse.json(
			{ error: "Authentication required" },
			{ status: 401 },
		);
	}

	const fileId = request.nextUrl.searchParams.get("fileId")?.trim() || "";
	if (!AVATAR_FILE_ID_RE.test(fileId)) {
		return NextResponse.json({ error: "fileId is required" }, { status: 400 });
	}

	const bucketId = appwriteConfig.profilePicturesBucketId;
	if (!bucketId) {
		return NextResponse.json(
			{ error: "Storage configuration is missing" },
			{ status: 500 },
		);
	}

	try {
		const meta = await storage.getFile(bucketId, fileId);
		const fileContent = await storage.getFileDownload(bucketId, fileId);
		const buffer = toBuffer(fileContent);
		const contentType = meta.mimeType || "image/jpeg";

		return new NextResponse(new Uint8Array(buffer), {
			status: 200,
			headers: {
				"Content-Type": contentType,
				"Content-Length": String(buffer.length),
				"Cache-Control": "private, max-age=300",
			},
		});
	} catch (error) {
		console.error("[SERVER] profile-picture GET:", error);
		return NextResponse.json(
			{ error: "Profile picture not found" },
			{ status: 404 },
		);
	}
}

export async function POST(request: NextRequest) {
	const currentUser = await getCurrentUser();
	if (!currentUser) {
		return NextResponse.json(
			{ error: "Authentication required" },
			{ status: 401 },
		);
	}

	try {
		if (
			!appwriteConfig.profilePicturesBucketId ||
			!appwriteConfig.databaseId ||
			!appwriteConfig.usersCollectionId
		) {
			return NextResponse.json(
				{
					error:
						"Storage configuration is missing. Please check environment variables.",
				},
				{ status: 500 },
			);
		}

		const formData = await request.formData();
		const file = formData.get("file") as File;
		const userId = formData.get("userId") as string;

		if (!file || !userId) {
			return NextResponse.json(
				{ error: "File and userId are required" },
				{ status: 400 },
			);
		}

		if (userId !== currentUser.$id) {
			return NextResponse.json({ error: "Forbidden" }, { status: 403 });
		}

		if (!file.type.startsWith("image/")) {
			return NextResponse.json(
				{ error: "Only image files are allowed" },
				{ status: 400 },
			);
		}

		if (file.size > 5 * 1024 * 1024) {
			return NextResponse.json(
				{ error: "File size must be less than 5MB" },
				{ status: 400 },
			);
		}

		try {
			const user = await tablesDB.getRow({
				databaseId: dbId(),
				tableId: usersTableId(),
				rowId: userId,
			});

			const existingImageId = resolveStoredAvatarFileId(
				user as unknown as {
					avatar?: string | null;
					profileImageId?: string | null;
				},
			);
			if (existingImageId) {
				await storage.deleteFile(
					appwriteConfig.profilePicturesBucketId!,
					existingImageId,
				);
			}
		} catch {
			// User might not exist or no existing profile picture - continue with upload
		}

		const arrayBuffer = await file.arrayBuffer();
		const inputFile = InputFile.fromBuffer(
			Buffer.from(arrayBuffer),
			file.name || "profile-picture",
		);
		const uploadedFile = await storage.createFile(
			appwriteConfig.profilePicturesBucketId!,
			ID.unique(),
			inputFile,
		);

		const userDoc = await tablesDB.getRow({
			databaseId: dbId(),
			tableId: usersTableId(),
			rowId: userId,
		});

		await tablesDB.updateRow({
			databaseId: dbId(),
			tableId: usersTableId(),
			rowId: userId,
			data: {
				avatar: uploadedFile.$id,
			},
		});

		await CacheManager.invalidateUsers(
			String(userDoc.email || ""),
			userId,
			String(userDoc.accountId || ""),
			String(userDoc.fullName || ""),
		);

		return NextResponse.json({
			success: true,
			imageUrl: getProfilePictureUrl(uploadedFile.$id),
			fileId: uploadedFile.$id,
		});
	} catch (error) {
		console.error("Profile picture upload error:", error);

		let errorMessage = "Failed to upload profile picture";
		if (error instanceof Error) {
			errorMessage = error.message;
		}

		return NextResponse.json({ error: errorMessage }, { status: 500 });
	}
}

export async function DELETE(request: NextRequest) {
	const currentUser = await getCurrentUser();
	if (!currentUser) {
		return NextResponse.json(
			{ error: "Authentication required" },
			{ status: 401 },
		);
	}

	try {
		const { userId } = await request.json();

		if (!userId) {
			return NextResponse.json(
				{ error: "userId is required" },
				{ status: 400 },
			);
		}

		if (userId !== currentUser.$id) {
			return NextResponse.json({ error: "Forbidden" }, { status: 403 });
		}

		const user = await tablesDB.getRow({
			databaseId: dbId(),
			tableId: usersTableId(),
			rowId: userId,
		});

		const existingImageId = resolveStoredAvatarFileId(
			user as unknown as {
				avatar?: string | null;
				profileImageId?: string | null;
			},
		);
		if (existingImageId) {
			await storage.deleteFile(
				appwriteConfig.profilePicturesBucketId!,
				existingImageId,
			);

			await tablesDB.updateRow({
				databaseId: dbId(),
				tableId: usersTableId(),
				rowId: userId,
				data: {
					avatar: null,
				},
			});

			await CacheManager.invalidateUsers(
				String(user.email || ""),
				userId,
				String(user.accountId || ""),
				String(user.fullName || ""),
			);
		}

		return NextResponse.json({
			success: true,
			message: "Profile picture deleted successfully",
		});
	} catch (error) {
		console.error("Profile picture delete error:", error);
		return NextResponse.json(
			{ error: "Failed to delete profile picture" },
			{ status: 500 },
		);
	}
}
