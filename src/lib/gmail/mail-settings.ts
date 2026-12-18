import type { AutomaticRepliesState } from "@/lib/mail/automatic-replies";

const GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

async function gmailSettingsFetch<T>(
	accessToken: string,
	path: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(`${GMAIL_BASE}${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
			...(init?.headers || {}),
		},
	});
	if (!response.ok) {
		const text = await response.text();
		const err = new Error(text || "Gmail settings request failed");
		(err as Error & { status?: number }).status = response.status;
		throw err;
	}
	if (response.status === 204) return {} as T;
	const body = await response.text();
	return body ? (JSON.parse(body) as T) : ({} as T);
}

type GmailVacation = {
	enableAutoReply?: boolean;
	responseSubject?: string;
	responseBodyHtml?: string;
	restrictToContacts?: boolean;
	startTime?: string;
	endTime?: string;
};

export async function getGmailAutomaticReplies(
	accessToken: string,
): Promise<AutomaticRepliesState> {
	const data = await gmailSettingsFetch<GmailVacation>(
		accessToken,
		"/settings/vacation",
	);
	const startMs = data.startTime ? Number(data.startTime) : 0;
	const endMs = data.endTime ? Number(data.endTime) : 0;
	const scheduled =
		Boolean(startMs && endMs) && startMs > 0 && endMs > startMs;
	return {
		enabled: Boolean(data.enableAutoReply),
		scheduledOnly: scheduled,
		startAt: startMs ? new Date(startMs).toISOString() : null,
		endAt: endMs ? new Date(endMs).toISOString() : null,
		restrictToContacts: Boolean(data.restrictToContacts),
		message: data.responseBodyHtml || "",
		subject: data.responseSubject || "",
		providerAvailable: true,
	};
}

export async function patchGmailAutomaticReplies(
	accessToken: string,
	input: Pick<
		AutomaticRepliesState,
		"enabled" | "scheduledOnly" | "startAt" | "endAt" | "restrictToContacts" | "message" | "subject"
	>,
): Promise<AutomaticRepliesState> {
	const body: GmailVacation = {
		enableAutoReply: input.enabled,
		responseSubject: input.subject || "Out of office",
		responseBodyHtml: input.message || "",
		restrictToContacts: input.restrictToContacts,
	};
	if (input.enabled && input.scheduledOnly && input.startAt && input.endAt) {
		body.startTime = String(new Date(input.startAt).getTime());
		body.endTime = String(new Date(input.endAt).getTime());
	} else {
		body.startTime = "0";
		body.endTime = "0";
	}
	await gmailSettingsFetch(accessToken, "/settings/vacation", {
		method: "PUT",
		body: JSON.stringify(body),
	});
	return getGmailAutomaticReplies(accessToken);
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

export async function getGmailStorageSummary(
	accessToken: string,
): Promise<MailStorageSummary> {
	const [profile, labels] = await Promise.all([
		gmailSettingsFetch<{ messagesTotal?: number; threadsTotal?: number }>(
			accessToken,
			"/profile",
		),
		gmailSettingsFetch<{ labels?: { id: string; name: string; messagesTotal?: number; threadsTotal?: number }[] }>(
			accessToken,
			"/labels",
		),
	]);
	const folders: MailStorageFolderRow[] = (labels.labels || []).map((l) => ({
			id: l.id,
			name: l.name,
			messageCount: l.messagesTotal ?? l.threadsTotal ?? 0,
			sizeBytes: null,
		}));
	return {
		usedBytes: null,
		quotaBytes: null,
		folders,
	};
}

export async function createGmailLabel(
	accessToken: string,
	name: string,
	parentLabelId?: string,
): Promise<{ id: string; name: string }> {
	let labelName = name.trim();
	if (parentLabelId) {
		const labels = await gmailSettingsFetch<{ labels?: { id: string; name: string }[] }>(
			accessToken,
			"/labels",
		);
		const parent = (labels.labels || []).find((l) => l.id === parentLabelId);
		if (parent?.name) {
			labelName = `${parent.name}/${labelName}`;
		}
	}
	const created = await gmailSettingsFetch<{ id: string; name: string }>(
		accessToken,
		"/labels",
		{
			method: "POST",
			body: JSON.stringify({
				name: labelName,
				labelListVisibility: "labelShow",
				messageListVisibility: "show",
			}),
		},
	);
	return { id: created.id, name: created.name };
}

export async function emptyGmailLabel(
	accessToken: string,
	labelId: string,
): Promise<{ deleted: number }> {
	let pageToken: string | undefined;
	let deleted = 0;
	do {
		const q = new URLSearchParams({
			labelIds: labelId,
			maxResults: "500",
		});
		if (pageToken) q.set("pageToken", pageToken);
		const list = await gmailSettingsFetch<{
			messages?: { id: string }[];
			nextPageToken?: string;
		}>(accessToken, `/messages?${q.toString()}`);
		const ids = (list.messages || []).map((m) => m.id);
		if (ids.length > 0) {
			await gmailSettingsFetch(accessToken, "/messages/batchDelete", {
				method: "POST",
				body: JSON.stringify({ ids }),
			});
			deleted += ids.length;
		}
		pageToken = list.nextPageToken;
	} while (pageToken);
	return { deleted };
}