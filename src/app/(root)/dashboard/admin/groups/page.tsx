export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import GroupsManagement from "./GroupsManagement";

export default async function GroupsManagementPage() {
	await requireDashboardPathAccess("/dashboard/admin/groups");
	return <GroupsManagement />;
}
