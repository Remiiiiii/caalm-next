/** Shared shape for mail settings UI (maps from Gmail vacation + Graph automaticReplies). */

export type AutomaticRepliesState = {
	enabled: boolean;
	/** When enabled, only send during start/end window. */
	scheduledOnly: boolean;
	startAt: string | null;
	endAt: string | null;
	restrictToContacts: boolean;
	message: string;
	subject?: string;
	needsReconnect?: boolean;
	providerAvailable: boolean;
};