import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { parseDocsFeedback } from "@/lib/docs/feedback";
import { flattenDocsNav, getDocsNavItem } from "@/lib/docs/navigation";
import { getUserDefaultOrganization } from "@/lib/rbac/permissions";
import { logAuditEvent } from "@/lib/services/audit-logger";

/**
 * "Did this answer your question?" on CAALM Docs articles.
 *
 * Public on purpose (docs are readable signed out): listed in
 * src/lib/rbac/api-authz-allowlist.ts. Abuse is bounded by the proxy's
 * per-IP API rate limit and by accepting only a known slug plus one of three
 * reactions, so no free text reaches the audit log.
 */
export async function POST(request: NextRequest) {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Send a page and a reaction." },
			{ status: 400 },
		);
	}

	const knownSlugs = new Set(flattenDocsNav().map((item) => item.slug));
	const parsed = parseDocsFeedback(body, knownSlugs);
	if (!parsed.ok) {
		return NextResponse.json({ error: parsed.error }, { status: 400 });
	}
	const { slug, reaction } = parsed.value;

	// Signed-in readers are attributed to their org; signed-out readers stay anonymous.
	let user: Awaited<ReturnType<typeof getCurrentUser>> = null;
	let orgId: string | undefined;
	try {
		user = await getCurrentUser();
		if (user) {
			orgId = (await getUserDefaultOrganization(user.$id))?.orgId;
		}
	} catch (error) {
		console.error("Docs feedback: session lookup failed", error);
		user = null;
	}

	const title = getDocsNavItem(slug)?.title ?? slug;

	await logAuditEvent({
		event_id: `docs_feedback_${Date.now()}`,
		event_title: `Docs feedback: ${reaction}`,
		action: "create",
		source: "caalm",
		user_id: user?.$id ?? "anonymous",
		user_name: user
			? (user as { fullName?: string }).fullName || user.name || "User"
			: "Signed-out reader",
		user_email: user?.email ?? "",
		status: "success",
		orgId,
		module: "system",
		target_type: "docs_feedback",
		target_id: slug,
		target_label: title,
		summary: `Reader answered "${reaction}" to "Did this answer your question?"`,
		metadata: { source: "docs", slug, reaction },
	});

	return NextResponse.json({ success: true });
}
