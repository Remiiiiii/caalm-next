import { NotificationService } from "@/lib/services/notificationService";

/** Distinct type keys per drip touch so dedup for one touch never blocks another. */
export const INACTIVITY_EMAIL_TYPE_KEYS = {
	1: "inactivity-email-1",
	2: "inactivity-email-2",
	3: "inactivity-email-3",
} as const;

export type InactivityEmailTouch = keyof typeof INACTIVITY_EMAIL_TYPE_KEYS;

const INACTIVITY_EMAIL_NOTIFICATION_TYPES = [
	{
		type_key: INACTIVITY_EMAIL_TYPE_KEYS[1],
		label: "Still want to stay in the loop?",
		icon: "mail",
		color_classes: "text-blue-600",
		bg_color_classes: "bg-blue-50",
		priority: "low" as const,
		enabled: true,
		description: "Touch 1 of the inactivity email drip (warm check-in)",
	},
	{
		type_key: INACTIVITY_EMAIL_TYPE_KEYS[2],
		label: "Here's what changed while you were away",
		icon: "mail",
		color_classes: "text-blue-600",
		bg_color_classes: "bg-blue-50",
		priority: "low" as const,
		enabled: true,
		description: "Touch 2 of the inactivity email drip (what's new / value nudge)",
	},
	{
		type_key: INACTIVITY_EMAIL_TYPE_KEYS[3],
		label: "Should we keep sending these?",
		icon: "mail",
		color_classes: "text-blue-600",
		bg_color_classes: "bg-blue-50",
		priority: "low" as const,
		enabled: true,
		description: "Touch 3 of the inactivity email drip (last-call / sunset)",
	},
] as const;

let emailTypesEnsured: Promise<void> | null = null;

/** Create the three inactivity-email type rows once if missing from Appwrite. */
export async function ensureInactivityEmailNotificationTypes(): Promise<void> {
	if (!emailTypesEnsured) {
		emailTypesEnsured = (async () => {
			const service = new NotificationService();
			for (const type of INACTIVITY_EMAIL_NOTIFICATION_TYPES) {
				try {
					const existing = await service.getNotificationType(type.type_key);
					if (!existing) {
						await service.createNotificationType({ ...type });
					}
				} catch (error) {
					console.warn(
						`[inactivity-email-campaign] failed to ensure type ${type.type_key}`,
						error,
					);
				}
			}
		})();
	}
	await emailTypesEnsured;
}
