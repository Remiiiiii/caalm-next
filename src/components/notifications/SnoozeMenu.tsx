"use client";

import { Timer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { snoozePresetOptions } from "@/lib/notifications/snoozePresets";

export function SnoozeMenu({
	timeZone,
	dueAt,
	onSnooze,
}: {
	timeZone: string;
	dueAt?: string | null;
	onSnooze: (snoozeUntil: string) => void;
}) {
	const [customOpen, setCustomOpen] = useState(false);
	const [customValue, setCustomValue] = useState("");

	const options = snoozePresetOptions(
		new Date(),
		timeZone,
		dueAt ? new Date(dueAt) : null,
	);

	return (
		<DropdownMenu
			onOpenChange={(open) => {
				if (!open) setCustomOpen(false);
			}}
		>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
				>
					<Timer className="h-3.5 w-3.5 text-amber-600" /> Snooze
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{options.map((option) => (
					<DropdownMenuItem
						key={option.key}
						onSelect={() => onSnooze(option.date.toISOString())}
					>
						{option.label}
					</DropdownMenuItem>
				))}
				<DropdownMenuSeparator />
				{customOpen ? (
					<div className="flex items-center gap-2 px-2 py-1.5">
						<input
							type="datetime-local"
							value={customValue}
							onChange={(e) => setCustomValue(e.target.value)}
							className="h-8 flex-1 rounded-md border border-slate-200 px-2 text-xs"
							onClick={(e) => e.stopPropagation()}
						/>
						<Button
							size="sm"
							className="h-8 px-2 text-xs"
							disabled={!customValue}
							onClick={(e) => {
								e.stopPropagation();
								const date = new Date(customValue);
								if (!Number.isNaN(date.getTime())) {
									onSnooze(date.toISOString());
								}
							}}
						>
							Set
						</Button>
					</div>
				) : (
					<DropdownMenuItem
						onSelect={(e) => {
							e.preventDefault();
							setCustomOpen(true);
						}}
					>
						Custom date…
					</DropdownMenuItem>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
