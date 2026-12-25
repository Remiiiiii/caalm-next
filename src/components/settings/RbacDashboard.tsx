"use client";

import {
	ClipboardCheck,
	ExternalLink,
	KeyRound,
	Plus,
	RotateCcw,
	Save,
	Shield,
	Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import RolesManagement from "@/app/(root)/dashboard/admin/roles/RolesManagement";
import PermissionSelector from "@/components/admin/PermissionSelector";
import Avatar from "@/components/ui/avatar";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	CaalmDataTableEmpty,
	CaalmDataTableSkeleton,
	DATA_TABLE_BODY_ROW_CLICKABLE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_CELL,
	DATA_TABLE_CELL_FIRST,
	DATA_TABLE_CELL_LAST,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/usePermissions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	buildRoleSaveRequest,
	describePermissionChange,
	diffPermissionKeys,
	filterDashboardRoles,
	hasPermissionChange,
	RBAC_DASHBOARD_ROLES_URL,
	type RbacDashboardPermission,
	type RbacDashboardRole,
	sortDashboardRoles,
	toDashboardRole,
} from "@/lib/rbac/rbac-dashboard";
import { cn } from "@/lib/utils";

const DEFAULT_BADGE =
	"caalm-pill bg-blue/10 text-navy-blue border-blue/30 whitespace-nowrap";
const CUSTOM_BADGE =
	"caalm-pill bg-slate-100 text-slate-600 border-slate-200 whitespace-nowrap";
const MAX_STACKED_AVATARS = 4;
// Nested panels match Scope Rules step cards (frosted white inside glass).
const INNER_PANEL =
	"rounded-xl border border-slate-300/80 bg-white/75 p-4 sm:p-5";

function withOrg(url: string, orgId: string | null | undefined): string {
	const id = orgId?.trim();
	if (!id) return url;
	const sep = url.includes("?") ? "&" : "?";
	return `${url}${sep}orgId=${encodeURIComponent(id)}`;
}

function MemberStack({ role }: { role: RbacDashboardRole }) {
	if (role.members.length === 0) {
		return <span className={DATA_TABLE_BODY_TEXT}>None</span>;
	}
	const shown = role.members.slice(0, MAX_STACKED_AVATARS);
	const extra = role.memberCount - shown.length;
	return (
		<TooltipProvider delayDuration={200}>
			<div className="flex items-center">
				<div className="flex -space-x-2">
					{shown.map((m) => (
						<Tooltip key={m.userId}>
							<TooltipTrigger asChild>
								<span>
									<Avatar
										name={m.name}
										userId={m.userId}
										imageUrl={m.avatarUrl}
										size="sm"
									/>
								</span>
							</TooltipTrigger>
							<TooltipContent>{m.name}</TooltipContent>
						</Tooltip>
					))}
				</div>
				{extra > 0 ? (
					<span className={cn(DATA_TABLE_BODY_TEXT, "ml-2 tabular-nums")}>
						+{extra}
					</span>
				) : null}
			</div>
		</TooltipProvider>
	);
}

const ROLES_ADMIN_HREF = "/settings/roles";

