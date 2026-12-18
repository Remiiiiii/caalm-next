export const dynamic = "force-dynamic";

import { PERMISSIONS } from "@/constants/permissions";
import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import {
	getUserDefaultOrganization,
	getUserPermissions,
	getUserRoles,
} from "@/lib/rbac/permissions";
import OrgDashboard from "../OrgDashboard";
import ViewerDashboard from "../ViewerDashboard";

/** role_executive (and role_super_admin, defensively) keep the full dashboard. */
const FULL_ACCESS_ROLE_IDS = new Set(["role_executive", "role_super_admin"]);

export default async function ViewerDashboardPage() {
	const currentUser = await requireDashboardPathAccess("/dashboard/viewer");

	const defaultOrg = await getUserDefaultOrganization(currentUser.$id);
	const orgId = defaultOrg?.orgId || "default_organization";

	const roles = await getUserRoles(currentUser.$id, orgId);
	const heldRoleIds = new Set(roles.map((r) => r.roleId));
	const hasFullAccessRole = [...heldRoleIds].some((id) =>
		FULL_ACCESS_ROLE_IDS.has(id),
	);

	if (hasFullAccessRole) {
		return <OrgDashboard user={currentUser} tier="executive" />;
	}

	// role_viewer only: real (often external, temporary) auditors — a
	// narrow, audit/compliance-focused view, not the full org dashboard.
	const permissions = await getUserPermissions(currentUser.$id, orgId);
	const canViewAudit = permissions.includes(PERMISSIONS.AUDIT.VIEW);
	const canViewAuditDocuments = permissions.includes(
		PERMISSIONS.AUDIT.DOCUMENTS_VIEW,
	);

	return (
		<ViewerDashboard
			user={currentUser}
			canViewAudit={canViewAudit}
			canViewAuditDocuments={canViewAuditDocuments}
		/>
	);
}
