"use client";

import type { FC } from "react";
import { NotificationsDialog } from "@/components/notifications/NotificationsDialog";

interface NotificationCenterProps {
	open: boolean;
	onClose: () => void;
	onRefresh?: () => void;
	userId?: string;
}

/**
 * Thin wrapper kept so DashboardHeader's existing props/usage keep working
 * unchanged (spec §8) while the real split-view dialog lives under
 * components/notifications/.
 */
const NotificationCenter: FC<NotificationCenterProps> = ({
	open,
	onClose,
	onRefresh,
	userId,
}) => {
	return (
		<NotificationsDialog
			open={open}
			onClose={onClose}
			onRefresh={onRefresh}
			userId={userId}
		/>
	);
};

export default NotificationCenter;
