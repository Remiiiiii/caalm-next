export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import OrgDashboard from "../OrgDashboard";

export default async function OrganizationAdminDashboardPage() {
	const currentUser = await requireDashboardPathAccess(
		"/dashboard/organizationadmin",
	);

	return <OrgDashboard user={currentUser} tier="admin" />;
}
