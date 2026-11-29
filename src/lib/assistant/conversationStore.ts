import { ID, Query } from "node-appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { createAdminClient } from "@/lib/appwrite/index";

export type ConversationStatus = "active" | "closed";

export type AssistantConversation = {
	$id: string;
	userId: string;
	orgId: string;
	title: string;
	lastMessagePreview: string;
	status: ConversationStatus;
	lastMessageAt: string;
	remediationFindingId?: string | null;
	remediationHasPlan?: boolean;
	$createdAt: string;
	$updatedAt: string;
};

export type AssistantMessageRole = "user" | "assistant" | "system";

export type AssistantMessage = {
	$id: string;
	conversationId: string;
	userId: string;
	orgId: string;
	role: AssistantMessageRole;
	content: string;
	sourcesJson?: string;
	metadataJson?: string;
	$createdAt: string;
};

function conversationsCollection() {
	const id = appwriteConfig.assistantConversationsCollectionId;
	if (!id) throw new Error("Assistant conversations collection not configured");
	return id;
}

function messagesCollection() {
	const id = appwriteConfig.assistantMessagesCollectionId;
	if (!id) throw new Error("Assistant messages collection not configured");
	return id;
}

/** Ensures at most one active conversation per user+org. */
export async function closeOtherActiveConversations(
	userId: string,
	orgId: string,
	exceptConversationId?: string,
): Promise<void> {
	const { databases } = await createAdminClient();
	const response = await databases.listDocuments(
		appwriteConfig.databaseId!,
		conversationsCollection(),
		[
			Query.equal("userId", userId),
			Query.equal("orgId", orgId),
			Query.equal("status", "active"),
			Query.limit(100),
		],
	);

	await Promise.all(
		response.documents
			.filter((doc) => doc.$id !== exceptConversationId)
			.map((doc) =>
				databases.updateDocument(
					appwriteConfig.databaseId!,
					conversationsCollection(),
					doc.$id,
					{ status: "closed" },
				),
			),
	);
}

export async function setConversationActive(params: {
	conversationId: string;
	userId: string;
	orgId: string;
}): Promise<void> {
	await closeOtherActiveConversations(
		params.userId,
		params.orgId,
		params.conversationId,
	);
	await updateConversationMeta(params.conversationId, { status: "active" });
}

export async function createConversation(params: {
	userId: string;
	orgId: string;
	title?: string;
}): Promise<AssistantConversation> {
	const { databases } = await createAdminClient();
	await closeOtherActiveConversations(params.userId, params.orgId);
	const now = new Date().toISOString();
	const doc = await databases.createDocument(
		appwriteConfig.databaseId!,
		conversationsCollection(),
		ID.unique(),
		{
			userId: params.userId,
			orgId: params.orgId,
			title: params.title || "New conversation",
			lastMessagePreview: "",
			status: "active",
			lastMessageAt: now,
		},
	);
	return doc as unknown as AssistantConversation;
}

export async function listConversations(params: {
	userId: string;
	orgId: string;
	limit?: number;
	cursor?: string;
}): Promise<{
	conversations: AssistantConversation[];
	nextCursor: string | null;
}> {
	const { databases } = await createAdminClient();
	const limit = params.limit ?? 30;
	const queries = [
		Query.equal("userId", params.userId),
		Query.equal("orgId", params.orgId),
		Query.orderDesc("lastMessageAt"),
		Query.limit(limit),
	];
	if (params.cursor) {
		queries.push(Query.cursorAfter(params.cursor));
	}
	const response = await databases.listDocuments(
		appwriteConfig.databaseId!,
		conversationsCollection(),
		queries,
	);
	const conversations =
		response.documents as unknown as AssistantConversation[];
	const last = conversations[conversations.length - 1];
	return {
		conversations,
		nextCursor: conversations.length === limit && last ? last.$id : null,
	};
}

/** Most recently active open conversation for this user+org, if any. */
export async function getActiveConversation(
	userId: string,
	orgId: string,
): Promise<AssistantConversation | null> {
	const { databases } = await createAdminClient();
	const response = await databases.listDocuments(
		appwriteConfig.databaseId!,
		conversationsCollection(),
		[
			Query.equal("userId", userId),
			Query.equal("orgId", orgId),
			Query.equal("status", "active"),
			Query.orderDesc("lastMessageAt"),
			Query.limit(1),
		],
	);
	const doc = response.documents[0];
	return doc ? (doc as unknown as AssistantConversation) : null;
}

/** Prefer the live session, else the most recent row (caller should orderDesc lastMessageAt). */
export function pickConversationForFinding(
	rows: AssistantConversation[],
): AssistantConversation | null {
	if (!rows.length) return null;
	return rows.find((row) => row.status === "active") ?? rows[0] ?? null;
}

export async function getConversationByRemediationFinding(params: {
	userId: string;
	orgId: string;
	findingId: string;
}): Promise<AssistantConversation | null> {
	const findingId = params.findingId.trim();
	if (!findingId) return null;
	const { databases } = await createAdminClient();
	const response = await databases.listDocuments(
		appwriteConfig.databaseId!,
		conversationsCollection(),
		[
			Query.equal("userId", params.userId),
			Query.equal("orgId", params.orgId),
			Query.equal("remediationFindingId", findingId),
			Query.orderDesc("lastMessageAt"),
			Query.limit(5),
		],
	);
	return pickConversationForFinding(
		response.documents as unknown as AssistantConversation[],
	);
}

