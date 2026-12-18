import type { AutomaticRepliesState } from "@/lib/mail/automatic-replies";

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

const PR_MESSAGE_SIZE_EXTENDED_ID = "Long 0x0E08";

type GraphStorageFolder = {
	id: string;
	displayName: string;
	totalItemCount?: number;
	singleValueExtendedProperties?: { id?: string; value?: string }[];
};

function isMessageSizeExtendedProp(id: string | undefined): boolean {
	if (!id) return false;
	const normalized = id.trim().toLowerCase();
	return normalized === "long 0xe08" || normalized === "long 0x0e08";
}

async function fetchOutlookStorageFolders(
	accessToken: string,
	includeSize: boolean,
): Promise<GraphStorageFolder[]> {
	const expand = includeSize
		? `&$expand=singleValueExtendedProperties($filter=id%20eq%20'${encodeURIComponent(PR_MESSAGE_SIZE_EXTENDED_ID)}')`
		: "";
	let nextPath: string | null =
		`/me/mailFolders?$top=100&$select=id,displayName,totalItemCount${expand}`;
	const folders: GraphStorageFolder[] = [];

	while (nextPath) {
		const page = await graphFetch<{
			value?: GraphStorageFolder[];
			"@odata.nextLink"?: string;
		}>(accessToken, nextPath);
		folders.push(...(page.value || []));
		const nextLink = page["@odata.nextLink"];
		nextPath = nextLink
			? nextLink.startsWith(GRAPH_BASE)
				? nextLink.slice(GRAPH_BASE.length)
				: nextLink
			: null;
	}

	return folders;
}

export async function getOutlookStorageSummary(
	accessToken: string,
): Promise<MailStorageSummary> {
	// Graph v1.0 mailboxSettings has no storageQuota property, and total mailbox
	// quota is not exposed to delegated mail tokens without admin Reports.Read.All.
	// Read folder item counts and PR_MESSAGE_SIZE_EXTENDED (Long 0x0E08) instead.
	let rawFolders: GraphStorageFolder[];
	try {
		rawFolders = await fetchOutlookStorageFolders(accessToken, true);
	} catch (error) {
		const status = (error as { status?: number })?.status;
		if (status !== 400) throw error;
		// Some mailboxes reject the extended property expand; retry with counts only.
		rawFolders = await fetchOutlookStorageFolders(accessToken, false);
	}

	let usedTotal = 0;
	let hasAnySize = false;
	const folders: MailStorageFolderRow[] = rawFolders.map((f) => {
		const sizeProp = f.singleValueExtendedProperties?.find((p) =>
			isMessageSizeExtendedProp(p.id),
		);
		const rawValue = sizeProp?.value?.trim();
		const parsedSize = rawValue ? Number(rawValue) : Number.NaN;
		const sizeBytes =
			Number.isFinite(parsedSize) && parsedSize >= 0
				? Math.trunc(parsedSize)
				: null;
		if (sizeBytes !== null) {
			usedTotal += sizeBytes;
			hasAnySize = true;
		}
		return {
			id: f.id,
			name: f.displayName,
			messageCount:
				typeof f.totalItemCount === "number" && f.totalItemCount >= 0
					? f.totalItemCount
					: 0,
			sizeBytes,
		};
	});

	return {
		usedBytes: hasAnySize ? usedTotal : null,
		quotaBytes: null,
		folders,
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