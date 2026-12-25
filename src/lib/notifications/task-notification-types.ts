import { NotificationService } from "@/lib/services/notificationService";

const TASK_NOTIFICATION_TYPES = [
	{
		type_key: "task-assigned",
		label: "Task Assigned",
		icon: "check-square",
		color_classes: "text-teal-600",
		bg_color_classes: "bg-teal-50",
		priority: "high" as const,
		enabled: true,
		description: "Notice when a task is assigned to you",
	},
	{
		type_key: "task-completed",
		label: "Task Completed",
		icon: "check-circle",
		color_classes: "text-teal-600",
		bg_color_classes: "bg-teal-50",
		priority: "medium" as const,
		enabled: true,
		description: "Notice when a task is marked done",
	},
] as const;

let taskTypesEnsured: Promise<void> | null = null;

/** Create task notification type rows once if they are missing from Appwrite. */
export async function ensureTaskNotificationTypes(): Promise<void> {
	if (!taskTypesEnsured) {
		taskTypesEnsured = (async () => {
			const service = new NotificationService();
			for (const type of TASK_NOTIFICATION_TYPES) {
				try {
					const existing = await service.getNotificationType(type.type_key);
					if (!existing) {
						await service.createNotificationType({ ...type });
					}
				} catch (error) {
					console.warn(
						`[tasks] failed to ensure notification type ${type.type_key}`,
						error,
					);
				}
			}
		})();
	}
	await taskTypesEnsured;
}
