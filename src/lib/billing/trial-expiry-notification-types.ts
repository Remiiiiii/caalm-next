import { NotificationService } from "@/lib/services/notificationService";

export const TRIAL_EXPIRY_WARNING_TYPE_KEY = "trial-expiry-warning";

const TRIAL_EXPIRY_WARNING_NOTIFICATION_TYPES = [
	{
		type_key: TRIAL_EXPIRY_WARNING_TYPE_KEY,
		label: "Trial ending soon",
		icon: "clock",
		color_classes: "text-amber-600",
		bg_color_classes: "bg-amber-50",
		priority: "high" as const,
		enabled: true,
		description: "Alert when an organization's trial has 7 days left",
	},
] as const;

let warningTypesEnsured: Promise<void> | null = null;

/** Create the trial-expiry-warning type row once if it is missing from Appwrite. */
export async function ensureTrialExpiryWarningNotificationTypes(): Promise<void> {
	if (!warningTypesEnsured) {
		warningTypesEnsured = (async () => {
			const service = new NotificationService();
			for (const type of TRIAL_EXPIRY_WARNING_NOTIFICATION_TYPES) {
				try {
					const existing = await service.getNotificationType(type.type_key);
					if (!existing) {
						await service.createNotificationType({ ...type });
					}
				} catch (error) {
					console.warn(
						`[trial-expiry-warning] failed to ensure type ${type.type_key}`,
						error,
					);
				}
			}
		})();
	}
	await warningTypesEnsured;
}
