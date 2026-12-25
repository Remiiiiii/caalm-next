export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import CreateRole from "./CreateRole";

export default async function CreateRolePage({
	searchParams,
}: {
	searchParams: Promise<{
		cloneFrom?: string | string[];
		draftId?: string | string[];
	}>;
}) {
	await requireDashboardPathAccess("/dashboard/admin/roles");
	const { cloneFrom, draftId } = await searchParams;
	const cloneFromRoleId = Array.isArray(cloneFrom) ? cloneFrom[0] : cloneFrom;
	const resumeDraftId = Array.isArray(draftId) ? draftId[0] : draftId;
	return (
		<CreateRole
			cloneFromRoleId={cloneFromRoleId?.trim() || undefined}
			draftId={resumeDraftId?.trim() || undefined}
		/>
	);
}
