import {
	type CalendarEvent,
	getCalendarEventsByDate,
} from "@/lib/actions/calendar.actions";
import type { DailyBriefScheduleItem } from "./types";

const MAX_SCHEDULE_ITEMS = 6;

function formatTime(startTime?: string): string {
	if (!startTime) return "All day";
	const [hourStr, minuteStr] = startTime.split(":");
	const hour = Number(hourStr);
	const minute = Number(minuteStr ?? "0");
	if (Number.isNaN(hour)) return startTime;
	const period = hour >= 12 ? "PM" : "AM";
	const hour12 = hour % 12 === 0 ? 12 : hour % 12;
	return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

function toScheduleItem(
	event: CalendarEvent,
	index: number,
): DailyBriefScheduleItem {
	const allDay = !event.startTime;
	const metaParts = [event.type, event.location].filter(Boolean);
	return {
		id: event.$id || `event-${index}`,
		time: formatTime(event.startTime),
		title: event.title,
		meta: metaParts.length > 0 ? metaParts.join(" · ") : undefined,
		allDay,
	};
}

/**
 * Today's calendar events for the brief's "Today's schedule" panel. Events
 * aren't tagged by division, so this is the same list regardless of the
 * brief's own scope — same as Calendar elsewhere in the app.
 */
export async function getTodaySchedule(
	now: Date,
): Promise<DailyBriefScheduleItem[]> {
	try {
		const events = await getCalendarEventsByDate(now.toISOString());
		return events.slice(0, MAX_SCHEDULE_ITEMS).map(toScheduleItem);
	} catch {
		return [];
	}
}
