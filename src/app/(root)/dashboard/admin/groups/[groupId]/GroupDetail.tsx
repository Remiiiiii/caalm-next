"use client";

import {
	ArrowLeft,
	CalendarClock,
	KeyRound,
	Save,
	ShieldCheck,
	UserMinus,
	UserPlus,
	Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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

interface GroupMember {
	userId: string;
	name: string;
	avatarUrl?: string;
	expiresAt: string | null;
	active: boolean;
	source: string;
}

interface GroupRoleRow {
	$id: string;
	name: string;
	isSystemRole: boolean;
}

type DetailTab = "members" | "roles" | "scope";

const GroupDetail = ({ groupId }: { groupId: string }) => {
	const [loading, setLoading] = useState(true);
	const [tab, setTab] = useState<DetailTab>("members");
	const [groupName, setGroupName] = useState("");
	const [members, setMembers] = useState<GroupMember[]>([]);
	const [grantedRoles, setGrantedRoles] = useState<GroupRoleRow[]>([]);
	const [allRoles, setAllRoles] = useState<GroupRoleRow[]>([]);
	const [selectedRoleIds, setSelectedRoleIds] = useState<Set<string>>(
		new Set(),
	);
	const [savingRoles, setSavingRoles] = useState(false);
	const [addMemberOpen, setAddMemberOpen] = useState(false);
	const [addMemberUser, setAddMemberUser] = useState<PickableUser | null>(null);
	const [addMemberExpiry, setAddMemberExpiry] = useState("");
	const [addingMember, setAddingMember] = useState(false);
	const [memberToRemove, setMemberToRemove] = useState<GroupMember | null>(
		null,
	);
	const { toast } = useToast();
	const router = useRouter();
	const { orgId } = useOrganization();
	const { permissions } = usePermissions();
	const { ensureStepUp } = useStepUp();

	const canManage = permissions.includes(PERMISSIONS.ROLES.MANAGE);
	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const [groupRes, rolesRes] = await Promise.all([
				fetch(`/api/admin/groups/${groupId}`, { headers: orgHeaders }),
				fetch(`/api/admin/roles?orgId=${orgId || ""}`),
			]);
			const groupData = await groupRes.json();
			const rolesData = await rolesRes.json();
			if (groupData.success) {
				setGroupName(groupData.data.group.name);
				setMembers(groupData.data.members || []);
				setGrantedRoles(groupData.data.roles || []);
				setSelectedRoleIds(
					new Set((groupData.data.roles || []).map((r: GroupRoleRow) => r.$id)),
				);
			} else {
				toast({
					title: "Error",
					description: groupData.error || "Failed to load group",
					variant: "destructive",
				});
			}
			if (rolesData.success) {
				setAllRoles(rolesData.data || []);
			}
		} finally {
			setLoading(false);
		}
	}, [groupId, orgId, orgHeaders, toast]);

	useEffect(() => {
		void load();
	}, [load]);

	const addMember = async () => {
		if (!addMemberUser) return;
		if (!(await ensureStepUp())) return;
		setAddingMember(true);
		try {
			const response = await fetch(`/api/admin/groups/${groupId}/members`, {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({
					userIds: [addMemberUser.$id],
					expiresAt: addMemberExpiry || null,
				}),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to add member");
			}
			toast({
				title: "Member added",
				description: `${addMemberUser.fullName} is now in ${groupName}`,
			});
			setAddMemberOpen(false);
			setAddMemberUser(null);
			setAddMemberExpiry("");
			void load();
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

	const removeMember = async (member: GroupMember) => {
		const response = await fetch(`/api/admin/groups/${groupId}/members`, {
			method: "DELETE",
			headers: { "Content-Type": "application/json", ...orgHeaders },
			body: JSON.stringify({ userId: member.userId }),
		});
		const data = await response.json();
		if (!data.success) {
			throw new Error(data.error || "Failed to remove member");
		}
		setMembers((prev) => prev.filter((m) => m.userId !== member.userId));
		toast({
			title: "Member removed",
			description: `${member.name} is no longer in ${groupName}`,
		});
	};

	const saveRoles = async () => {
		if (!(await ensureStepUp())) return;
		setSavingRoles(true);
		try {
			const response = await fetch(`/api/admin/groups/${groupId}/roles`, {
				method: "PUT",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({ roleIds: [...selectedRoleIds] }),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to update roles");
			}
			toast({ title: "Saved", description: "Group roles updated" });
			void load();
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setSavingRoles(false);
		}
	};

	const rolesChanged = useMemo(() => {
		const before = new Set(grantedRoles.map((r) => r.$id));
		if (before.size !== selectedRoleIds.size) return true;
		for (const id of selectedRoleIds) if (!before.has(id)) return true;
		return false;
	}, [grantedRoles, selectedRoleIds]);

	if (loading) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<LoadingSpinner
					size="lg"
					label="Loading group…"
					className="min-h-[240px] !p-0 py-16"
				/>
			</div>
		);
	}

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="mb-4 shrink-0 text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30 transition-all duration-300"
				onClick={() => router.push("/dashboard/admin/groups")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>

			<h1 className="h1 capitalize sidebar-gradient-text">{groupName}</h1>
			<p className="mt-2 text-sm text-slate-600 sm:text-base">
				Members get every role this group grants, union with their own direct
				roles.
			</p>

			<div className="mt-6">
				<SegmentedToggle<DetailTab>
					value={tab}
					onChange={setTab}
					ariaLabel="Group sections"
					tabs={[
						{
							value: "members",
							label: "Members",
							icon: Users,
							count: members.length,
						},
						{
							value: "roles",
							label: "Roles",
							icon: KeyRound,
							count: grantedRoles.length,
						},
						{ value: "scope", label: "Scope rule", icon: ShieldCheck },
					]}
				/>
			</div>

			{tab === "members" ? (
				<section className="mt-8 space-y-3">
					<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Members
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								People in this group. Give someone an end date for temporary
								membership.
							</p>
						</div>
						{canManage ? (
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
							{members.length === 0 ? (
								<p className="body-2 py-10 text-center text-slate-500">
									Nobody is in this group yet.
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
												Membership ends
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
														{!member.active ? (
															<Badge variant="secondary" className="text-xs">
																Expired
															</Badge>
														) : null}
													</div>
												</TableCell>
												<TableCell className="px-3 py-3 text-sm text-slate-600">
													{member.expiresAt
														? new Date(member.expiresAt).toLocaleDateString()
														: "Permanent"}
												</TableCell>
												<TableCell className="py-3 text-right">
													{canManage ? (
														<Button
															type="button"
															variant="ghost"
															size="sm"
															onClick={() => setMemberToRemove(member)}
															className="text-slate-600 hover:text-slate-700"
															aria-label={`Remove ${member.name} from this group`}
														>
															<UserMinus className="h-4 w-4" />
															Remove
														</Button>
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
			) : tab === "roles" ? (
				<section className="mt-8 space-y-3">
					<div>
						<h2 className="text-xl font-semibold sidebar-gradient-text">
							Roles granted
						</h2>
						<p className="mt-1 text-sm text-slate-600">
							Every member of this group receives these roles, alongside any
							roles assigned to them directly.
						</p>
					</div>
					<Card className="glass-card w-full">
						<div className="glass-card-cap" />
						<CardContent className="space-y-3 p-6">
							{allRoles.length === 0 ? (
								<p className="body-2 py-6 text-center text-slate-500">
									No roles available.
								</p>
							) : (
								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
									{allRoles.map((role) => (
										<label
											key={role.$id}
											className="flex items-center gap-2 rounded-lg border border-white/40 bg-white/30 px-3 py-2 text-sm text-slate-700"
										>
											<Checkbox
												checked={selectedRoleIds.has(role.$id)}
												disabled={!canManage || savingRoles}
												onCheckedChange={(checked) => {
													setSelectedRoleIds((prev) => {
														const next = new Set(prev);
														if (checked) next.add(role.$id);
														else next.delete(role.$id);
														return next;
													});
												}}
											/>
											{role.name}
										</label>
									))}
								</div>
							)}
						</CardContent>
					</Card>
					{canManage ? (
						<div className="flex justify-end">
							<Button
								type="button"
								onClick={saveRoles}
								disabled={savingRoles || !rolesChanged}
								className="primary-btn shrink-0"
							>
								<Save className="h-4 w-4" />
								{savingRoles ? "Saving…" : "Save roles"}
							</Button>
						</div>
					) : null}
				</section>
			) : (
				<section className="mt-8 space-y-3">
					<div>
						<h2 className="text-xl font-semibold sidebar-gradient-text">
							Scope rule
						</h2>
						<p className="mt-1 text-sm text-slate-600">
							Narrow which contracts this group's roles can see by department,
							jurisdiction, or confidentiality level.
						</p>
					</div>
					<ScopeRuleEditor
						subjectType="group"
						subjectId={groupId}
						readOnly={!canManage}
					/>
				</section>
			)}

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
				description={`Add someone to ${groupName}, optionally until a set date.`}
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
						<Label htmlFor="add-group-member-expiry" className="text-slate-700">
							Membership ends (optional)
						</Label>
						<CaalmDatePicker
							id="add-group-member-expiry"
							value={addMemberExpiry}
							onChange={setAddMemberExpiry}
							disablePast
							placeholder="Permanent"
						/>
					</div>
				</div>
			</AppDialog>

			<ConfirmDialog
				open={memberToRemove !== null}
				onOpenChange={(open) => {
					if (!open) setMemberToRemove(null);
				}}
				variant="destructive"
				icon={<CalendarClock className="h-5 w-5" aria-hidden />}
				confirmIcon={<UserMinus className="h-4 w-4" aria-hidden />}
				title="Remove member"
				description={
					memberToRemove
						? `${memberToRemove.name} will lose the access this group gives them.`
						: "This person will lose the access this group gives them."
				}
				confirmLabel="Remove member"
				pendingLabel="Removing…"
				onConfirm={async () => {
					if (memberToRemove) await removeMember(memberToRemove);
					setMemberToRemove(null);
				}}
			/>
		</div>
	);
};

export default GroupDetail;
