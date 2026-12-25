import {
	nextLocalNineAm,
	resolveOrgTimezone,
	zonedParts,
	zonedWallTimeToUtc,
} from "@/lib/timezone";

export type SnoozePresetKey =
	| "later_today"
	| "tomorrow"
	| "next_week"
	| "day_before_due";

export type SnoozePresetOption = {
	key: SnoozePresetKey;
	label: string;
	date: Date;
};

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Snooze menu presets (spec §4.4): Later today (+3h), Tomorrow 9:00, Next
 * week (Mon 9:00), and the day before it's due — only offered when dueAt
 * is more than 2 days out. Past dates are never offered.
 */
export function snoozePresetOptions(
	now: Date,
	timeZone: string,
	dueAt?: Date | null,
): SnoozePresetOption[] {
	const tz = resolveOrgTimezone(timeZone);
	const options: SnoozePresetOption[] = [
		{
			key: "later_today",
			label: "Later today",
			date: new Date(now.getTime() + THREE_HOURS_MS),
		},
		{
			key: "tomorrow",
			label: "Tomorrow 9:00",
			date: nextLocalNineAm(now, tz, "daily"),
		},
		{
			key: "next_week",
			label: "Next week",
			date: nextLocalNineAm(now, tz, "weekly"),
		},
	];

	if (dueAt && dueAt.getTime() - now.getTime() > TWO_DAYS_MS) {
		const dueParts = zonedParts(dueAt, tz);
		const dayBefore = new Date(
			Date.UTC(dueParts.year, dueParts.month - 1, dueParts.day - 1),
		);
		const p = zonedParts(dayBefore, "UTC");
		options.push({
			key: "day_before_due",
			label: "The day before it's due",
			date: zonedWallTimeToUtc(
				{ year: p.year, month: p.month, day: p.day, hour: 9 },
				tz,
			),
		});
	}

	return options.filter((o) => o.date.getTime() > now.getTime());
}
