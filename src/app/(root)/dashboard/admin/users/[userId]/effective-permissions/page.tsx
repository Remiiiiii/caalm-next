export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import EffectivePermissionsPage from "./EffectivePermissionsPage";

export default async function EffectivePermissionsRoute({
	params,
}: {
	params: Promise<{ userId: string }>;
}) {
	await requireDashboardPathAccess(
		"/dashboard/admin/users",
	);
	const { userId } = await params;
	return <EffectivePermissionsPage userId={userId} />;
}
