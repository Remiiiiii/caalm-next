export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import RoleCompare from "./RoleCompare";

export default async function RoleComparePage() {
	await requireDashboardPathAccess("/dashboard/admin/roles");
	return <RoleCompare />;
}
