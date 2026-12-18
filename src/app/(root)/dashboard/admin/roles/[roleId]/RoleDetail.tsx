"use client";

import {
	ArrowLeft,
	CalendarClock,
	Copy,
	KeyRound,
	Lock,
	Save,
	ShieldAlert,
	ShieldCheck,
	UserMinus,
	UserPlus,
	Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import PermissionSelector from "@/components/admin/PermissionSelector";
import ScopeRuleEditor from "@/components/admin/ScopeRuleEditor";
import UserSearchPicker, {
	type PickableUser,
} from "@/components/admin/UserSearchPicker";
import { AppDialog } from "@/components/ui/app-dialog";
import Avatar from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	DATA_TABLE_ACTIONS_HEAD,
	DATA_TABLE_BODY_ROW_BASE,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { CaalmDatePicker } from "@/components/ui/caalm-date-picker";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/usePermissions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import {
	permissionLabel,
	summarizePermissionEdit,
} from "@/lib/rbac/role-admin-helpers";

interface Role {
	$id: string;
	name: string;
	description?: string;
	isSystemRole: boolean;
	orgId?: string | null;
}

interface Permission {
	$id: string;
	key: string;
	name: string;
	category: string;
	description?: string;
}

interface RoleMember {
	userId: string;
	name: string;
	avatarUrl?: string;
	expiresAt?: string | null;
}

type DetailTab = "permissions" | "members" | "scope";

function adminQuery(orgId: string | null | undefined) {
	const q = new URLSearchParams();
	if (orgId?.trim()) q.set("orgId", orgId.trim());
	const s = q.toString();
	return s ? `?${s}` : "";
}

function normalizePermissionKeys(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	return raw
		.map((p) => (typeof p === "string" ? p : (p as Permission).key))
		.filter((k): k is string => typeof k === "string" && k.length > 0);
}

function PermissionChangeList({
	title,
	keys,
	sensitive,
}: {
	title: string;
	keys: string[];
	sensitive: string[];
}) {
	if (keys.length === 0) return null;
	const sensitiveSet = new Set(sensitive);
	return (
		<div className="space-y-1">
			<p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
				{title}
			</p>
			<ul className="max-h-32 space-y-0.5 overflow-y-auto text-sm text-slate-700">
				{keys.map((key) => (
					<li key={key} className="flex items-center gap-1.5">
						<span>{permissionLabel(key)}</span>
						{sensitiveSet.has(key) ? (
							<span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
								Sensitive
							</span>
						) : null}
					</li>
				))}
			</ul>
		</div>
	);
}

const RoleDetail = ({ roleId }: { roleId: string }) => {
	const [role, setRole] = useState<Role | null>(null);
	const [permissions, setPermissions] = useState<Permission[]>([]);
	const [savedPermissions, setSavedPermissions] = useState<string[]>([]);
	const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(
		new Set(),
	);
	const [members, setMembers] = useState<RoleMember[]>([]);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [tab, setTab] = useState<DetailTab>("permissions");
	const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
	const [memberToRemove, setMemberToRemove] = useState<RoleMember | null>(null);
	const [addMemberOpen, setAddMemberOpen] = useState(false);
	const [addMemberUser, setAddMemberUser] = useState<PickableUser | null>(null);
	const [addMemberExpiry, setAddMemberExpiry] = useState("");
	const [addingMember, setAddingMember] = useState(false);
	const [expiryEditFor, setExpiryEditFor] = useState<RoleMember | null>(null);
	const [expiryEditValue, setExpiryEditValue] = useState("");
	const [savingExpiry, setSavingExpiry] = useState(false);
	const [formData, setFormData] = useState({
		name: "",
		description: "",
	});
	const { toast } = useToast();
	const router = useRouter();
	const { orgId } = useOrganization();
	const { permissions: heldPermissions } = usePermissions();
	const { ensureStepUp } = useStepUp();

	const canManageRoles = heldPermissions.includes(PERMISSIONS.ROLES.MANAGE);
	const canAssignRoles = permissionSatisfied(
		heldPermissions,
		PERMISSIONS.USERS.ASSIGN_ROLES,
	);
	const orgHeaders = useMemo((): Record<string, string> => {
		const id = orgId?.trim();
		return id ? { "x-org-id": id } : {};
	}, [orgId]);

	const selectionSummary = useMemo(() => {
		const count = selectedPermissions.size;
		const groups = new Set<string>();
		for (const p of permissions) {
			if (selectedPermissions.has(p.key)) {
				groups.add(p.category || "other");
			}
		}
		return { count, groupCount: groups.size };
	}, [permissions, selectedPermissions]);

	const impact = useMemo(
		() => summarizePermissionEdit(savedPermissions, selectedPermissions),
		[savedPermissions, selectedPermissions],
	);

	const loadRole = useCallback(async () => {
		try {
			const response = await fetch(`/api/admin/roles/${roleId}`, {
				headers: orgHeaders,
			});
			const data = await response.json();

			if (data.success) {
				const r = data.data.role as Role;
				const keys = normalizePermissionKeys(data.data.permissions);
				setRole(r);
				setFormData({
					name: r.name,
					description: r.description || "",
				});
				setSavedPermissions(keys);
				setSelectedPermissions(new Set(keys));
				setMembers((data.data.members as RoleMember[] | undefined) ?? []);
			} else {
				toast({
					title: "Error",
					description: data.error || "Failed to fetch role",
					variant: "destructive",
				});
			}
		} catch {
			toast({
				title: "Error",
				description: "Failed to fetch role",
				variant: "destructive",
			});
		}
	}, [roleId, orgHeaders, toast]);

	const fetchPermissionsCatalog = useCallback(async () => {
		try {
			const response = await fetch(
				`/api/admin/permissions${adminQuery(orgId)}`,
			);
			const data = await response.json();

			if (data.success) {
				setPermissions(data.data.all || []);
			} else {
				toast({
					title: "Error",
					description: data.error || "Failed to fetch permissions",
					variant: "destructive",
				});
			}
		} catch {
			toast({
				title: "Error",
				description: "Failed to fetch permissions",
				variant: "destructive",
			});
		}
	}, [orgId, toast]);

	useEffect(() => {
		let cancelled = false;

		const run = async () => {
			setLoading(true);
			await Promise.all([loadRole(), fetchPermissionsCatalog()]);
			if (!cancelled) setLoading(false);
		};

		void run();

		return () => {
			cancelled = true;
		};
	}, [loadRole, fetchPermissionsCatalog]);

	useEffect(() => {
		router.prefetch("/dashboard/admin/roles");
	}, [router]);

	const requestSave = () => {
		if (!role) return;
		if (!formData.name.trim()) {
			toast({
				title: "Error",
				description: "Role name is required",
				variant: "destructive",
			});
			return;
		}
		setConfirmSaveOpen(true);
	};

	// Runs after the impact preview is confirmed (ConfirmDialog handles step-up)
	const saveRole = async () => {
		if (!role) return;
		setSaving(true);
		try {
			const response = await fetch(`/api/admin/roles/${roleId}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({
					name: formData.name.trim(),
					description: formData.description,
					permissionKeys: Array.from(selectedPermissions),
				}),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to update role");
			}
			toast({ title: "Success", description: "Role updated successfully" });
			router.push("/dashboard/admin/roles");
		} finally {
			setSaving(false);
		}
	};

	const removeMember = async (member: RoleMember) => {
		const response = await fetch(
			`/api/admin/users/${encodeURIComponent(member.userId)}/roles`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({ roleIds: [roleId], mode: "remove" }),
			},
		);
		const data = await response.json();
		if (!data.success) {
			throw new Error(data.error || "Failed to remove member");
		}
		setMembers((prev) => prev.filter((m) => m.userId !== member.userId));
		toast({
			title: "Member removed",
			description: `${member.name} no longer has this role`,
		});
	};

	const addMember = async () => {
		if (!addMemberUser) return;
		if (!(await ensureStepUp())) return;
		setAddingMember(true);
		try {
			const response = await fetch(
				`/api/admin/users/${encodeURIComponent(addMemberUser.$id)}/roles`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json", ...orgHeaders },
					body: JSON.stringify({
						roleIds: [roleId],
						mode: "add",
						expiresAt: addMemberExpiry || null,
					}),
				},
			);
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to add member");
			}
			setMembers((prev) => [
				...prev.filter((m) => m.userId !== addMemberUser.$id),
				{
					userId: addMemberUser.$id,
					name: addMemberUser.fullName,
					expiresAt: addMemberExpiry || null,
				},
			]);
			toast({
				title: "Member added",
				description: `${addMemberUser.fullName} now has this role${
					addMemberExpiry ? ` until ${addMemberExpiry}` : ""
				}`,
			});
			setAddMemberOpen(false);
			setAddMemberUser(null);
			setAddMemberExpiry("");
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setAddingMember(false);
		}
	};

	const saveMemberExpiry = async () => {
		if (!expiryEditFor) return;
		if (!(await ensureStepUp())) return;
		setSavingExpiry(true);
		try {
			const response = await fetch(
				`/api/admin/users/${encodeURIComponent(expiryEditFor.userId)}/roles`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json", ...orgHeaders },
					body: JSON.stringify({
						roleIds: [roleId],
						mode: "add",
						expiresAt: expiryEditValue || null,
					}),
				},
			);
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to update end date");
			}
			setMembers((prev) =>
				prev.map((m) =>
					m.userId === expiryEditFor.userId
						? { ...m, expiresAt: expiryEditValue || null }
						: m,
				),
			);
			toast({ title: "Saved", description: "End date updated" });
			setExpiryEditFor(null);
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setSavingExpiry(false);
		}
	};

	const summaryPhrase = (() => {
		const { count, groupCount } = selectionSummary;
		const p = count === 1 ? "permission" : "permissions";
		const g = groupCount === 1 ? "group" : "groups";
		return `Selected: ${count} ${p} across ${groupCount} ${g}`;
	})();

	if (loading) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<LoadingSpinner
					size="lg"
					label="Loading role…"
					className="min-h-[240px] !p-0 py-16"
				/>
			</div>
		);
	}

	if (!role) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<div className="py-16 text-center text-slate-600">Role not found</div>
			</div>
		);
	}

	// Default roles are shared by every org, so they stay read-only; clone to customize
	const readOnly = role.isSystemRole || !canManageRoles;
	const hasChanges =
		impact.added.length > 0 ||
		impact.removed.length > 0 ||
		formData.name.trim() !== role.name ||
		formData.description !== (role.description || "");
	const saveDisabled = saving || !formData.name.trim() || !hasChanges;
	const memberCount = members.length;

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="mb-4 shrink-0 text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30 transition-all duration-300"
				onClick={() => router.push("/dashboard/admin/roles")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>

			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<div className="flex items-center gap-2">
						<h1 className="h1 capitalize sidebar-gradient-text">
							{readOnly ? role.name : "Edit role"}
						</h1>
						{role.isSystemRole ? (
							<Badge
								variant="secondary"
								className="h-5 shrink-0 w-fit  text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30 transition-all duration-300 px-1.5 py-3 text-xs font-medium leading-none"
							>
								Default Role
							</Badge>
						) : null}
					</div>
					<p className="mt-2 text-sm text-slate-600 sm:text-base">
						{role.isSystemRole
							? "Default roles are read-only. Clone this role to make a custom version you can edit."
							: readOnly
								? "You can view this role. Editing roles needs the Manage Roles permission."
								: "Update the description and permission set for this role. Toggles reflect the access users assigned to this role receive."}
					</p>
				</div>
				{canManageRoles ? (
					<Button
						type="button"
						onClick={() =>
							router.push(
								`/dashboard/admin/roles/new?cloneFrom=${encodeURIComponent(role.$id)}`,
							)
						}
						className="primary-btn shrink-0"
					>
						<Copy className="h-4 w-4" />
						Clone role
					</Button>
				) : null}
			</div>

			<div className="mt-6">
				<SegmentedToggle<DetailTab>
					value={tab}
					onChange={setTab}
					ariaLabel="Role sections"
					tabs={[
						{ value: "permissions", label: "Permissions", icon: KeyRound },
						{
							value: "members",
							label: "Members",
							icon: Users,
							count: memberCount,
						},
						{ value: "scope", label: "Scope rule", icon: ShieldCheck },
					]}
				/>
			</div>

			{tab === "permissions" ? (
				<div className="mt-8 space-y-8">
					<section className="space-y-3">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Role details
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								Name and description appear in admin lists and assignment
								pickers.
							</p>
						</div>
						<div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-end">
							<div className="space-y-2">
								<Label htmlFor="name" className="text-slate-700">
									Name {readOnly ? "" : "*"}
								</Label>
								<Input
									id="name"
									value={formData.name}
									onChange={(e) =>
										setFormData({ ...formData, name: e.target.value })
									}
									disabled={readOnly || saving}
									placeholder="Role name"
									className="border-white/40 bg-white/40 disabled:opacity-80"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="description" className="text-slate-700">
									Description
								</Label>
								<Input
									id="description"
									value={formData.description}
									onChange={(e) =>
										setFormData({
											...formData,
											description: e.target.value,
										})
									}
									disabled={readOnly || saving}
									placeholder="Short summary of what this role is for"
									className="border-white/40 bg-white/40 disabled:opacity-80"
								/>
							</div>
						</div>
					</section>

					<section className="space-y-3">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Permissions
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								Permissions control what actions users assigned to this role can
								perform. Only toggled items are granted.
							</p>
						</div>
						{readOnly ? (
							<p className="flex items-center gap-2 text-sm text-slate-600">
								<Lock className="h-4 w-4 text-slate-500" aria-hidden />
								Read-only view
							</p>
						) : null}
						<Card className="glass-card w-full">
							<div className="glass-card-cap" />
							<CardContent className="p-4 sm:p-6">
								<div className="max-h-[70vh] overflow-y-auto pr-2">
									<PermissionSelector
										permissions={permissions}
										selectedPermissions={selectedPermissions}
										onSelectionChange={setSelectedPermissions}
										disabled={readOnly || saving}
									/>
								</div>
							</CardContent>
						</Card>
					</section>

					<footer className="flex flex-col gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
						<p className="text-sm text-slate-600">{summaryPhrase}</p>
						{readOnly ? null : (
							<Button
								type="button"
								onClick={requestSave}
								disabled={saveDisabled}
								className="primary-btn w-full sm:w-auto sm:shrink-0"
							>
								<Save className="h-4 w-4" />
								{saving ? "Saving…" : "Save changes"}
							</Button>
						)}
					</footer>
				</div>
			) : tab === "members" ? (
				<section className="mt-8 space-y-3">
					<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Members
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								People in your organization who have this role. Give someone an
								end date for temporary access.
							</p>
						</div>
						{canAssignRoles ? (
							<Button
								type="button"
								onClick={() => setAddMemberOpen(true)}
								className="primary-btn shrink-0"
							>
								<UserPlus className="h-4 w-4" />
								Add member
							</Button>
						) : null}
					</div>
					<Card className="glass-card w-full">
						<div className="glass-card-cap" />
						<CardContent className="p-6">
							{memberCount === 0 ? (
								<p className="body-2 py-10 text-center text-slate-500">
									Nobody in your organization has this role yet.
								</p>
							) : (
								<CaalmDataTable className="pb-0">
									<TableHeader className="[&_tr]:border-b-0">
										<TableRow className={DATA_TABLE_HEADER_ROW}>
											<TableHead
												className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}
											>
												Member
											</TableHead>
											<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
												Access ends
											</TableHead>
											<TableHead className={DATA_TABLE_ACTIONS_HEAD}>
												<span className="sr-only">Actions</span>
											</TableHead>
										</TableRow>
									</TableHeader>
									<TableBody className="[&_tr:last-child>td]:border-b-0">
										{members.map((member) => (
											<TableRow
												key={member.userId}
												className={DATA_TABLE_BODY_ROW_BASE}
											>
												<TableCell className="py-3">
													<div className="flex items-center gap-3">
														<Avatar
															name={member.name}
															userId={member.userId}
															imageUrl={member.avatarUrl}
															size="md"
														/>
														<span className={DATA_TABLE_PRIMARY_TITLE}>
															{member.name}
														</span>
													</div>
												</TableCell>
												<TableCell className="px-3 py-3 text-sm text-slate-600">
													{member.expiresAt
														? new Date(member.expiresAt).toLocaleDateString()
														: "Permanent"}
												</TableCell>
												<TableCell className="py-3 text-right">
													{canAssignRoles ? (
														<div className="inline-flex items-center gap-1">
															<Button
																type="button"
																variant="ghost"
																size="sm"
																onClick={() => {
																	setExpiryEditFor(member);
																	setExpiryEditValue(
																		member.expiresAt
																			? member.expiresAt.slice(0, 10)
																			: "",
																	);
																}}
																className="text-slate-600 hover:text-slate-700"
																aria-label={`Change end date for ${member.name}`}
															>
																<CalendarClock className="h-4 w-4" />
																End date
															</Button>
															<Button
																type="button"
																variant="ghost"
																size="sm"
																onClick={() => setMemberToRemove(member)}
																className="text-slate-600 hover:text-slate-700"
																aria-label={`Remove ${member.name} from this role`}
															>
																<UserMinus className="h-4 w-4" />
																Remove
															</Button>
														</div>
													) : null}
												</TableCell>
											</TableRow>
										))}
									</TableBody>
								</CaalmDataTable>
							)}
						</CardContent>
					</Card>
				</section>
			) : (
				<section className="mt-8 space-y-3">
					<div>
						<h2 className="text-xl font-semibold sidebar-gradient-text">
							Scope rule
						</h2>
						<p className="mt-1 text-sm text-slate-600">
							Narrow which contracts this role can see by department,
							jurisdiction, or confidentiality level.
						</p>
					</div>
					<ScopeRuleEditor
						subjectType="role"
						subjectId={roleId}
						readOnly={!canManageRoles}
					/>
				</section>
			)}

			<ConfirmDialog
				open={confirmSaveOpen}
				onOpenChange={setConfirmSaveOpen}
				icon={<ShieldAlert className="h-5 w-5" aria-hidden />}
				confirmIcon={<Save className="h-4 w-4" aria-hidden />}
				title="Review role changes"
				description={
					<>
						Saving changes access for{" "}
						<strong>
							{memberCount} {memberCount === 1 ? "person" : "people"}
						</strong>{" "}
						with this role right away.
					</>
				}
				summaryRows={[
					{
						label: "Role",
						value: formData.name.trim() || role.name,
						lead: true,
					},
					{ label: "Members affected", value: String(memberCount) },
					{ label: "Permissions added", value: String(impact.added.length) },
					{
						label: "Permissions removed",
						value: String(impact.removed.length),
					},
				]}
				helperText={
					<div className="space-y-3">
						<PermissionChangeList
							title="Added"
							keys={impact.added}
							sensitive={impact.sensitiveAdded}
						/>
						<PermissionChangeList
							title="Removed"
							keys={impact.removed}
							sensitive={impact.sensitiveRemoved}
						/>
						{impact.newSodConflicts.length > 0 ? (
							<div className="space-y-1">
								<p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
									Separation of duties
								</p>
								{impact.newSodConflicts.map(([a, b]) => (
									<p key={`${a}|${b}`} className="text-sm text-slate-700">
										{permissionLabel(a)} and {permissionLabel(b)} should not be
										held by the same person.
									</p>
								))}
							</div>
						) : null}
					</div>
				}
				confirmLabel="Save changes"
				pendingLabel="Saving…"
				requireStepUp
				onConfirm={saveRole}
			/>

			<ConfirmDialog
				open={memberToRemove !== null}
				onOpenChange={(open) => {
					if (!open) setMemberToRemove(null);
				}}
				variant="destructive"
				icon={<UserMinus className="h-5 w-5" aria-hidden />}
				confirmIcon={<UserMinus className="h-4 w-4" aria-hidden />}
				title="Remove member"
				description={
					memberToRemove
						? `${memberToRemove.name} will lose the access this role gives them.`
						: "This person will lose the access this role gives them."
				}
				summaryRows={[
					{ label: "Role", value: role.name, lead: true },
					...(memberToRemove
						? [{ label: "Member", value: memberToRemove.name }]
						: []),
				]}
				confirmLabel="Remove member"
				pendingLabel="Removing…"
				onConfirm={async () => {
					if (memberToRemove) await removeMember(memberToRemove);
					setMemberToRemove(null);
				}}
			/>

			<AppDialog
				open={addMemberOpen}
				onOpenChange={(open) => {
					setAddMemberOpen(open);
					if (!open) {
						setAddMemberUser(null);
						setAddMemberExpiry("");
					}
				}}
				icon={<UserPlus className="h-5 w-5" aria-hidden />}
				title="Add member"
				description={`Give someone the "${role.name}" role, optionally until a set date.`}
				size="form"
				pending={addingMember}
				footer={
					<>
						<Button
							type="button"
							variant="ghost"
							disabled={addingMember}
							onClick={() => setAddMemberOpen(false)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={addingMember || !addMemberUser}
							onClick={addMember}
							className="primary-btn px-3 sm:px-4"
						>
							<UserPlus className="h-4 w-4" />
							{addingMember ? "Adding…" : "Add member"}
						</Button>
					</>
				}
			>
				<div className="space-y-4">
					<div className="space-y-2">
						<Label className="text-slate-700">Person</Label>
						<UserSearchPicker
							selected={addMemberUser}
							onSelect={setAddMemberUser}
							excludeUserIds={members.map((m) => m.userId)}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="add-member-expiry" className="text-slate-700">
							Access ends (optional)
						</Label>
						<CaalmDatePicker
							id="add-member-expiry"
							value={addMemberExpiry}
							onChange={setAddMemberExpiry}
							disablePast
							placeholder="Permanent"
						/>
						<p className="text-xs text-slate-500">
							Leave blank for permanent access. Access is automatically removed
							after this date.
						</p>
					</div>
				</div>
			</AppDialog>

			<AppDialog
				open={expiryEditFor !== null}
				onOpenChange={(open) => {
					if (!open) setExpiryEditFor(null);
				}}
				icon={<CalendarClock className="h-5 w-5" aria-hidden />}
				title="Change end date"
				description={
					expiryEditFor
						? `When ${expiryEditFor.name}'s access to "${role.name}" ends.`
						: undefined
				}
				size="form"
				pending={savingExpiry}
				footer={
					<>
						<Button
							type="button"
							variant="ghost"
							disabled={savingExpiry}
							onClick={() => setExpiryEditFor(null)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={savingExpiry}
							onClick={saveMemberExpiry}
							className="primary-btn px-3 sm:px-4"
						>
							<Save className="h-4 w-4" />
							{savingExpiry ? "Saving…" : "Save"}
						</Button>
					</>
				}
			>
				<div className="space-y-2">
					<Label htmlFor="edit-member-expiry" className="text-slate-700">
						Access ends
					</Label>
					<CaalmDatePicker
						id="edit-member-expiry"
						value={expiryEditValue}
						onChange={setExpiryEditValue}
						disablePast
						placeholder="Permanent"
					/>
					<p className="text-xs text-slate-500">
						Clear the date and save for permanent access.
					</p>
				</div>
			</AppDialog>
		</div>
	);
};

export default RoleDetail;
