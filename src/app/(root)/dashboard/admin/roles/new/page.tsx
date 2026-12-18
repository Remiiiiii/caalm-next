export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import CreateRole from "./CreateRole";

export default async function CreateRolePage({
	searchParams,
}: {
	searchParams: Promise<{ cloneFrom?: string | string[] }>;
}) {
	await requireDashboardPathAccess("/dashboard/admin/roles");
	const { cloneFrom } = await searchParams;
	const cloneFromRoleId = Array.isArray(cloneFrom) ? cloneFrom[0] : cloneFrom;
	return <CreateRole cloneFromRoleId={cloneFromRoleId?.trim() || undefined} />;
}
