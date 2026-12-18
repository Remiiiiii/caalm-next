export type MailSettingsProvider = "gmail" | "outlook";

export function mailSettingsApiBase(provider: MailSettingsProvider): string {
	return provider === "gmail" ? "/api/gmail" : "/api/microsoft/mail";
}

export function mailSettingsUrls(provider: MailSettingsProvider) {
	const base = mailSettingsApiBase(provider);
	return {
		account: `${base}/mail-settings/account`,
		automaticReplies: `${base}/mail-settings/automatic-replies`,
		storage: `${base}/mail-settings/storage`,
		preferences: `${base}/mail-settings/preferences`,
		signature: `${base}/signature`,
		folders: `${base}/folders`,
	};
}

export function emptyFolderUrl(
	provider: MailSettingsProvider,
	folderId: string,
): string {
	const base = mailSettingsApiBase(provider);
	return `${base}/folders/${encodeURIComponent(folderId)}/empty`;
}