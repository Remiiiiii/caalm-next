export const dynamic = "force-dynamic";

import { requireDashboardPathAccess } from "@/lib/rbac/page-guards";
import AccessReviewDetail from "./AccessReviewDetail";

export default async function AccessReviewDetailPage({
	params,
}: {
	params: Promise<{ reviewId: string }>;
}) {
	await requireDashboardPathAccess("/dashboard/admin/access-reviews");
	const { reviewId } = await params;
	return <AccessReviewDetail reviewId={reviewId} />;
}
