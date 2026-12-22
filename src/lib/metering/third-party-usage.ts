import "server-only";

import { ID } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";

/**
 * Third-party usage metering & credit abstraction (TODO 16.1).
 *
 * CAALM calls out to ~10 paid third-party APIs (LLMs, SMS, email, voice,
 * image/video generation, PDF processing...). Each bills in its own unit
 * (tokens, requests, characters, minutes). This module converts any of
 * them into one shared unit, "credits", so usage can be summed, capped,
 * and shown on one meter instead of ten.
 *
 * No formal spec document exists for this conversion (see the phase-1
 * audit at docs/internal/third-party-usage-metering-audit.md) — rates below are
 * derived from each provider's public list price, approximated to
 * thousandths of a US cent per credit. Update `THIRD_PARTY_RATES` when a
 * provider's pricing changes or a real spec supersedes this estimate.
 */

export type ThirdPartyProvider =
	| "anthropic"
	| "google_gemini"
	| "twilio"
	| "mailgun"
	| "elevenlabs"
	| "replicate"
	| "imagine_art"
	| "synthesia"
	| "adobe_pdf"
	| "context_dev"
	| "google_places"
	| "openweather";

export type ThirdPartyUnitType =
	| "tokens"
	| "requests"
	| "minutes"
	| "characters";

interface ProviderRate {
	unitType: ThirdPartyUnitType;
	/** Credits charged per 1 raw unit (1 token, 1 request, 1 minute, ...). */
	creditsPerUnit: number;
}

/** 1 credit ≈ $0.001 (one tenth of a cent) of underlying vendor cost. */
export const THIRD_PARTY_RATES: Record<ThirdPartyProvider, ProviderRate> = {
	anthropic: { unitType: "tokens", creditsPerUnit: 0.003 },
	google_gemini: { unitType: "tokens", creditsPerUnit: 0.0005 },
	twilio: { unitType: "requests", creditsPerUnit: 7.9 },
	mailgun: { unitType: "requests", creditsPerUnit: 0.8 },
	elevenlabs: { unitType: "characters", creditsPerUnit: 0.18 },
	replicate: { unitType: "requests", creditsPerUnit: 10 },
	imagine_art: { unitType: "requests", creditsPerUnit: 20 },
	synthesia: { unitType: "minutes", creditsPerUnit: 1000 },
	adobe_pdf: { unitType: "requests", creditsPerUnit: 5 },
	context_dev: { unitType: "requests", creditsPerUnit: 2 },
	google_places: { unitType: "requests", creditsPerUnit: 17 },
	openweather: { unitType: "requests", creditsPerUnit: 0 },
};

export function creditsFor(
	provider: ThirdPartyProvider,
	units: number,
): number {
	return units * THIRD_PARTY_RATES[provider].creditsPerUnit;
}

export interface ThirdPartyUsageEvent {
	orgId: string;
	provider: ThirdPartyProvider;
	units: number;
	credits: number;
	metadata?: Record<string, unknown>;
}

/**
 * Record one third-party API call as a usage event and return the credits
 * it cost. Never throws — a metering failure must not break the feature
 * that triggered it, so errors are logged and swallowed.
 */
export async function recordThirdPartyUsage(
	orgId: string,
	provider: ThirdPartyProvider,
	units: number,
	metadata?: Record<string, unknown>,
): Promise<ThirdPartyUsageEvent> {
	const credits = creditsFor(provider, units);
	const event: ThirdPartyUsageEvent = {
		orgId,
		provider,
		units,
		credits,
		metadata,
	};

	try {
		if (
			!appwriteConfig.databaseId ||
			!appwriteConfig.thirdPartyUsageEventsCollectionId
		) {
			console.error(
				"Missing required Appwrite configuration for third-party usage events",
			);
			return event;
		}

		const adminClient = await createAdminClient();
		await adminClient.tablesDB.createRow({
			databaseId: appwriteConfig.databaseId,
			tableId: appwriteConfig.thirdPartyUsageEventsCollectionId,
			rowId: ID.unique(),
			data: {
				orgId,
				provider,
				unitType: THIRD_PARTY_RATES[provider].unitType,
				units,
				credits,
				metadata: metadata ? JSON.stringify(metadata).slice(0, 2000) : null,
			},
		});
	} catch (error) {
		console.error("Error recording third-party usage event:", error);
	}

	return event;
}
