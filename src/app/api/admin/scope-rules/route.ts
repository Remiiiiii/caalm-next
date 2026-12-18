import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { requireStepUpForSession } from "@/lib/auth/step-up";
import {
	GovernanceError,
	governanceErrorResponse,
	requireAuditActor,
	requireOrgId,
} from "@/lib/rbac/governance-http";
import { getGroupForOrg } from "@/lib/rbac/groups";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";
import { isRoleVisibleToOrg } from "@/lib/rbac/role-guards";
import { getRole } from "@/lib/rbac/roles";
import type { ScopeSubjectType } from "@/lib/rbac/scope-rule-logic";
import { getScopeRuleForSubject, saveScopeRule } from "@/lib/rbac/scope-rules";

/** The role or group the rule belongs to, checked against the caller's org. */
async function resolveSubject(
	orgId: string,
	subjectType: unknown,
	subjectId: unknown,
): Promise<{ type: ScopeSubjectType; id: string; label: string }> {
	if (typeof subjectId !== "string" || !subjectId) {
		throw new GovernanceError(400, "subjectId is required");
	}
	if (subjectType === "role") {
		const role = await getRole(subjectId);
		if (!role || !isRoleVisibleToOrg(role, orgId)) {
			throw new GovernanceError(404, "Role not found");
		}
		return { type: "role", id: subjectId, label: role.name };
	}
	if (subjectType === "group") {
		const group = await getGroupForOrg(subjectId, orgId);
		if (!group) throw new GovernanceError(404, "Group not found");
		return { type: "group", id: subjectId, label: group.name };
	}
	throw new GovernanceError(400, "subjectType must be role or group");
}

export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.VIEW,
		});
		if (denied) return denied;
		const orgId = requireOrgId(context.orgId);
		const params = request.nextUrl.searchParams;
		const subject = await resolveSubject(
			orgId,
			params.get("subjectType"),
			params.get("subjectId"),
		);
		const rule = await getScopeRuleForSubject(orgId, subject.type, subject.id);
		return NextResponse.json({ success: true, data: rule });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to load access rule");
	}
}

/**
 * Set the contract access rule for a role or group in this org.
 * Body: { subjectType, subjectId, departments, jurisdictions, excludedClassifications }
 * Empty lists everywhere remove the rule.
 */
export async function PUT(request: NextRequest) {
	try {
		const { denied, context } = await requirePermissionWithContext(request, {
			permission: PERMISSIONS.ROLES.MANAGE,
		});
		if (denied) return denied;
		const stepUp = await requireStepUpForSession(request);
		if (stepUp) return stepUp;
		const orgId = requireOrgId(context.orgId);
		const actor = await requireAuditActor();
		const body = (await request.json().catch(() => ({}))) as Record<
			string,
			unknown
		>;
		const subject = await resolveSubject(
			orgId,
			body.subjectType,
			body.subjectId,
		);
		const rule = await saveScopeRule({
			orgId,
			subjectType: subject.type,
			subjectId: subject.id,
			subjectLabel: subject.label,
			body,
			actor,
		});
		return NextResponse.json({ success: true, data: rule });
	} catch (error) {
		return governanceErrorResponse(error, "Failed to save access rule");
	}
}
