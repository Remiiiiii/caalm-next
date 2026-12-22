import {
	type MailDeletedProvider,
	recordMailDeletedItem,
	removeMailDeletedItem,
} from "@/lib/mail/deleted-items";
import { getUserDefaultOrganization } from "@/lib/rbac/permissions";

export type MailDeletedSnapshot = {
	providerMessageId: string;
	threadId?: string;
	subject?: string;
	fromAddress?: string;
	snippet?: string;
	messageDate?: string;
	unread?: boolean;
};

/** After provider trash / move-to-deleted: keep a CAALM row for 30 days. */
export async function syncRecordMailDeleted(input: {
	userId: string;
	provider: MailDeletedProvider;
	mailboxEmail?: string;
	snapshot: MailDeletedSnapshot;
}): Promise<void> {
	const org = await getUserDefaultOrganization(input.userId);
	if (!org?.orgId) {
		console.error(
			"[SERVER] syncRecordMailDeleted: no default org for user",
			input.userId,
		);
		return;
	}
	await recordMailDeletedItem({
		userId: input.userId,
		orgId: org.orgId,
		provider: input.provider,
		providerMessageId: input.snapshot.providerMessageId,
		threadId: input.snapshot.threadId,
		subject: input.snapshot.subject,
		fromAddress: input.snapshot.fromAddress,
		snippet: input.snapshot.snippet,
		messageDate: input.snapshot.messageDate,
		unread: input.snapshot.unread,
		mailboxEmail: input.mailboxEmail,
	});
}

/** After provider untrash / move-out-of-deleted: drop the CAALM row. */
export async function syncRemoveMailDeleted(input: {
	userId: string;
	provider: MailDeletedProvider;
	providerMessageId: string;
}): Promise<void> {
	await removeMailDeletedItem(input);
}
