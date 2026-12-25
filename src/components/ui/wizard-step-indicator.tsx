"use client";

import { cn } from "@/lib/utils";

export type WizardStepState = "done" | "active" | "todo";

export type WizardStep = {
	id: string;
	label: string;
};

/**
 * Shared wizard progress: dots plus a connecting line.
 * Done, active, and todo each have their own look so a third wizard can reuse this.
 */
export function WizardStepIndicator({
	steps,
	currentId,
	onSelect,
}: {
	steps: readonly WizardStep[];
	currentId: string;
	onSelect?: (id: string) => void;
}) {
	const currentIndex = Math.max(
		0,
		steps.findIndex((step) => step.id === currentId),
	);

	return (
		<ol className="flex w-full items-start" aria-label="Wizard steps">
			{steps.map((step, index) => {
				const state: WizardStepState =
					index < currentIndex
						? "done"
						: index === currentIndex
							? "active"
							: "todo";
				const clickable = Boolean(onSelect) && index <= currentIndex;
				return (
					<li
						key={step.id}
						className="flex min-w-0 flex-1 flex-col items-center"
					>
						<div className="flex w-full items-center">
							<div
								className={cn(
									"h-px flex-1",
									index === 0
										? "bg-transparent"
										: index <= currentIndex
											? "bg-blue"
											: "bg-slate-200",
								)}
								aria-hidden
							/>
							<button
								type="button"
								disabled={!clickable}
								aria-current={state === "active" ? "step" : undefined}
								aria-label={`${step.label}, ${state}`}
								onClick={() => {
									if (clickable) onSelect?.(step.id);
								}}
								className={cn(
									"flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
									state === "done" &&
										"border-blue bg-blue text-white",
									state === "active" &&
										"border-blue bg-blue/10 text-navy-blue",
									state === "todo" &&
										"border-slate-300 bg-white/50 text-slate-500",
									!clickable && "cursor-default",
								)}
							>
								{index + 1}
							</button>
							<div
								className={cn(
									"h-px flex-1",
									index === steps.length - 1
										? "bg-transparent"
										: index < currentIndex
											? "bg-blue"
											: "bg-slate-200",
								)}
								aria-hidden
							/>
						</div>
						<p
							className={cn(
								"mt-1 max-w-full truncate px-1 text-center text-xs",
								state === "active"
									? "font-semibold text-slate-700"
									: "text-slate-500",
							)}
						>
							{step.label}
						</p>
					</li>
				);
			})}
		</ol>
	);
}
