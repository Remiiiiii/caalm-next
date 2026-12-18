"use client";

import { Calendar } from "@/components/ui/calendar";

function startOfDay(d: Date): Date {
	const copy = new Date(d);
	copy.setHours(0, 0, 0, 0);
	return copy;
}

function isSameDay(a: Date, b: Date): boolean {
	return a.getTime() === b.getTime();
}

/**
 * Read-only, full-width month view. The due/expiry date always keeps a solid
 * blue filled box (same treatment the shared Calendar gives "today"). The
 * connecting span between today and that date is a square (no border-radius)
 * blue-bordered box while still upcoming, or a light grey one once expired;
 * days after an expired due date are grayed out. Uses `.caalm-notif-cal` (not the
 * shared `.caalm-mini-cal`/`.caalm-dashboard-cal`) — those carry a global
 * `!important` gradient for today/selected meant for the interactive
 * sidebar/dashboard calendars, not this read-only widget.
 *
 * `hideNavigation` is used (not a custom `Nav` override) because the shared
 * `Calendar` only swaps in a custom `Nav` component when `navLayout` is
 * unset — with the default `navLayout="around"`, react-day-picker renders
 * the prev/next chevrons around the caption regardless of `components.Nav`.
 * `hideNavigation` also blanks the built-in caption, so the month name is
 * rendered here instead, outside the DayPicker caption slot.
 */
export function NotificationCalendarWidget({ date }: { date: Date }) {
	const today = startOfDay(new Date());
	const due = startOfDay(date);
	const isExpired = due < today;

	return (
		<div className="pointer-events-none mt-3 w-full rounded-lg border border-slate-200 bg-white/80 px-2 py-2">
			<div className="w-full text-center text-[0.65rem] font-medium text-slate-500">
				{due.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
			</div>
			<Calendar
				mode="single"
				month={due}
				hideNavigation
				modifiers={{
					inRange: isExpired
						? (day) => startOfDay(day) <= due
						: (day) => startOfDay(day) >= today && startOfDay(day) <= due,
					expiredPast: (day) => isExpired && startOfDay(day) > due,
					isDue: (day) => isSameDay(startOfDay(day), due),
				}}
				modifiersClassNames={{
					// Only the connecting span between today and the due date changes
					// look when expired (blue -> light grey) — the due day itself (and
					// today, via the shared Calendar's own rule) always keep their blue
					// filled box, unconditionally.
					inRange: isExpired
						? "rounded-none border border-slate-300 bg-slate-100"
						: "rounded-none border border-[#0f5384]/40 bg-[#0f5384]/5",
					// modifiersClassNames land on the outer `.rdp-day` cell, not the
					// `.rdp-day_button` that actually renders the number — and that
					// button has its own explicit (non-inherited) color/font-weight,
					// so a class here can't reach it by itself. A Tailwind arbitrary
					// descendant selector doesn't work either: `_` inside `[...]`
					// means "space", so it mangles the literal underscore in
					// `rdp-day_button`. Plain CSS in globals.css reaches the button
					// instead, the same way the shared Calendar's "today" rule does.
					expiredPast: "caalm-notif-expired-past",
					isDue: "caalm-notif-due",
				}}
				className="caalm-notif-cal w-full max-w-full p-0 text-xs [&_.rdp-day]:text-xs"
			/>
		</div>
	);
}
