import { describe, expect, it } from "vitest";
import {
	MAIL_DELETED_RETENTION_DAYS,
	mailDeletedCutoffIso,
} from "@/lib/mail/deleted-items-policy";

describe("mailDeletedCutoffIso", () => {
	it("is 30 UTC days before now", () => {
		const now = new Date("2026-12-16T12:00:00.000Z");
		const cutoff = mailDeletedCutoffIso(now);
		expect(MAIL_DELETED_RETENTION_DAYS).toBe(30);
		expect(cutoff).toBe("2026-11-16T12:00:00.000Z");
	});
});
