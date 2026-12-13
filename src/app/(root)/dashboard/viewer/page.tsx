export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import OrgDashboard from "../OrgDashboard";

export default async function ViewerDashboardPage() {
	const currentUser = await requireDashboardPathAccess("/dashboard/viewer");

	return <OrgDashboard user={currentUser} tier="executive" />;
}
