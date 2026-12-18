export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import OrgDashboard from "../OrgDashboard";

export default async function SuperAdminDashboardPage() {
	const currentUser = await requireDashboardPathAccess("/dashboard/superadmin");

	return <OrgDashboard user={currentUser} tier="executive" />;
}
