/**
 * Shared-file preview messages and existence checks.
 * Used when opening `/shared/files/{id}` from notifications (and elsewhere).
 */

export const SHARED_FILE_GONE_MESSAGE =
	"This shared file is no longer available. It may have been deleted.";

export const SHARED_FILE_DENIED_MESSAGE =
	"You no longer have access to this file.";

export const SHARED_FILE_AUTH_MESSAGE =
	"Sign in to open this shared file.";

/** Map HTTP status from `/api/files/shared/[fileId]` to product copy. */
export function messageForSharedFilePreviewStatus(status: number): string {
	switch (status) {
		case 401:
			return SHARED_FILE_AUTH_MESSAGE;
		case 403:
			return SHARED_FILE_DENIED_MESSAGE;
		case 404:
			return SHARED_FILE_GONE_MESSAGE;
		default:
			return "I couldn't open that file. Please try again.";
	}
}

/**
 * True when a Files row or Contracts row still exists for this id.
 * Does not check share ACL; preview API enforces that on open.
 */
export async function sharedFileTargetExists(fileId: string): Promise<boolean> {
	const id = fileId.trim();
	if (!id) return false;

	const { createAdminClient } = await import("@/lib/appwrite");
	const { appwriteConfig } = await import("@/lib/appwrite/config");
	const { tablesDB } = await createAdminClient();

	if (appwriteConfig.filesCollectionId) {
		try {
			await tablesDB.getRow({
				databaseId: appwriteConfig.databaseId!,
				tableId: appwriteConfig.filesCollectionId,
				rowId: id,
			});
			return true;
		} catch {
			// Try contract id next.
		}
	}

	if (!appwriteConfig.contractsCollectionId) return false;

	try {
		await tablesDB.getRow({
			databaseId: appwriteConfig.databaseId!,
			tableId: appwriteConfig.contractsCollectionId,
			rowId: id,
		});
		return true;
	} catch {
		return false;
	}
}
