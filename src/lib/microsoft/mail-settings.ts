import type { AutomaticRepliesState } from "@/lib/mail/automatic-replies";
import { listMailFolders } from "@/lib/microsoft/mail-client";

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

async function graphFetch<T>(
	accessToken: string,
	path: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(`${GRAPH_BASE}${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
			...(init?.headers || {}),
		},
	});
	if (!response.ok) {
		const text = await response.text();
		const err = new Error(text || "Microsoft Graph settings error");
		(err as Error & { status?: number }).status = response.status;
		throw err;
	}
	if (response.status === 204 || response.status === 202) return {} as T;
	const raw = await response.text();
	return raw ? (JSON.parse(raw) as T) : ({} as T);
}

type GraphAutomaticReplies = {
	status?: string;
	externalAudience?: string;
	scheduledStartDateTime?: { dateTime: string; timeZone: string };
	scheduledEndDateTime?: { dateTime: string; timeZone: string };
	internalReplyMessage?: string;
	externalReplyMessage?: string;
};

function graphNeedsReconnect(error: unknown): boolean {
	const status = (error as { status?: number })?.status;
	return status === 403 || status === 401;
}

export async function getOutlookAutomaticReplies(
	accessToken: string,
): Promise<AutomaticRepliesState> {
	try {
		const data = await graphFetch<{
			automaticRepliesSetting?: GraphAutomaticReplies;
		}>(
			accessToken,
			"/me/mailboxSettings?$select=automaticRepliesSetting",
		);
		const s = data.automaticRepliesSetting;
		const enabled = s?.status === "alwaysEnabled" || s?.status === "scheduled";
		return {
			enabled,
			scheduledOnly: s?.status === "scheduled",
			startAt: s?.scheduledStartDateTime?.dateTime ?? null,
			endAt: s?.scheduledEndDateTime?.dateTime ?? null,
			restrictToContacts: s?.externalAudience === "contactsOnly",
			message: s?.externalReplyMessage || s?.internalReplyMessage || "",
			providerAvailable: true,
		};
	} catch (error) {
		if (graphNeedsReconnect(error)) {
			return {
				enabled: false,
				scheduledOnly: false,
				startAt: null,
				endAt: null,
				restrictToContacts: false,
				message: "",
				needsReconnect: true,
				providerAvailable: false,
			};
		}
		throw error;
	}
}

export async function patchOutlookAutomaticReplies(
	accessToken: string,
	input: Pick<
		AutomaticRepliesState,
		"enabled" | "scheduledOnly" | "startAt" | "endAt" | "restrictToContacts" | "message"
	>,
): Promise<AutomaticRepliesState> {
	let status: string = "disabled";
	if (input.enabled) {
		status = input.scheduledOnly && input.startAt && input.endAt ? "scheduled" : "alwaysEnabled";
	}
	const setting: GraphAutomaticReplies = {
		status,
		externalAudience: input.restrictToContacts ? "contactsOnly" : "all",
		internalReplyMessage: input.message,
		externalReplyMessage: input.message,
	};
	if (status === "scheduled" && input.startAt && input.endAt) {
		setting.scheduledStartDateTime = {
			dateTime: input.startAt,
			timeZone: "UTC",
		};
		setting.scheduledEndDateTime = {
			dateTime: input.endAt,
			timeZone: "UTC",
		};
	}
	try {
		await graphFetch(accessToken, "/me/mailboxSettings", {
			method: "PATCH",
			body: JSON.stringify({ automaticRepliesSetting: setting }),
		});
	} catch (error) {
		if (graphNeedsReconnect(error)) {
			return getOutlookAutomaticReplies(accessToken);
		}
		throw error;
	}
	return getOutlookAutomaticReplies(accessToken);
}

export type MailStorageFolderRow = {
	id: string;
	name: string;
	messageCount: number;
	sizeBytes: number | null;
};

export type MailStorageSummary = {
	usedBytes: number | null;
	quotaBytes: number | null;
	folders: MailStorageFolderRow[];
};

export async function getOutlookStorageSummary(
	accessToken: string,
): Promise<MailStorageSummary> {
	const [settings, folders] = await Promise.all([
		graphFetch<{
			storageQuota?: {
				used?: number;
				storageQuotaLimit?: number;
			};
		}>(accessToken, "/me/mailboxSettings?$select=storageQuota"),
		listMailFolders(accessToken),
	]);
	const used = settings.storageQuota?.used ?? null;
	const limit = settings.storageQuota?.storageQuotaLimit ?? null;
	return {
		usedBytes: used,
		quotaBytes: limit,
		folders: folders.map((f) => ({
			id: f.id,
			name: f.displayName,
			messageCount: 0,
			sizeBytes: null,
		})),
	};
}

export async function createOutlookChildFolder(
	accessToken: string,
	displayName: string,
	parentFolderId: string,
): Promise<{ id: string; name: string }> {
	const trimmed = displayName.trim();
	if (!trimmed) throw new Error("Folder name is required");
	const created = await graphFetch<{ id: string; displayName?: string }>(
		accessToken,
		`/me/mailFolders/${encodeURIComponent(parentFolderId)}/childFolders`,
		{
			method: "POST",
			body: JSON.stringify({ displayName: trimmed }),
		},
	);
	return { id: created.id, name: created.displayName || trimmed };
}

export async function emptyOutlookMailFolder(
	accessToken: string,
	folderId: string,
): Promise<{ deleted: number }> {
	let deleted = 0;
	let url: string | null =
		`/me/mailFolders/${encodeURIComponent(folderId)}/messages?$select=id&$top=999`;
	while (url) {
		const page = await graphFetch<{
			value?: { id: string }[];
			"@odata.nextLink"?: string;
		}>(accessToken, url.startsWith("http") ? url.replace(GRAPH_BASE, "") : url);
		for (const msg of page.value || []) {
			await graphFetch(accessToken, `/me/messages/${encodeURIComponent(msg.id)}`, {
				method: "DELETE",
			});
			deleted += 1;
		}
		const next = page["@odata.nextLink"];
		url = next ? next.replace(GRAPH_BASE, "") : null;
	}
	return { deleted };
}