export async function setRemediationLink(params: {
	conversationId: string;
	userId: string;
	orgId: string;
	findingId: string;
	hasPlan: boolean;
}): Promise<void> {
	const findingId = params.findingId.trim();
	if (!findingId) return;
	const owned = await getConversationForUser(
		params.conversationId,
		params.userId,
		params.orgId,
	);
	if (!owned) return;

	const { databases } = await createAdminClient();
	const others = await databases.listDocuments(
		appwriteConfig.databaseId!,
		conversationsCollection(),
		[
			Query.equal("userId", params.userId),
			Query.equal("orgId", params.orgId),
			Query.equal("remediationFindingId", findingId),
			Query.limit(25),
		],
	);
	await Promise.all(
		others.documents
			.filter((doc) => doc.$id !== params.conversationId)
			.map((doc) =>
				databases.updateDocument(
					appwriteConfig.databaseId!,
					conversationsCollection(),
					doc.$id,
					// Empty string unlinks; lookup Query.equal(findingId) will not match it.
					{ remediationFindingId: "", remediationHasPlan: false },
				),
			),
	);
	await updateConversationMeta(params.conversationId, {
		remediationFindingId: findingId,
		remediationHasPlan: params.hasPlan,
	});
}

export async function getConversationForUser(
	conversationId: string,
	userId: string,
	orgId: string,
): Promise<AssistantConversation | null> {
	const { databases } = await createAdminClient();
	try {
		const doc = await databases.getDocument(
			appwriteConfig.databaseId!,
			conversationsCollection(),
			conversationId,
		);
		const c = doc as unknown as AssistantConversation;
		if (c.userId !== userId || c.orgId !== orgId) return null;
		return c;
	} catch {
		return null;
	}
}

/**
 * Org-scoped (not owner-scoped) conversation read for the feedback dashboard's
 * reviewer side sheet. See functionality-spec.md D1 option (b): a reviewer
 * may read only the rated answer plus the question right before it, never
 * the whole conversation. Every call is meant to be logged by its caller.
 */
export async function getConversationForReview(
	conversationId: string,
	orgId: string,
): Promise<AssistantConversation | null> {
	const { databases } = await createAdminClient();
	try {
		const doc = await databases.getDocument(
			appwriteConfig.databaseId!,
			conversationsCollection(),
			conversationId,
		);
		const c = doc as unknown as AssistantConversation;
		if (c.orgId !== orgId) return null;
		return c;
	} catch {
		return null;
	}
}

export interface ReviewMessagePair {
	question: AssistantMessage | null;
	answer: AssistantMessage | null;
	answerFound: boolean;
}

/** The rated message plus the single user message right before it, in order. */
export async function getMessagePairForReview(
	conversationId: string,
	messageId: string,
): Promise<ReviewMessagePair> {
	const messages = await listMessages(conversationId, 500);
	const answerIndex = messages.findIndex((m) => m.$id === messageId);
	if (answerIndex === -1) {
		return { question: null, answer: null, answerFound: false };
	}
	const answer = messages[answerIndex];
	let question: AssistantMessage | null = null;
	for (let i = answerIndex - 1; i >= 0; i--) {
		if (messages[i].role === "user") {
			question = messages[i];
			break;
		}
	}
	return { question, answer, answerFound: true };
}

export async function updateConversationMeta(
	conversationId: string,
	patch: Partial<{
		title: string;
		lastMessagePreview: string;
		status: ConversationStatus;
		lastMessageAt: string;
		remediationFindingId: string;
		remediationHasPlan: boolean;
	}>,
): Promise<void> {
	const { databases } = await createAdminClient();
	await databases.updateDocument(
		appwriteConfig.databaseId!,
		conversationsCollection(),
		conversationId,
		patch,
	);
}

export async function listMessages(
	conversationId: string,
	limit = 100,
): Promise<AssistantMessage[]> {
	const { databases } = await createAdminClient();
	const response = await databases.listDocuments(
		appwriteConfig.databaseId!,
		messagesCollection(),
		[
			Query.equal("conversationId", conversationId),
			Query.orderAsc("$createdAt"),
			Query.limit(limit),
		],
	);
	return response.documents as unknown as AssistantMessage[];
}

export async function appendMessage(params: {
	conversationId: string;
	userId: string;
	orgId: string;
	role: AssistantMessageRole;
	content: string;
	sourcesJson?: string;
	metadataJson?: string;
}): Promise<AssistantMessage> {
	const { databases } = await createAdminClient();
	const doc = await databases.createDocument(
		appwriteConfig.databaseId!,
		messagesCollection(),
		ID.unique(),
		{
			conversationId: params.conversationId,
			userId: params.userId,
			orgId: params.orgId,
			role: params.role,
			content: params.content,
			sourcesJson: params.sourcesJson ?? "",
			metadataJson: params.metadataJson ?? "",
		},
	);
	return doc as unknown as AssistantMessage;
}

export function truncatePreview(text: string, max = 120): string {
	const plain = text.replace(/\s+/g, " ").trim();
	if (plain.length <= max) return plain;
	return `${plain.slice(0, max - 1)}…`;
}
