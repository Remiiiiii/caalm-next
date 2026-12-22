/** Appwrite calendar `description` max length. */
export const CALENDAR_DESCRIPTION_MAX = 1000;

/** Trim description so Appwrite accepts it. */
export function clampCalendarDescription(
	text: string,
	max = CALENDAR_DESCRIPTION_MAX,
): string {
	const trimmed = text.trim();
	if (trimmed.length <= max) return trimmed;
	const ellipsis = "…";
	return `${trimmed.slice(0, Math.max(0, max - ellipsis.length))}${ellipsis}`;
}

/** Build a short meeting note from an email, within the DB limit. */
export function meetingDescriptionFromMail(detail: {
	from?: string;
	to?: string;
	bodyText?: string;
}): string {
	const header = [
		`Regarding email from ${detail.from || "unknown"}`,
		detail.to ? `To: ${detail.to}` : null,
		"",
	]
		.filter((line) => line !== null)
		.join("\n");
	const budget = Math.max(0, CALENDAR_DESCRIPTION_MAX - header.length);
	const bodyPreview =
		(detail.bodyText || "").trim().slice(0, budget) || "(No message body)";
	return clampCalendarDescription(`${header}${bodyPreview}`);
}

/** Pick a calendar slot that is never in the past (API rejects past times). */
export function nextMeetingSlot(now = new Date()): {
	startDate: string;
	startTime: string;
	endTime: string;
} {
	const start = new Date(now.getTime());
	// Round up to the next half hour, at least 30 minutes from now.
	start.setSeconds(0, 0);
	start.setMinutes(start.getMinutes() + 30);
	const minutes = start.getMinutes();
	if (minutes === 0) {
		// already on the hour
	} else if (minutes <= 30) {
		start.setMinutes(30);
	} else {
		start.setHours(start.getHours() + 1);
		start.setMinutes(0);
	}

	const end = new Date(start.getTime() + 30 * 60 * 1000);
	const pad = (n: number) => String(n).padStart(2, "0");
	const startDate = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
	const startTime = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
	const endTime = `${pad(end.getHours())}:${pad(end.getMinutes())}`;
	return { startDate, startTime, endTime };
}

export function formatMeetingSlotLabel(slot: {
	startDate: string;
	startTime: string;
}): string {
	const [y, m, d] = slot.startDate.split("-").map(Number);
	const [hh, mm] = slot.startTime.split(":").map(Number);
	const date = new Date(y, m - 1, d, hh, mm);
	return date.toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

/** 24h "HH:mm" → "h:mm AM/PM" for the meeting compose row. */
export function formatMeetingClock(hhmm: string): string {
	const [hRaw, mRaw] = hhmm.split(":").map(Number);
	const h = Number.isFinite(hRaw) ? hRaw : 0;
	const m = Number.isFinite(mRaw) ? mRaw : 0;
	const ampm = h >= 12 ? "PM" : "AM";
	const hour12 = h % 12 === 0 ? 12 : h % 12;
	return `${hour12}:${String(m).padStart(2, "0")} ${ampm}`;
}

/**
 * Meeting compose label: "Tue 03/15/2026 2:00 PM - 2:30 PM"
 */
export function formatMeetingComposeRange(slot: {
	startDate: string;
	startTime: string;
	endTime: string;
}): string {
	const [y, m, d] = slot.startDate.split("-").map(Number);
	const date = new Date(y, (m || 1) - 1, d || 1);
	const weekday = date.toLocaleDateString("en-US", { weekday: "short" });
	const mm = String(date.getMonth() + 1).padStart(2, "0");
	const dd = String(date.getDate()).padStart(2, "0");
	const yyyy = String(date.getFullYear());
	return `${weekday} ${mm}/${dd}/${yyyy} ${formatMeetingClock(slot.startTime)} - ${formatMeetingClock(slot.endTime)}`;
}
