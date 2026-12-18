import { ID, Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { mailDeletedCutoffIso } from "@/lib/mail/deleted-items-policy";

export {
	MAIL_DELETED_RETENTION_DAYS,
	mailDeletedCutoffIso,
} from "@/lib/mail/deleted-items-policy";

export type MailDeletedProvider = "gmail" | "outlook";

export type MailDeletedItemInput = {
	userId: string;
	orgId: string;
	provider: MailDeletedProvider;
	providerMessageId: string;
	threadId?: string;
	subject?: string;
	fromAddress?: string;
	snippet?: string;
	messageDate?: string;
	unread?: boolean;
	mailboxEmail?: string;
};

export type MailDeletedListItem = {
	id: string;
	threadId: string;
	subject: string;
	from: string;
	snippet: string;
	date: string;
	unread: boolean;
};

function tableId(): string {
	const id = appwriteConfig.mailDeletedItemsCollectionId;
	if (!id) throw new Error("mail_deleted_items collection is not configured");
	return id;
}

function databaseId(): string {
	const id = appwriteConfig.databaseId;
	if (!id) throw new Error("Appwrite database is not configured");
	return id;
}

function rowToListItem(row: Record<string, unknown>): MailDeletedListItem {
	return {
		id: String(row.providerMessageId || row.$id || ""),
		threadId: String(row.threadId || ""),
		subject: String(row.subject || "(no subject)"),
		from: String(row.fromAddress || ""),
		snippet: String(row.snippet || ""),
		date: String(row.messageDate || row.deletedAt || ""),
		unread: Boolean(row.unread),
	};
}

/** Upsert a CAALM deleted-items row. Provider trash is separate. */
export async function recordMailDeletedItem(
	input: MailDeletedItemInput,
): Promise<void> {
	const { tablesDB } = await createAdminClient();
	const existing = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [
			Query.equal("userId", input.userId),
			Query.equal("provider", input.provider),
			Query.equal("providerMessageId", input.providerMessageId),
			Query.limit(1),
		],
	});

	const data = {
		userId: input.userId,
		orgId: input.orgId,
		provider: input.provider,
		providerMessageId: input.providerMessageId,
		threadId: (input.threadId || "").slice(0, 256),
		subject: (input.subject || "").slice(0, 998),
		fromAddress: (input.fromAddress || "").slice(0, 998),
		snippet: (input.snippet || "").slice(0, 2000),
		messageDate: (input.messageDate || "").slice(0, 64),
		unread: Boolean(input.unread),
		mailboxEmail: (input.mailboxEmail || "").slice(0, 320),
		deletedAt: new Date().toISOString(),
	};

	const prior = existing.rows[0] as { $id: string } | undefined;
	if (prior) {
		await tablesDB.updateRow({
			databaseId: databaseId(),
			tableId: tableId(),
			rowId: prior.$id,
			data,
		});
		return;
	}

	await tablesDB.createRow({
		databaseId: databaseId(),
		tableId: tableId(),
		rowId: ID.unique(),
		data,
	});
}

export async function removeMailDeletedItem(input: {
	userId: string;
	provider: MailDeletedProvider;
	providerMessageId: string;
}): Promise<void> {
	const { tablesDB } = await createAdminClient();
	const existing = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [
			Query.equal("userId", input.userId),
			Query.equal("provider", input.provider),
			Query.equal("providerMessageId", input.providerMessageId),
			Query.limit(1),
		],
	});
	const prior = existing.rows[0] as { $id: string } | undefined;
	if (!prior) return;
	await tablesDB.deleteRow({
		databaseId: databaseId(),
		tableId: tableId(),
		rowId: prior.$id,
	});
}

export async function listMailDeletedItems(input: {
	userId: string;
	provider: MailDeletedProvider;
	limit?: number;
}): Promise<MailDeletedListItem[]> {
	const { tablesDB } = await createAdminClient();
	const limit = Math.min(Math.max(input.limit ?? 100, 1), 200);
	const cutoff = mailDeletedCutoffIso();
	const result = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [
			Query.equal("userId", input.userId),
			Query.equal("provider", input.provider),
			Query.greaterThanEqual("deletedAt", cutoff),
			Query.orderDesc("deletedAt"),
			Query.limit(limit),
		],
	});
	return (result.rows as Record<string, unknown>[]).map(rowToListItem);
}

export async function purgeExpiredMailDeletedItems(
	limit = 100,
): Promise<{ deleted: number; cutoffDate: string }> {
	const { tablesDB } = await createAdminClient();
	const cutoffDate = mailDeletedCutoffIso();
	const batch = Math.min(Math.max(limit, 1), 100);
	const result = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [
			Query.lessThan("deletedAt", cutoffDate),
			Query.limit(batch),
		],
	});

	let deleted = 0;
	for (const row of result.rows as Array<{ $id: string }>) {
		await tablesDB.deleteRow({
			databaseId: databaseId(),
			tableId: tableId(),
			rowId: row.$id,
		});
		deleted += 1;
	}
	return { deleted, cutoffDate };
}
