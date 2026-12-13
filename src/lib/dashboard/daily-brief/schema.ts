import { z } from "zod";

/**
 * The model is only ever asked for the narrative framing of ONE priority it
 * has already been handed real facts for (title, entities, owner, deadline).
 * It must not invent entities, owners or dollar figures — those come from
 * `build-priorities.ts`, not from here. This keeps the "no vague group
 * references, no unnamed roles" requirement a property of the data pipeline
 * instead of something the model has to get right on its own.
 */
const dailyBriefNarrationItemSchema = z.object({
	id: z.string().min(1),
	why: z.string().min(1).max(400),
	whatThisMeans: z.array(z.string().min(1).max(200)).min(1).max(4),
	actionLabels: z.array(z.string().min(1).max(80)).min(0).max(4),
});

export const dailyBriefNarrationSchema = z.object({
	items: z.array(dailyBriefNarrationItemSchema).min(0).max(10),
});

export type DailyBriefNarrationItem = z.infer<
	typeof dailyBriefNarrationItemSchema
>;
export type DailyBriefNarration = z.infer<typeof dailyBriefNarrationSchema>;

export const dailyBriefSummarySchema = z.object({
	summary: z.string().min(1).max(400),
});

export type DailyBriefSummaryOutput = z.infer<typeof dailyBriefSummarySchema>;
