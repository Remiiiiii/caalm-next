import "server-only";

import type { RawFeedbackRow } from "@/lib/assistant/feedback-stats";
import { getAuditLogsPage } from "@/lib/services/audit-logger";

const FEEDBACK_TARGET_TYPE = "assistant_feedback";
const PAGE_SIZE = 500;
/** §8: past this many rows in a range, move feedback to its own table (D3). */
const MAX_ROWS = 20000;

function toRawRow(entry: {
	user_id: string;
	user_name: string;
	user_email: string;
	created_at?: string;
	metadata?: Record<string, unknown>;
}): RawFeedbackRow {
	const meta = entry.metadata || {};
	const rating =
		meta.rating === "up" || meta.rating === "down" ? meta.rating : null;
	const reasons = Array.isArray(meta.reasons)
		? meta.reasons.filter((r): r is string => typeof r === "string")
		: [];
	const comment = typeof meta.comment === "string" ? meta.comment : "";
	const conversationId =
		typeof meta.conversationId === "string" ? meta.conversationId : undefined;
	const messageId =
		typeof meta.messageId === "string" ? meta.messageId : undefined;

	return {
		userId: entry.user_id,
		userName: entry.user_name,
		userEmail: entry.user_email,
		createdAt: entry.created_at || new Date(0).toISOString(),
		rating,
		reasons,
		comment,
		conversationId,
		messageId,
	};
}

/**
 * Pages through assistant-feedback audit-log rows for one org and date range.
 * Caps at MAX_ROWS (§8) — past that, this dashboard needs its own table (D3).
 */
export async function fetchFeedbackRows(params: {
	orgId: string;
	startDate?: string;
	endDate?: string;
}): Promise<RawFeedbackRow[]> {
	const rows: RawFeedbackRow[] = [];
	let offset = 0;
	for (;;) {
		const page = await getAuditLogsPage({
			orgId: params.orgId,
			targetType: FEEDBACK_TARGET_TYPE,
			startDate: params.startDate,
			endDate: params.endDate,
			limit: PAGE_SIZE,
			offset,
		});
		for (const entry of page.logs) {
			rows.push(toRawRow(entry));
		}
		offset += PAGE_SIZE;
		if (offset >= page.total || rows.length >= MAX_ROWS) break;
	}
	return rows;
}

const VALID_RANGE_DAYS = [7, 30, 90] as const;
export type FeedbackRangeDays = (typeof VALID_RANGE_DAYS)[number];

export function parseRangeDays(raw: string | null): FeedbackRangeDays {
	const n = Number(raw);
	return (VALID_RANGE_DAYS as readonly number[]).includes(n)
		? (n as FeedbackRangeDays)
		: 30;
}

export function rangeToDates(days: FeedbackRangeDays): {
	startDate: string;
	endDate: string;
} {
	const endDate = new Date();
	const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);
	return { startDate: startDate.toISOString(), endDate: endDate.toISOString() };
}

export function previousPeriodRange(
	startDate: string,
	endDate: string,
): { startDate: string; endDate: string } {
	const start = new Date(startDate);
	const end = new Date(endDate);
	const spanMs = end.getTime() - start.getTime();
	return {
		startDate: new Date(start.getTime() - spanMs).toISOString(),
		endDate: new Date(start.getTime() - 1).toISOString(),
	};
}
