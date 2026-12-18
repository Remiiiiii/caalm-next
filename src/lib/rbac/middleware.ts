/**
 * Permission Checking Middleware
 * Organization-aware middleware for API routes
 */

import { type NextRequest, NextResponse } from "next/server";
import type { PermissionKey } from "@/constants/permissions";
import { getEffectiveUser } from "@/lib/impersonation/effective-user";
import {
	IMPERSONATION_READ_ONLY_ERROR,
	isImpersonationControlPath,
	shouldBlockImpersonationMutation,
} from "@/lib/impersonation/mutation-guard";
import { authorize } from "@/lib/rbac/authorize";

export interface PermissionMiddlewareOptions {
	permission?: PermissionKey | PermissionKey[];
	requireAll?: boolean; // If multiple permissions, require all (default: any)
	/** When true, reject requests that omit org context */
	requireOrg?: boolean;
	/**
	 * Authorize the signed-in actor instead of the impersonation target.
	 * Use for start/end/status-style controls. Default: target while View as is active.
	 */
	useActor?: boolean;
}

export type PermissionContext = {
	/** User the permission check ran against (impersonation target while View as is active) */
	userId: string;
	/** Auth account id of that user (some tables key rows by it instead of userId) */
	accountId?: string;
	/** Org the caller was verified as a member of (request orgId or their default org) */
	orgId?: string;
	/** Permissions the caller holds in that org (empty when no permission was required) */
	permissions: PermissionKey[];
};

/**
 * Same checks as requirePermission, but also returns the verified caller context
 * so handlers can scope reads and writes to the caller's org (never body.orgId).
 */
export async function requirePermissionWithContext(
	request: NextRequest,
	options: PermissionMiddlewareOptions,
): Promise<
	| { denied: NextResponse; context?: undefined }
	| { denied: null; context: PermissionContext }
> {
	const context = await getEffectiveUser(request);

	if (!context) {
		return {
			denied: NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			),
		};
	}

	const pathname = request.nextUrl.pathname;
	const useActor =
		options.useActor === true || isImpersonationControlPath(pathname);
	const user = useActor ? context.actor : context.effectiveUser;

	if (
		shouldBlockImpersonationMutation(
			request.method,
			pathname,
			Boolean(context.impersonation),
		)
	) {
		return {
			denied: NextResponse.json(
				{
					error: IMPERSONATION_READ_ONLY_ERROR,
					code: "IMPERSONATION_READ_ONLY",
				},
				{ status: 403 },
			),
		};
	}

	const decision = await authorize({
		userId: user.$id,
		orgId: getOrgIdFromRequest(request),
		permission: options.permission,
		requireAll: options.requireAll,
		requireOrg: options.requireOrg,
	});

	if (!decision.allowed) {
		const status = decision.reason === "Authentication required" ? 401 : 403;
		return {
			denied: NextResponse.json(
				{ error: decision.reason || "Insufficient permissions" },
				{ status },
			),
		};
	}

	return {
		denied: null,
		context: {
			userId: user.$id,
			accountId: user.accountId || undefined,
			orgId: decision.orgId,
			permissions: decision.permissions ?? [],
		},
	};
}

/** True when `candidate` is the verified caller's users-table id or Auth account id. */
export function isCallerUserId(
	context: Pick<PermissionContext, "userId" | "accountId">,
	candidate: string | null | undefined,
): boolean {
	if (!candidate) return false;
	return (
		candidate === context.userId ||
		(Boolean(context.accountId) && candidate === context.accountId)
	);
}

/**
 * Middleware to check if user has required permission(s).
 * Returns a NextResponse error, or null when authorized.
 *
 * While View as user is active, product routes authorize as the target.
 * Mutating methods are blocked (Phase 1 read-only) except impersonation controls.
 */
export async function requirePermission(
	request: NextRequest,
	options: PermissionMiddlewareOptions,
): Promise<NextResponse | null> {
	const { denied } = await requirePermissionWithContext(request, options);
	return denied;
}

/**
 * Helper to extract orgId from request
 */
export function getOrgIdFromRequest(request: NextRequest): string | undefined {
	return (
		request.nextUrl.searchParams.get("orgId") ||
		request.headers.get("x-org-id") ||
		undefined
	);
}
