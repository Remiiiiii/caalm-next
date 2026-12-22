import { describe, expect, it } from "vitest";
import {
	DEFAULT_MAIL_PREFS,
	parseMailPrefsJson,
	serializeMailPrefs,
} from "@/lib/mail/mail-prefs";

describe("mail-prefs", () => {
	it("returns defaults for empty json", () => {
		expect(parseMailPrefsJson(null)).toEqual(DEFAULT_MAIL_PREFS);
	});

	it("round-trips prefs", () => {
		const raw = serializeMailPrefs({
			attachmentWarnMissing: false,
			contactNameOrder: "last_first",
		});
		expect(parseMailPrefsJson(raw)).toEqual({
			attachmentWarnMissing: false,
			contactNameOrder: "last_first",
		});
	});
});