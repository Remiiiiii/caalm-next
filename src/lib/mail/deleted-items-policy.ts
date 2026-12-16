/** Days CAALM keeps a deleted-mail row before hard-deleting it from Appwrite. */
export const MAIL_DELETED_RETENTION_DAYS = 30;

export function mailDeletedCutoffIso(now: Date = new Date()): string {
	const cutoff = new Date(now.getTime());
	cutoff.setUTCDate(cutoff.getUTCDate() - MAIL_DELETED_RETENTION_DAYS);
	return cutoff.toISOString();
}
