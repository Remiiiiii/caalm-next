export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import GroupDetail from "./GroupDetail";

export default async function GroupDetailPage({
	params,
}: {
	params: Promise<{ groupId: string }>;
}) {
	await requireDashboardPathAccess("/dashboard/admin/groups");
	const { groupId } = await params;
	return <GroupDetail groupId={groupId} />;
}
