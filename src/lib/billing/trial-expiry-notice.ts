export type TrialExpiryWarningMetadata = {
	organizationId: string;
	thresholdDays: number;
	/** ISO trial end (drives the detail calendar when dueAt was not stored). */
	trialEndsAt?: string;
	organizationName?: string;
	daysRemaining?: number;
};

/** One-time threshold crossing (not date-based) so the key stays stable per org per billing period. */
export function trialExpiryWarningSentKey(
	meta: Pick<TrialExpiryWarningMetadata, "organizationId" | "thresholdDays">,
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
	const trialEndsAt =
		typeof value.trialEndsAt === "string" && value.trialEndsAt.trim()
			? value.trialEndsAt.trim()
			: undefined;
	const organizationName =
		typeof value.organizationName === "string" && value.organizationName.trim()
			? value.organizationName.trim()
			: undefined;
	const daysRemainingRaw =
		typeof value.daysRemaining === "number"
			? value.daysRemaining
			: Number(value.daysRemaining);
	const daysRemaining = Number.isFinite(daysRemainingRaw)
		? daysRemainingRaw
		: undefined;
	return {
		organizationId,
		thresholdDays,
		...(trialEndsAt ? { trialEndsAt } : {}),
		...(organizationName ? { organizationName } : {}),
		...(daysRemaining != null ? { daysRemaining } : {}),
	};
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
