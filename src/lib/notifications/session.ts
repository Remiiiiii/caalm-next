export type NotificationSessionUser = {
	profileId: string;
	accountId: string;
};

/**
 * getCurrentUser() already falls back to the 2FA-cookie session when the
 * Appwrite session cookie is absent (see getCurrentUserImpl); normalize
 * whatever it returns into the two id forms notifications are stored under.
 */
export function toNotificationSessionUser(user: {
	$id: string;
	accountId?: string;
}): NotificationSessionUser {
	return {
		profileId: user.$id,
		accountId: user.accountId || user.$id,
	};
}

/**
 * A notification's `userId` column is written by producers as either the
 * users-collection doc id or the Auth account id (see
 * NotificationService.resolveUserIds) — check both forms.
 */
export function ownsNotification(
	notification: { userId?: unknown },
	session: NotificationSessionUser,
): boolean {
	const owner = String(notification.userId ?? "");
	return (
		owner !== "" &&
		(owner === session.profileId || owner === session.accountId)
	);
}

export function isAuthorizedCron(request: Request): boolean {
	const authHeader = request.headers.get("authorization");
	if (!authHeader?.startsWith("Bearer ")) return false;
	const token = authHeader.slice("Bearer ".length).trim();
	const expected =
		process.env.CRON_SECRET || process.env.CRON_SECRET_TOKEN || "";
	return Boolean(expected) && token === expected;
}