const RbacDashboard = () => {
	const router = useRouter();
	const { orgId } = useOrganization();
	const { ensureStepUp } = useStepUp();
	const { toast } = useToast();
	const { permissions: heldPermissions } = usePermissions();
	const canManageRoles = heldPermissions.includes(PERMISSIONS.ROLES.MANAGE);
	const adminTabs = useMemo(() => {
		const tabs: Array<{
			value: string;
			label: string;
			icon: typeof Shield;
		}> = [
			{ value: ROLES_ADMIN_HREF, label: "Roles", icon: Shield },
			{ value: "/dashboard/admin/groups", label: "Groups", icon: Users },
		];
		if (heldPermissions.includes(PERMISSIONS.ACCESS_REVIEWS.MANAGE)) {
			tabs.push({
				value: "/dashboard/admin/access-reviews",
				label: "Access reviews",
				icon: ClipboardCheck,
			});
		}
		if (heldPermissions.includes(PERMISSIONS.SSO.MANAGE)) {
			tabs.push({
				value: "/dashboard/admin/sso",
				label: "SSO & SCIM",
				icon: KeyRound,
			});
		}
		return tabs;
	}, [heldPermissions]);

	const [roles, setRoles] = useState<RbacDashboardRole[]>([]);
	const [catalog, setCatalog] = useState<RbacDashboardPermission[]>([]);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [search, setSearch] = useState("");
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [draft, setDraft] = useState<Set<string>>(new Set());
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		setLoadError(null);
		try {
			const [rolesRes, permsRes] = await Promise.all([
				fetch(withOrg(RBAC_DASHBOARD_ROLES_URL, orgId)),
				fetch(withOrg("/api/admin/permissions", orgId)),
			]);
			const rolesJson = await rolesRes.json().catch(() => null);
			const permsJson = await permsRes.json().catch(() => null);
			if (!rolesRes.ok || !rolesJson?.success) {
				throw new Error(rolesJson?.error || "Could not load roles");
			}
			if (!permsRes.ok || !permsJson?.success) {
				throw new Error(permsJson?.error || "Could not load permissions");
			}
			const next = sortDashboardRoles(
				(Array.isArray(rolesJson.data) ? rolesJson.data : [])
					.map(toDashboardRole)
					.filter((r: RbacDashboardRole | null): r is RbacDashboardRole =>
						Boolean(r),
					),
			);
			setRoles(next);
			setCatalog(Array.isArray(permsJson.data?.all) ? permsJson.data.all : []);
			setSelectedId((current) =>
				current && next.some((r) => r.$id === current)
					? current
					: (next[0]?.$id ?? null),
			);
		} catch (error) {
			setLoadError(
				toUserFacingErrorMessage(
					error,
					"We could not load roles and permissions. Try again in a moment.",
				),
			);
		} finally {
			setLoading(false);
		}
	}, [orgId]);

	useEffect(() => {
		void load();
	}, [load]);

	const selected = useMemo(
		() => roles.find((r) => r.$id === selectedId) ?? null,
		[roles, selectedId],
	);

	// Reset the editable draft whenever a different role (or fresh data) is shown.
	useEffect(() => {
		setDraft(new Set(selected?.permissionKeys ?? []));
		setSaveError(null);
	}, [selected]);

	const visibleRoles = useMemo(
		() => filterDashboardRoles(roles, search),
		[roles, search],
	);

	const change = useMemo(
		() => diffPermissionKeys(selected?.permissionKeys ?? [], draft),
		[selected, draft],
	);
	const dirty = hasPermissionChange(change);

	const totals = useMemo(
		() => ({
			roles: roles.length,
			custom: roles.filter((r) => !r.isSystemRole).length,
			assignments: roles.reduce((sum, r) => sum + r.memberCount, 0),
		}),
		[roles],
	);

	const handleSave = async () => {
		if (!selected || !dirty) return;
		setSaving(true);
		setSaveError(null);
		try {
			const verified = await ensureStepUp({
				title: "Confirm permission change",
				description: `Enter the 6-digit code we emailed you to update ${selected.name}.`,
				summaryRows: [
					{ label: "Role", value: selected.name, lead: true },
					{ label: "Change", value: describePermissionChange(change) },
					{ label: "Members affected", value: String(selected.memberCount) },
				],
				confirmLabel: "Confirm and save",
			});
			if (!verified) return;

			const { url, init } = buildRoleSaveRequest({
				role: selected,
				permissionKeys: draft,
				orgId,
			});
			const res = await fetch(url, init);
			const json = await res.json().catch(() => null);
			if (!res.ok || !json?.success) {
				throw new Error(json?.error || "Could not save permissions");
			}
			toast({
				title: "Permissions saved",
				description: `${selected.name}: ${describePermissionChange(change)}.`,
			});
			await load();
		} catch (error) {
			setSaveError(
				toUserFacingErrorMessage(
					error,
					"We could not save these permissions. Try again in a moment.",
				),
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="space-y-6">
			<SegmentedToggle
				value={ROLES_ADMIN_HREF}
				onChange={(href) => {
					if (href !== ROLES_ADMIN_HREF) router.push(href);
				}}
				ariaLabel="Roles admin sections"
				tabs={adminTabs.map((tab) => ({
					...tab,
					iconClassName: "text-navy-blue",
				}))}
			/>

			<div className="flex items-center justify-between gap-4">
				<p className="text-sm text-slate-600">
					{loading
						? "Loading roles"
						: `${totals.roles} roles (${totals.custom} custom), ${totals.assignments} role assignments`}
				</p>
				{canManageRoles ? (
					<Button asChild className="btn-primary px-3 sm:px-4">
						<Link href="/dashboard/admin/roles/new">
							<Plus className="h-4 w-4" />
							Create role
						</Link>
					</Button>
				) : null}
			</div>

			{loadError ? (
				<div
					role="alert"
					className="flex items-center justify-between gap-4 rounded-lg border border-red/30 bg-red/10 px-4 py-3 text-sm text-redInk"
				>
					<span>{loadError}</span>
					<Button
						type="button"
						variant="ghost"
						className={DIALOG_CANCEL_BTN_CLASS}
						onClick={() => void load()}
					>
						<RotateCcw className="h-4 w-4" />
						Retry
					</Button>
				</div>
			) : null}

			<div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start gap-6">
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6">
						<div className="min-w-0 space-y-3">
							<div>
								<div className="flex items-baseline gap-2">
									<h2 className="h5 sidebar-gradient-text">Roles</h2>
									<Link
										href="/dashboard/admin/roles/compare"
										className="caption text-navy-blue hover:underline"
									>
										compare roles
									</Link>
								</div>
								<p className="caption text-slate-500">
									Select a role to see its members and permissions
								</p>
							</div>
							<SearchField
								value={search}
								onChange={(e) => setSearch(e.target.value)}
								placeholder="Search roles or members"
								aria-label="Search roles or members"
								containerClassName="md:max-w-none"
							/>
							<div className={INNER_PANEL}>
								{loading ? (
									<CaalmDataTableSkeleton columns={3} rows={6} />
								) : visibleRoles.length === 0 ? (
									<CaalmDataTableEmpty
										title={
											roles.length
												? "No roles match your search"
												: "No roles yet"
										}
										description={
											roles.length
												? "Try a different role or member name."
												: "Create a role to get started."
										}
									/>
								) : (
									<CaalmDataTable>
										<TableHeader className="[&_tr]:border-b-0">
											<TableRow className={DATA_TABLE_HEADER_ROW}>
												<TableHead
													className={cn(DATA_TABLE_HEADER_CELL, "pl-4 pr-2")}
												>
													Role
												</TableHead>
												<TableHead
													className={cn(DATA_TABLE_HEADER_CELL, "px-3")}
												>
													Permissions
												</TableHead>
												<TableHead
													className={cn(DATA_TABLE_HEADER_CELL, "pl-3 pr-4")}
												>
													Members
												</TableHead>
											</TableRow>
										</TableHeader>
										<TableBody className="[&_tr:last-child>td]:border-b-0">
											{visibleRoles.map((role) => {
												const isSelected = role.$id === selectedId;
												return (
													<TableRow
														key={role.$id}
														tabIndex={0}
														aria-selected={isSelected}
														onClick={() => setSelectedId(role.$id)}
														onKeyDown={(e) => {
															if (e.key === "Enter" || e.key === " ") {
																e.preventDefault();
																setSelectedId(role.$id);
															}
														}}
														className={cn(
															DATA_TABLE_BODY_ROW_CLICKABLE,
															isSelected &&
																"bg-blue/10 [&>td:first-child]:shadow-[inset_2px_0_0_var(--color-navy-blue)]",
														)}
													>
														<TableCell className={DATA_TABLE_CELL_FIRST}>
															<p className={DATA_TABLE_PRIMARY_TITLE}>
																{role.name}
															</p>
															<span
																className={
																	role.isSystemRole
																		? DEFAULT_BADGE
																		: CUSTOM_BADGE
																}
															>
																{role.isSystemRole ? "Default" : "Custom"}
															</span>
														</TableCell>
														<TableCell
															className={cn(
																DATA_TABLE_CELL,
																DATA_TABLE_BODY_TEXT,
																"tabular-nums",
															)}
														>
															{role.permissionKeys.length}
														</TableCell>
														<TableCell className={DATA_TABLE_CELL_LAST}>
															<MemberStack role={role} />
														</TableCell>
													</TableRow>
												);
											})}
										</TableBody>
									</CaalmDataTable>
								)}
							</div>
						</div>
					</CardContent>
				</Card>

				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6">
						<div className="min-w-0">
							{loading ? (
								<CaalmDataTableSkeleton columns={2} rows={8} />
							) : !selected ? (
								<CaalmDataTableEmpty
									title="No role selected"
									description="Pick a role on the left to review it."
								/>
							) : (
								<div className="space-y-6">
									<div className="flex items-start justify-between gap-4">
										<div className="min-w-0">
											<div className="flex items-center gap-2">
												<h2 className="h5 sidebar-gradient-text truncate">
													{selected.name}
												</h2>
												<span
													className={
														selected.isSystemRole ? DEFAULT_BADGE : CUSTOM_BADGE
													}
												>
													{selected.isSystemRole ? "Default" : "Custom"}
												</span>
											</div>
											<p className="caption text-slate-500">
												{selected.description?.trim() ||
													"No description for this role"}
											</p>
										</div>
										<Link
											href={`/dashboard/admin/roles/${encodeURIComponent(selected.$id)}`}
											className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-navy-blue hover:underline"
										>
											Edit name and description
											<ExternalLink className="h-3.5 w-3.5" />
										</Link>
									</div>

									<section className="space-y-3">
										<div>
											<h3 className="text-sm font-semibold text-slate-700">
												Members ({selected.memberCount})
											</h3>
											<p className="caption text-slate-500">
												People in this organization assigned to this role.
												Assign roles from{" "}
												<Link
													href="/dashboard/user-management"
													className="text-navy-blue hover:underline"
												>
													User management
												</Link>
												.
											</p>
										</div>
										{selected.members.length === 0 ? (
											<p className="text-sm text-slate-500">
												Nobody has this role yet.
											</p>
										) : (
											<ul className="grid grid-cols-2 gap-2 xl:grid-cols-3">
												{selected.members.map((m) => (
													<li
														key={m.userId}
														className="min-w-0 rounded-lg border border-white/40 bg-white/30 px-3 py-2"
													>
														<Avatar
															name={m.name}
															userId={m.userId}
															imageUrl={m.avatarUrl}
															size="sm"
															showName
															className="min-w-0 [&>span]:truncate"
														/>
													</li>
												))}
											</ul>
										)}
									</section>

									<section className={cn(INNER_PANEL, "space-y-3")}>
										<div>
											<h3 className="text-sm font-semibold text-slate-700">
												Permissions ({draft.size} of {catalog.length})
											</h3>
											<p className="caption text-slate-500">
												{selected.isSystemRole
													? "Default roles are read-only. Open the role and clone it to make an editable copy."
													: canManageRoles
														? "Check what everyone with this role can do. Saving asks for a confirmation code."
														: "You can view this role. Editing roles needs the Manage Roles permission."}
											</p>
										</div>
										<div className="max-h-[55vh] overflow-y-auto pr-2">
											<PermissionSelector
												permissions={catalog}
												selectedPermissions={draft}
												onSelectionChange={setDraft}
												disabled={
													saving || selected.isSystemRole || !canManageRoles
												}
												readOnly={selected.isSystemRole || !canManageRoles}
												enforceSod={!selected.isSystemRole}
											/>
										</div>
									</section>

									{saveError ? (
										<p
											role="alert"
											className="rounded-lg border border-red/30 bg-red/10 px-3 py-2 text-sm text-redInk"
										>
											{saveError}
										</p>
									) : null}

									{selected.isSystemRole || !canManageRoles ? null : (
										<footer className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
											<p className="text-sm text-slate-600">
												{dirty
													? `Unsaved: ${describePermissionChange(change)}`
													: "No unsaved changes"}
											</p>
											<div className="flex items-center gap-2">
												<Button
													type="button"
													variant="ghost"
													className={DIALOG_CANCEL_BTN_CLASS}
													disabled={!dirty || saving}
													onClick={() =>
														setDraft(new Set(selected.permissionKeys))
													}
												>
													Discard
												</Button>
												<Button
													type="button"
													className="btn-primary px-3 sm:px-4"
													disabled={!dirty || saving}
													onClick={() => void handleSave()}
												>
													<PendingActionLabel
														pending={saving}
														idleIcon={Save}
														idleLabel="Save permissions"
														pendingLabel="Saving…"
													/>
												</Button>
											</div>
										</footer>
									)}
								</div>
							)}
						</div>
					</CardContent>
				</Card>
			</div>

			<RolesManagement customOnly onChanged={() => void load()} />
		</div>
	);
};

export default RbacDashboard;
