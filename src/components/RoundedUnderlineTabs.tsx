"use client";

import type { LucideIcon } from "lucide-react";
import {
	SegmentedToggle,
	type SegmentedToggleTab,
} from "@/components/ui/segmented-toggle";
import { cn } from "@/lib/utils";

export type RoundedUnderlineTab = {
	value: string;
	label: string;
	count?: number;
	icon?: LucideIcon;
};

export interface RoundedUnderlineTabsProps {
	tabs: RoundedUnderlineTab[];
	value: string;
	onValueChange: (value: string) => void;
	/** `bar` = segmented toggle. `chips` = separate rounded pills. */
	variant?: "bar" | "chips";
	"aria-label"?: string;
	className?: string;
	listClassName?: string;
}

/**
 * Tab row used on /my-contracts, /contracts, and settings tabs.
 * `bar` is a thin adapter over SegmentedToggle.
 */
export default function RoundedUnderlineTabs({
	tabs,
	value,
	onValueChange,
	variant = "bar",
	"aria-label": ariaLabel = "Filter",
	className,
	listClassName,
}: RoundedUnderlineTabsProps) {
	if (variant === "chips") {
		return (
			<nav className={cn(className)} aria-label={ariaLabel}>
				<div
					role="tablist"
					className={cn("flex flex-wrap gap-2", listClassName)}
				>
					{tabs.map((tab) => {
						const selected = value === tab.value;
						return (
							<button
								key={tab.value}
								type="button"
								role="tab"
								aria-selected={selected}
								data-state={selected ? "active" : undefined}
								tabIndex={selected ? 0 : -1}
								onClick={() => onValueChange(tab.value)}
								className={cn(
									"inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/40 bg-white/20 px-3 py-1.5 text-sm font-medium text-slate-700 shadow-none backdrop-blur transition-colors duration-200 hover:bg-white/30",
									"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-blue/40",
									"data-[state=active]:bg-white/30",
								)}
							>
								{tab.icon ? (
									<tab.icon
										className={cn(
											"h-4 w-4 shrink-0",
											selected ? "text-navy-blue" : "text-slate-500",
										)}
										aria-hidden
									/>
								) : null}
								<span
									className={cn(
										"font-medium",
										selected && "sidebar-gradient-text",
									)}
								>
									{tab.label}
								</span>
								{typeof tab.count === "number" ? (
									<span className="tabular-nums text-slate-500">
										{tab.count}
									</span>
								) : null}
							</button>
						);
					})}
				</div>
			</nav>
		);
	}

	const segmentedTabs: Array<SegmentedToggleTab<string>> = tabs.map((tab) => ({
		value: tab.value,
		label: tab.label,
		icon: tab.icon,
		count: tab.count,
	}));

	return (
		<div className={cn(className)}>
			<SegmentedToggle
				value={value}
				onChange={onValueChange}
				tabs={segmentedTabs}
				ariaLabel={ariaLabel}
				className={cn("w-full max-w-full", listClassName)}
			/>
		</div>
	);
}
