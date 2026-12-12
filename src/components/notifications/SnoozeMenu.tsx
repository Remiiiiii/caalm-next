"use client";

import { isToday } from "date-fns";
import { Check, Timer } from "lucide-react";
import { useMemo, useState } from "react";
import {
	isNotePinDateTimeInPast,
	NoteTimePicker,
} from "@/components/notes/NoteCalendarPinFields";
import { Button } from "@/components/ui/button";
import {
	CaalmCalendarPanel,
	parseIsoDateLocal,
	toIsoDateLocal,
} from "@/components/ui/caalm-date-picker";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { snoozePresetOptions } from "@/lib/notifications/snoozePresets";

const DEFAULT_TIME = "09:00";

function combineLocalDateAndTime(dateIso: string, time: string): Date | null {
	const day = parseIsoDateLocal(dateIso);
	if (!day) return null;
	const match = /^(\d{1,2}):(\d{2})$/.exec(time);
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2]);
	if (
		!Number.isFinite(hours) ||
		!Number.isFinite(minutes) ||
		hours < 0 ||
		hours > 23 ||
		minutes < 0 ||
		minutes > 59
	) {
		return null;
	}
	return new Date(
		day.getFullYear(),
		day.getMonth(),
		day.getDate(),
		hours,
		minutes,
		0,
		0,
	);
}

export function SnoozeMenu({
	timeZone,
	dueAt,
	onSnooze,
}: {
	timeZone: string;
	dueAt?: string | null;
	onSnooze: (snoozeUntil: string) => void;
}) {
	const [menuOpen, setMenuOpen] = useState(false);
	const [customOpen, setCustomOpen] = useState(false);
	const [customDate, setCustomDate] = useState("");
	const [customTime, setCustomTime] = useState(DEFAULT_TIME);

	const options = snoozePresetOptions(
		new Date(),
		timeZone,
		dueAt ? new Date(dueAt) : null,
	);

	const maxDate = useMemo(() => {
		const d = new Date();
		d.setFullYear(d.getFullYear() + 1);
		d.setHours(0, 0, 0, 0);
		return d;
	}, []);

	const selected = parseIsoDateLocal(customDate);
	const restrictToFuture = Boolean(selected && isToday(selected));
	const hasPastError = isNotePinDateTimeInPast(customDate, customTime);
	const combined = combineLocalDateAndTime(customDate, customTime);
	const canSet = Boolean(combined && combined.getTime() > Date.now());

	const resetCustom = () => {
		setCustomOpen(false);
		setCustomDate("");
		setCustomTime(DEFAULT_TIME);
	};

	return (
		<DropdownMenu
			open={menuOpen}
			onOpenChange={(open) => {
				setMenuOpen(open);
				if (!open) resetCustom();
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
			<DropdownMenuContent
				align="end"
				className={customOpen ? "w-auto p-0" : undefined}
			>
				{customOpen ? (
					<div
						className="[zoom:0.75] p-2"
						onPointerDown={(event) => event.stopPropagation()}
					>
						<div className="rounded-md border-[0.25px] border-slate-300 bg-white">
							<CaalmCalendarPanel
								selected={selected}
								disablePast
								maxDate={maxDate}
								yearEnd={maxDate.getFullYear()}
								onSelect={(date) =>
									setCustomDate(date ? toIsoDateLocal(date) : "")
								}
							/>
						</div>
						<div className="mt-2 flex items-start gap-2">
							<div className="min-w-0 flex-1">
								<NoteTimePicker
									value={customTime}
									onChange={setCustomTime}
									restrictToFuture={restrictToFuture}
									hasPastError={hasPastError}
									size="sm"
									placeholder="Pick a time"
								/>
							</div>
							<Button
								type="button"
								size="sm"
								className="btn-primary h-8 shrink-0 px-3 text-xs"
								disabled={!canSet}
								onClick={() => {
									const date = combineLocalDateAndTime(customDate, customTime);
									if (!date || date.getTime() <= Date.now()) return;
									onSnooze(date.toISOString());
									setMenuOpen(false);
									resetCustom();
								}}
							>
								<Check className="h-3.5 w-3.5" />
								Set
							</Button>
						</div>
					</div>
				) : (
					<>
						{options.map((option) => (
							<DropdownMenuItem
								key={option.key}
								onSelect={() => onSnooze(option.date.toISOString())}
							>
								{option.label}
							</DropdownMenuItem>
						))}
						<DropdownMenuSeparator />
						<DropdownMenuItem
							onSelect={(e) => {
								e.preventDefault();
								setCustomOpen(true);
							}}
						>
							Custom date…
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
