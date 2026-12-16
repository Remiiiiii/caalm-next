"use client";

import type { ReactElement } from "react";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";

type GmailActionTooltipProps = {
	label: string;
	children: ReactElement;
	side?: "top" | "bottom" | "left" | "right";
	align?: "start" | "center" | "end";
};

/** Hover label for Mail action icons (archive, trash, reply, etc.). */
export function GmailActionTooltip({
	label,
	children,
	side = "bottom",
	align = "start",
}: GmailActionTooltipProps) {
	return (
		<TooltipProvider delayDuration={300}>
			<Tooltip>
				<TooltipTrigger asChild>{children}</TooltipTrigger>
				<TooltipContent side={side} align={align} className="text-xs">
					{label}
				</TooltipContent>
			</Tooltip>
		</TooltipProvider>
	);
}
