import "server-only";

import { ID } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import {
	creditsFor,
	THIRD_PARTY_RATES,
	type ThirdPartyProvider,
} from "./third-party-usage";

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
