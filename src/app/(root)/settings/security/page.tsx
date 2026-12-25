import { redirect } from "next/navigation";
import SecuritySettingsPage from "@/components/settings/SecuritySettingsPage";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { getUserPermissions } from "@/lib/rbac/permissions";

export default async function SettingsSecurityPage() {
	const user = await getCurrentUser();
	if (!user) redirect("/sign-in");

	const permissions = await getUserPermissions(user.$id);
	const allowed =
		permissionSatisfied(permissions, PERMISSIONS.SETTINGS.EDIT) ||
		permissionSatisfied(permissions, PERMISSIONS.SSO.MANAGE) ||
		permissionSatisfied(permissions, PERMISSIONS.ACCESS_REVIEWS.MANAGE);
	if (!allowed) {
		redirect("/dashboard");
	}

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12">
			<div className="flex items-center gap-4 mb-4 justify-start self-start w-full">
				<h1 className="h1 capitalize sidebar-gradient-text">Security</h1>
			</div>
			<p className="text-sm text-slate-600 mb-6">
				Organization sign-in policy, single sign-on, and access reviews
			</p>
			<SecuritySettingsPage />
		</div>
	);
}
