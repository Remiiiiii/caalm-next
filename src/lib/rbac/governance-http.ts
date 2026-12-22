/**
 * Small helpers shared by the Phase 3 governance routes (groups, scope
 * rules, access reviews, SSO): audit actor, typed errors, safe responses.
 */

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

export type AuditActor = { id: string; name: string; email: string };

/** Error with an HTTP status and a message that is safe to show people. */
export class GovernanceError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.name = "GovernanceError";
		this.status = status;
	}
}

export async function getAuditActor(): Promise<AuditActor | null> {
	const user = await getCurrentUser();
	if (!user) return null;
	const name =
		(user as { fullName?: string }).fullName || user.email || "unknown";
	return { id: user.$id, name, email: user.email || "" };
}

export async function requireAuditActor(): Promise<AuditActor> {
	const actor = await getAuditActor();
	if (!actor) throw new GovernanceError(401, "Authentication required");
	return actor;
}

export function requireOrgId(orgId: string | undefined | null): string {
	if (!orgId?.trim()) {
		throw new GovernanceError(400, "Organization context required");
	}
	return orgId;
}

/** JSON error response: GovernanceError text as is, anything else plain. */
export function governanceErrorResponse(
	error: unknown,
	fallback: string,
): NextResponse {
	if (error instanceof GovernanceError) {
		return NextResponse.json(
			{ success: false, error: error.message },
			{ status: error.status },
		);
	}
	console.error(`[governance] ${fallback}:`, error);
	return NextResponse.json(
		{ success: false, error: toUserFacingErrorMessage(error, fallback) },
		{ status: 500 },
	);
}
