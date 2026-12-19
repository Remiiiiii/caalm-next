export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import SsoSettings from "./SsoSettings";

export default async function SsoSettingsPage() {
	await requireDashboardPathAccess("/dashboard/admin/sso");
	return <SsoSettings />;
}
