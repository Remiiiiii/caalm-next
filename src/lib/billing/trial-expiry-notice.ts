export type TrialExpiryWarningMetadata = {
	organizationId: string;
	thresholdDays: number;
};

/** One-time threshold crossing (not date-based) so the key stays stable per org per billing period. */
export function trialExpiryWarningSentKey(
	meta: TrialExpiryWarningMetadata,
): string {
	return `${meta.organizationId}:${meta.thresholdDays}`;
}

export function buildTrialExpiryWarningMetadata(
	meta: TrialExpiryWarningMetadata,
): string {
	return JSON.stringify(meta);
}

function asMetadataFields(
	value: Record<string, unknown>,
): TrialExpiryWarningMetadata | null {
	const organizationId =
		typeof value.organizationId === "string" ? value.organizationId.trim() : "";
	const thresholdDays =
		typeof value.thresholdDays === "number"
			? value.thresholdDays
			: Number(value.thresholdDays);
	if (!organizationId || !Number.isFinite(thresholdDays)) return null;
	return { organizationId, thresholdDays };
}

export function parseTrialExpiryWarningMetadata(
	raw?: string | Record<string, unknown> | null,
): TrialExpiryWarningMetadata | null {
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
