import { Loader2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Shows `icon`, or a spinner of the same size while `busy`. */
export function BusyIcon({
	busy,
	icon: Icon,
	className = "h-4 w-4",
}: {
	busy: boolean;
	icon: LucideIcon;
	className?: string;
}) {
	return busy ? (
		<Loader2 className={cn(className, "animate-spin")} aria-hidden />
	) : (
		<Icon className={className} aria-hidden />
	);
}

/** Icon + label, or spinner + gerund while a create/update/delete is in flight. */
export function PendingActionLabel({
	pending,
	idleLabel,
	pendingLabel,
	idleIcon: IdleIcon,
	iconClassName = "h-4 w-4",
}: {
	pending: boolean;
	idleLabel: ReactNode;
	pendingLabel: string;
	idleIcon?: LucideIcon;
	iconClassName?: string;
}) {
	return (
		<>
			{pending ? (
				<Loader2 className={cn(iconClassName, "animate-spin")} aria-hidden />
			) : IdleIcon ? (
				<IdleIcon className={iconClassName} aria-hidden />
			) : null}
			{pending ? pendingLabel : idleLabel}
		</>
	);
}
