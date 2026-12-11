/**
 * Client-safe copy for shared-file preview failures.
 * Keep Appwrite lookups in `sharedFilePreview.ts` (server only).
 */

export const SHARED_FILE_GONE_MESSAGE =
	"This shared file is no longer available. It may have been deleted.";

export const SHARED_FILE_DENIED_MESSAGE =
	"You no longer have access to this file.";

export const SHARED_FILE_AUTH_MESSAGE = "Sign in to open this shared file.";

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
