export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import OrgDashboard from "../OrgDashboard";

export default async function AdminDashboardPage() {
	const user = await requireDashboardPathAccess("/dashboard/admin");
	return <OrgDashboard user={user} tier="admin" />;
}
