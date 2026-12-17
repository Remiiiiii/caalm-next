import { z } from "zod";

export const contactNameOrderSchema = z.enum(["first_last", "last_first"]);
export type ContactNameOrder = z.infer<typeof contactNameOrderSchema>;

export const mailPrefsSchema = z.object({
	attachmentWarnMissing: z.boolean().default(true),
	contactNameOrder: contactNameOrderSchema.default("first_last"),
});

export type MailPrefs = z.infer<typeof mailPrefsSchema>;

export const DEFAULT_MAIL_PREFS: MailPrefs = {
	attachmentWarnMissing: true,
	contactNameOrder: "first_last",
};

export function parseMailPrefsJson(raw: string | undefined | null): MailPrefs {
	if (!raw?.trim()) return { ...DEFAULT_MAIL_PREFS };
	try {
		const parsed = mailPrefsSchema.safeParse(JSON.parse(raw));
		return parsed.success ? parsed.data : { ...DEFAULT_MAIL_PREFS };
	} catch {
		return { ...DEFAULT_MAIL_PREFS };
	}
}

export function serializeMailPrefs(prefs: MailPrefs): string {
	return JSON.stringify(mailPrefsSchema.parse(prefs));
}