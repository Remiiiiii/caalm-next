import { getCurrentUser } from "@/lib/actions/user.actions";

/**
 * Get current user ID (accountId) from either Appwrite session or 2FA
 * authentication. Delegates to the already 15s-cached getCurrentUser()
 * instead of re-validating the session on every call.
 */
export async function getCurrentUserId(): Promise<string> {
	const user = await getCurrentUser();
	if (!user) {
		throw new Error("No valid authentication found");
	}
	// Return accountId as that's what getUserByAccountId expects.
	// If accountId is not set, fall back to $id.
	return user.accountId || user.$id;
}
