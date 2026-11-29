import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import {
	getConversationForReview,
	getMessagePairForReview,
} from "@/lib/assistant/conversationStore";
import { requirePermission } from "@/lib/rbac/middleware";
import { getUserDefaultOrganization } from "@/lib/rbac/permissions";
import { logAuditEvent } from "@/lib/services/audit-logger";

export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ id: string }> },
) {
	try {
		const permissionCheck = await requirePermission(request, {
			permission: PERMISSIONS.AUDIT.VIEW,
		});
		if (permissionCheck) return permissionCheck;

		const user = await getCurrentUser();
		if (!user) {
			return NextResponse.json(
				{ success: false, message: "Unauthorized" },
				{ status: 401 },
			);
		}

		const { id: conversationId } = await params;
		const { searchParams } = new URL(request.url);
		const messageId = searchParams.get("messageId") || "";

		const defaultOrg = await getUserDefaultOrganization(user.$id);
		const orgId = defaultOrg?.orgId || "default_organization";

		const conversation = await getConversationForReview(conversationId, orgId);
		if (!conversation) {
			return NextResponse.json(
				{ success: false, message: "This conversation was deleted." },
				{ status: 404 },
			);
		}

		const pair = messageId
			? await getMessagePairForReview(conversationId, messageId)
			: { question: null, answer: null, answerFound: false };

		await logAuditEvent({
			event_id: `assistant_feedback_review_${Date.now()}`,
			event_title: "Assistant feedback conversation reviewed",
			action: "view_pii",
			source: "caalm",
			user_id: user.$id,
			user_name: user.fullName || user.email || "User",
			user_email: user.email || "",
			status: "success",
			orgId,
			module: "system",
			target_type: "assistant_feedback_review",
			target_id: conversationId,
			summary: `${user.fullName || "User"} reviewed an Ask CAALM conversation from feedback`,
			metadata: { conversationId, messageId: messageId || undefined },
		}).catch(() => undefined);

		return NextResponse.json({
			success: true,
			conversation: { title: conversation.title },
			question: pair.question,
			answer: pair.answer,
			answerFound: pair.answerFound,
		});
	} catch (error) {
		console.error("[SERVER] assistant-feedback conversation review:", error);
		return NextResponse.json(
			{ success: false, message: "Failed to load the conversation" },
			{ status: 500 },
		);
	}
}
