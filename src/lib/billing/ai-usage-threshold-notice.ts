export type AiUsageThresholdPercent = 50 | 75 | 100;

export type AiUsageThresholdMetadata = {
	organizationId: string;
	billingPeriod: string;
	thresholdPercent: AiUsageThresholdPercent;
};

/** Resets automatically each billing period since billingPeriod is part of the key. */
export function aiUsageThresholdSentKey(
	meta: AiUsageThresholdMetadata,
): string {
	return `${meta.organizationId}:${meta.billingPeriod}:${meta.thresholdPercent}`;
}

export function buildAiUsageThresholdMetadata(
	meta: AiUsageThresholdMetadata,
): string {
	return JSON.stringify(meta);
}

function asMetadataFields(
	value: Record<string, unknown>,
): AiUsageThresholdMetadata | null {
	const organizationId =
		typeof value.organizationId === "string" ? value.organizationId.trim() : "";
	const billingPeriod =
		typeof value.billingPeriod === "string" ? value.billingPeriod.trim() : "";
	const thresholdPercent =
		typeof value.thresholdPercent === "number"
			? value.thresholdPercent
			: Number(value.thresholdPercent);
	if (
		!organizationId ||
		!billingPeriod ||
		![50, 75, 100].includes(thresholdPercent)
	) {
		return null;
	}
	return {
		organizationId,
		billingPeriod,
		thresholdPercent: thresholdPercent as AiUsageThresholdPercent,
	};
}

export function parseAiUsageThresholdMetadata(
	raw?: string | Record<string, unknown> | null,
): AiUsageThresholdMetadata | null {
	if (!raw) return null;
	if (typeof raw === "object") {
		return asMetadataFields(raw);
	}
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return null;
		}
		return asMetadataFields(parsed as Record<string, unknown>);
	} catch {
		return null;
	}
}
