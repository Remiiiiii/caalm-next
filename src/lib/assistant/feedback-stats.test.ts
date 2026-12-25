import { describe, expect, it } from "vitest";
import {
	computeFeedbackSummary,
	computeReasonShares,
	computeWeeklyHelpfulRate,
	dedupeLatestPerAnswer,
	type FeedbackRating,
	keepReadableRows,
	type RawFeedbackRow,
	sanitizeCsvCell,
} from "./feedback-stats";

function rating(overrides: Partial<FeedbackRating> = {}): FeedbackRating {
	return {
		userId: "u1",
		userName: "Dana",
		userEmail: "dana@example.com",
		createdAt: "2026-11-01T00:00:00.000Z",
		rating: "up",
		reasons: [],
		comment: "",
		conversationId: "c1",
		messageId: "m1",
		...overrides,
	};
}

describe("keepReadableRows", () => {
	it("drops rows with no parsed rating (P4)", () => {
		const rows: RawFeedbackRow[] = [
			{ ...rating(), rating: "up" },
			{ ...rating(), rating: null },
		];
		expect(keepReadableRows(rows)).toHaveLength(1);
	});
});

describe("dedupeLatestPerAnswer", () => {
	it("keeps only the newest rating per (userId, messageId) (P2)", () => {
		const rows = [
			rating({ rating: "up", createdAt: "2026-11-01T00:00:00.000Z" }),
			rating({ rating: "down", createdAt: "2026-11-02T00:00:00.000Z" }),
		];
		const result = dedupeLatestPerAnswer(rows);
		expect(result).toHaveLength(1);
		expect(result[0].rating).toBe("down");
	});

	it("counts rows with no messageId individually", () => {
		const rows = [
			rating({ messageId: undefined }),
			rating({ messageId: undefined }),
		];
		expect(dedupeLatestPerAnswer(rows)).toHaveLength(2);
	});
});

describe("computeFeedbackSummary", () => {
	it("returns helpful rate as null for zero ratings, not divide-by-zero", () => {
		const s = computeFeedbackSummary([], []);
		expect(s.helpfulRate).toBeNull();
		expect(s.answersRated).toBe(0);
	});

	it("marks the previous-period change as new when there were 0 before", () => {
		const s = computeFeedbackSummary([rating()], []);
		expect(s.answersRatedChange.kind).toBe("new");
		expect(s.helpfulRateChange.kind).toBe("new");
	});

	it("computes helpful rate and point change against the previous period", () => {
		const current = [
			rating({ rating: "up" }),
			rating({ rating: "down", messageId: "m2" }),
		];
		const previous = [rating({ rating: "down", messageId: "m3" })];
		const s = computeFeedbackSummary(current, previous);
		expect(s.helpfulRate).toBe(50);
		expect(s.helpfulRateChange.kind).toBe("points");
		expect(s.helpfulRateChange.value).toBe(50);
	});
});

describe("computeReasonShares", () => {
	it("can add up to more than 100% since a rating can have several reasons", () => {
		const down = [
			rating({ rating: "down", reasons: ["wrong_info", "confusing"] }),
			rating({ rating: "down", reasons: ["wrong_info"], messageId: "m2" }),
		];
		const shares = computeReasonShares(down);
		const total = shares.reduce((sum, r) => sum + r.share, 0);
		expect(total).toBeGreaterThan(1);
		expect(shares[0].value).toBe("wrong_info");
		expect(shares[0].count).toBe(2);
	});

	it("returns an empty list when there are no thumbs-down ratings", () => {
		expect(computeReasonShares([rating({ rating: "up" })])).toEqual([]);
	});
});

describe("computeWeeklyHelpfulRate", () => {
	it("shows a gap (null), not 0%, for a week with no ratings", () => {
		const points = computeWeeklyHelpfulRate([], 3, "UTC");
		expect(points).toHaveLength(3);
		expect(points.every((p) => p.helpfulRate === null)).toBe(true);
	});

	it("computes a week's helpful rate from its ratings", () => {
		const now = new Date().toISOString();
		const points = computeWeeklyHelpfulRate(
			[rating({ createdAt: now, rating: "up" })],
			1,
			"UTC",
		);
		expect(points[0].helpfulRate).toBe(100);
	});
});

describe("sanitizeCsvCell", () => {
	it("prefixes a formula-looking cell with a quote to block CSV injection", () => {
		expect(sanitizeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
		expect(sanitizeCsvCell("+1")).toBe("'+1");
		expect(sanitizeCsvCell("-1")).toBe("'-1");
		expect(sanitizeCsvCell("@mention")).toBe("'@mention");
	});

	it("leaves an ordinary cell untouched", () => {
		expect(sanitizeCsvCell("Wrong info")).toBe("Wrong info");
	});
});
