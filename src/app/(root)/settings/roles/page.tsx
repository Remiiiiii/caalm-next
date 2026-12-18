import { redirect } from "next/navigation";
import RbacDashboard from "@/components/settings/RbacDashboard";
import { PERMISSIONS } from "@/constants/permissions";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { getUserPermissions } from "@/lib/rbac/permissions";

export default async function SettingsRolesPage() {
	const user = await getCurrentUser();
	if (!user) redirect("/sign-in");

	// Same permission the admin roles API checks; the API re-checks every call.
	const permissions = await getUserPermissions(user.$id);
	if (!permissionSatisfied(permissions, PERMISSIONS.ROLES.VIEW)) {
		redirect("/settings/permissions");
	}

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12">
			<div className="flex items-center gap-4 mb-4 justify-start self-start w-full">
				<h1 className="h1 capitalize sidebar-gradient-text">
					Roles &amp; Permissions
				</h1>
			</div>
			<p className="text-sm text-slate-600 mb-6">
				Every role in your organization, what it can do, and who has it, in one
				place
			</p>
			<RbacDashboard />
		</div>
	);
}
