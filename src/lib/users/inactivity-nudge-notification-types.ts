import { NotificationService } from "@/lib/services/notificationService";

export const INACTIVITY_NUDGE_TYPE_KEY = "inactivity-nudge";

const INACTIVITY_NUDGE_NOTIFICATION_TYPES = [
	{
		type_key: INACTIVITY_NUDGE_TYPE_KEY,
		label: "We miss you",
		icon: "heart",
		color_classes: "text-blue-600",
		bg_color_classes: "bg-blue-50",
		priority: "medium" as const,
		enabled: true,
		description: "Nudge sent when a user has been inactive past the configured threshold",
	},
] as const;

let nudgeTypesEnsured: Promise<void> | null = null;

/** Create the inactivity-nudge type row once if it is missing from Appwrite. */
export async function ensureInactivityNudgeNotificationTypes(): Promise<void> {
	if (!nudgeTypesEnsured) {
		nudgeTypesEnsured = (async () => {
			const service = new NotificationService();
			for (const type of INACTIVITY_NUDGE_NOTIFICATION_TYPES) {
				try {
					const existing = await service.getNotificationType(type.type_key);
					if (!existing) {
						await service.createNotificationType({ ...type });
					}
				} catch (error) {
					console.warn(
						`[inactivity-nudge] failed to ensure type ${type.type_key}`,
						error,
					);
				}
			}
		})();
	}
	await nudgeTypesEnsured;
}
