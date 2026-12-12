import { NotificationService } from "@/lib/services/notificationService";

export const AI_USAGE_THRESHOLD_TYPE_KEY = "ai-usage-threshold";

const AI_USAGE_THRESHOLD_NOTIFICATION_TYPES = [
	{
		type_key: AI_USAGE_THRESHOLD_TYPE_KEY,
		label: "AI usage threshold",
		icon: "gauge",
		color_classes: "text-amber-600",
		bg_color_classes: "bg-amber-50",
		priority: "medium" as const,
		enabled: true,
		description: "Alert when an organization crosses an AI usage threshold",
	},
] as const;

let usageThresholdTypesEnsured: Promise<void> | null = null;

/** Create the ai-usage-threshold type row once if it is missing from Appwrite. */
export async function ensureAiUsageThresholdNotificationTypes(): Promise<void> {
	if (!usageThresholdTypesEnsured) {
		usageThresholdTypesEnsured = (async () => {
			const service = new NotificationService();
			for (const type of AI_USAGE_THRESHOLD_NOTIFICATION_TYPES) {
				try {
					const existing = await service.getNotificationType(type.type_key);
					if (!existing) {
						await service.createNotificationType({ ...type });
					}
				} catch (error) {
					console.warn(
						`[ai-usage-threshold] failed to ensure type ${type.type_key}`,
						error,
					);
				}
			}
		})();
	}
	await usageThresholdTypesEnsured;
}
