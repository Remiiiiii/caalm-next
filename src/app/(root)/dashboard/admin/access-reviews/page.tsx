export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import AccessReviewsManagement from "./AccessReviewsManagement";

export default async function AccessReviewsManagementPage() {
	await requireDashboardPathAccess("/dashboard/admin/access-reviews");
	return <AccessReviewsManagement />;
}
