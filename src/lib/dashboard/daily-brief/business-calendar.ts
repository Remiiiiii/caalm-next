import { getUSHolidays, isUSHoliday } from "@/lib/utils/holidays";
import { localDateKey } from "./time";

export const US_BUSINESS_DAYS_PER_WEEK = 5;

export function parseDateKey(key: string): Date {
	const [year, month, day] = key.split("-").map(Number);
	return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
}

export function formatDateKey(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function isUSWeekend(date: Date): boolean {
	const day = date.getDay();
	return day === 0 || day === 6;
}

export function isUSFederalHoliday(date: Date): boolean {
	return isUSHoliday(date);
}

/** Weekday that is not a US federal public holiday. */
export function isUSBusinessDay(date: Date): boolean {
	return !isUSWeekend(date) && !isUSFederalHoliday(date);
}

export function usHolidayNameForDate(date: Date): string | null {
	const key = formatDateKey(date);
	const holidays = getUSHolidays(date.getFullYear());
	const hit = holidays.find((holiday) => holiday.date === key);
	return hit?.name ?? null;
}

export function addCalendarDays(date: Date, delta: number): Date {
	const next = new Date(date);
	next.setDate(next.getDate() + delta);
	return next;
}

export function previousUSBusinessDay(date: Date): Date {
	let cursor = addCalendarDays(date, -1);
	let guard = 0;
	while (!isUSBusinessDay(cursor) && guard < 366) {
		cursor = addCalendarDays(cursor, -1);
		guard += 1;
	}
	return cursor;
}

export function nextUSBusinessDay(date: Date): Date {
	let cursor = addCalendarDays(date, 1);
	let guard = 0;
	while (!isUSBusinessDay(cursor) && guard < 366) {
		cursor = addCalendarDays(cursor, 1);
		guard += 1;
	}
	return cursor;
}

/**
 * Briefing "day" for cache, rollover, and history. On weekends and US federal
 * holidays we keep the previous business day's brief active.
 */
export function briefDayKey(now: Date, timeZone: string): string {
	const calendarKey = localDateKey(now, timeZone);
	const date = parseDateKey(calendarKey);
	if (isUSBusinessDay(date)) return calendarKey;
	return formatDateKey(previousUSBusinessDay(date));
}

export function workCalendarContext(now: Date, timeZone: string) {
	const calendarDateKey = localDateKey(now, timeZone);
	const calendarDate = parseDateKey(calendarDateKey);
	const briefDateKey = briefDayKey(now, timeZone);
	const isNonWorkDay = !isUSBusinessDay(calendarDate);
	return {
		calendarDateKey,
		briefDateKey,
		isNonWorkDay,
		holidayName: isNonWorkDay ? usHolidayNameForDate(calendarDate) : null,
	};
}

/** Most recent N US business days on or before `anchorKey` (inclusive). */
export function listRecentBusinessDayKeys(
	anchorKey: string,
	count: number,
): string[] {
	let cursor = parseDateKey(anchorKey);
	if (!isUSBusinessDay(cursor)) {
		cursor = previousUSBusinessDay(cursor);
	}
	const keys: string[] = [];
	let guard = 0;
	while (keys.length < count && guard < 400) {
		if (isUSBusinessDay(cursor)) {
			keys.push(formatDateKey(cursor));
		}
		cursor = previousUSBusinessDay(cursor);
		guard += 1;
	}
	return keys;
}

export function countUSBusinessDaysInclusive(startKey: string, endKey: string): number {
	let cursor = parseDateKey(startKey);
	const end = parseDateKey(endKey);
	if (cursor.getTime() > end.getTime()) return 0;
	let count = 0;
	let guard = 0;
	while (cursor.getTime() <= end.getTime() && guard < 400) {
		if (isUSBusinessDay(cursor)) count += 1;
		cursor = addCalendarDays(cursor, 1);
		guard += 1;
	}
	return count;
}