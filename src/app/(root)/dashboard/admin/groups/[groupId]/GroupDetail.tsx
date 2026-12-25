"use client";

import {
	ArrowLeft,
	Info,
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
import { TaskAssigneeFilter } from "@/components/tasks/TaskAssigneeFilter";
import type { TaskPerson } from "@/components/tasks/task-ui";
import { AppDialog } from "@/components/ui/app-dialog";
import Avatar from "@/components/ui/avatar";
import { BulkActionDock } from "@/components/ui/bulk-action-dock";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	CaalmDataTableSkeleton,
	DATA_TABLE_ACTIONS_HEAD,
	DATA_TABLE_BODY_ROW_BASE,
	DATA_TABLE_CELL,
	DATA_TABLE_CELL_FIRST,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_SUBTEXT,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { CaalmDatePicker } from "@/components/ui/caalm-date-picker";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Label } from "@/components/ui/label";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Skeleton } from "@/components/ui/skeleton";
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
import {
	type ContractClassification,
	describeScopeRule,
	isEmptyScopeRule,
	scopeClassificationLabel,
} from "@/lib/rbac/scope-rule-logic";
import { cn, resolveAvatarDisplayUrl } from "@/lib/utils";

interface MemberContractScope {
	seesContracts: boolean;
	restricted: boolean;
	departments: string[];
	jurisdictions: string[];
	excludedClassifications: ContractClassification[];
	note: string;
}

interface GroupScopeRule {
	departments: string[];
	jurisdictions: string[];
	excludedClassifications: ContractClassification[];
}

interface GroupMember {
	userId: string;
	name: string;
	avatarUrl?: string;
	jobTitle?: string | null;
	department?: string | null;
	expiresAt: string | null;
	active: boolean;
	source: string;
	contractScope?: MemberContractScope | null;
}

interface GroupRoleRow {
	$id: string;
	name: string;
	isSystemRole: boolean;
}

type DetailTab = "members" | "roles" | "scope";

const SELECTED_ROW_CLASS =
	"bg-blue/10 hover:bg-blue/10 shadow-none [&>td:first-child]:relative [&>td:first-child]:before:absolute [&>td:first-child]:before:inset-y-0 [&>td:first-child]:before:left-0 [&>td:first-child]:before:w-0.5 [&>td:first-child]:before:bg-navy-blue";

const CHIP_BASE =
	"inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs";

function asStringList(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function parseGroupScopeRule(raw: unknown): GroupScopeRule | null {
	if (!raw || typeof raw !== "object") return null;
	const rule = raw as {
		departments?: unknown;
		jurisdictions?: unknown;
		excludedClassifications?: unknown;
	};
	return {
		departments: asStringList(rule.departments),
		jurisdictions: asStringList(rule.jurisdictions),
		excludedClassifications: asStringList(
			rule.excludedClassifications,
		) as ContractClassification[],
	};
}

function memberSubtitle(member: GroupMember): string | null {
	const parts = [member.jobTitle, member.department]
		.map((part) => part?.trim())
		.filter((part): part is string => Boolean(part));
	return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * Date-only membership ends are stored as UTC midnight. Read that calendar
 * day so US timezones do not show the previous local date.
 */
function membershipCalendarDate(expiresAt: string): Date | null {
	const end = new Date(expiresAt);
	if (Number.isNaN(end.getTime())) return null;
	const utcMidnight =
		end.getUTCHours() === 0 &&
		end.getUTCMinutes() === 0 &&
		end.getUTCSeconds() === 0 &&
		end.getUTCMilliseconds() === 0;
	if (utcMidnight) {
		return new Date(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
	}
	return new Date(end.getFullYear(), end.getMonth(), end.getDate());
}

function formatMembershipDate(expiresAt: string): string {
	const date = membershipCalendarDate(expiresAt);
	return date ? date.toLocaleDateString() : expiresAt;
}

/** Calendar days from today until the membership end date. */
function calendarDaysUntil(expiresAt: string, now = new Date()): number | null {
	const end = membershipCalendarDate(expiresAt);
	if (!end) return null;
	const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
	const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	return Math.round((endDay - today) / (24 * 60 * 60 * 1000));
}

function MembershipEndChip({
	expiresAt,
	active,
}: {
	expiresAt: string | null;
	active: boolean;
}) {
	if (!expiresAt) return null;
	if (!active) {
		return (
			<span className={`${CHIP_BASE} border-red/20 bg-red/10 text-red`}>
				Expired
			</span>
		);
	}
	const days = calendarDaysUntil(expiresAt);
	if (days === null || days < 0) {
		return (
			<span className={`${CHIP_BASE} border-red/20 bg-red/10 text-red`}>
				Expired
			</span>
		);
	}
	return (
		<span className={`${CHIP_BASE} border-orange/20 bg-orange/10 text-orange`}>
			{days === 1 ? "Ends in 1 day" : `Ends in ${days} days`}
		</span>
	);
}

function rolesLostLabel(roles: GroupRoleRow[]): string {
	if (roles.length === 0) return "None";
	return roles.map((role) => role.name).join(", ");
}

function MemberScopeCell({
	scope,
}: {
	scope: MemberContractScope | null | undefined;
}) {
	if (!scope) {
		return <span className="text-sm text-slate-600">—</span>;
	}
	if (!scope.seesContracts) {
		return (
			<div>
				<span className="caalm-pill border-slate-300 bg-slate-100 text-slate-600">
					No contract access
				</span>
				<p className="mt-1 text-xs text-slate-500">{scope.note}</p>
			</div>
		);
	}
	if (!scope.restricted) {
		return (
			<div>
				<span className="caalm-pill border-green/20 bg-green/10 text-green">
					Unrestricted
				</span>
				<p className="mt-1 text-xs text-slate-500">{scope.note}</p>
			</div>
		);
	}
	const pills = [
		...(scope.departments.length > 0 ? scope.departments : ["Any department"]),
		...(scope.jurisdictions.length > 0
			? scope.jurisdictions
			: ["Any jurisdiction"]),
		...scope.excludedClassifications.map(
			(level) => `Hide ${scopeClassificationLabel(level)}`,
		),
	];
	return (
		<div>
			<ul className="flex flex-wrap gap-1.5">
				{pills.map((value) => (
					<li key={value}>
						<span className="caalm-pill border-blue/20 bg-blue/10 text-blue">
							{value}
						</span>
					</li>
				))}
			</ul>
			<p className="mt-1 text-xs text-slate-500">{scope.note}</p>
		</div>
	);
}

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
	const [addMemberIds, setAddMemberIds] = useState("");
	const [addMemberExpiry, setAddMemberExpiry] = useState("");
	const [addingMember, setAddingMember] = useState(false);
	const [directoryPeople, setDirectoryPeople] = useState<TaskPerson[]>([]);
	const [directoryLoading, setDirectoryLoading] = useState(false);
	const [pendingRemoval, setPendingRemoval] = useState<GroupMember[]>([]);
	const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
	const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(
		new Set(),
	);
	const [hasScopeRule, setHasScopeRule] = useState(false);
	const [scopeRule, setScopeRule] = useState<GroupScopeRule | null>(null);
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

	const load = useCallback(
		async (quiet = false) => {
			if (!quiet) setLoading(true);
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
					const nextScopeRule = parseGroupScopeRule(groupData.data.scopeRule);
					setScopeRule(nextScopeRule);
					setHasScopeRule(
						Boolean(nextScopeRule && !isEmptyScopeRule(nextScopeRule)),
					);
					setSelectedRoleIds(
						new Set(
							(groupData.data.roles || []).map((r: GroupRoleRow) => r.$id),
						),
					);
					setSelectedMemberIds((prev) => {
						const remaining = new Set(
							(groupData.data.members || []).map((m: GroupMember) => m.userId),
						);
						return new Set([...prev].filter((id) => remaining.has(id)));
					});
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
				if (!quiet) setLoading(false);
			}
		},
		[groupId, orgId, orgHeaders, toast],
	);

	useEffect(() => {
		void load();
	}, [load]);

	useEffect(() => {
		if (!addMemberOpen) return;
		let cancelled = false;
		setDirectoryLoading(true);
		fetch("/api/users/directory", { headers: orgHeaders })
			.then(async (res) => {
				const body = await res.json().catch(() => []);
				if (!res.ok) {
					throw new Error(
						typeof body?.error === "string"
							? body.error
							: "Could not load people.",
					);
				}
				return Array.isArray(body) ? body : [];
			})
			.then(
				(
					users: Array<{
						$id?: string;
						fullName?: string;
						email?: string;
						department?: string;
						division?: string | null;
						avatar?: string | null;
					}>,
				) => {
					if (cancelled) return;
					setDirectoryPeople(
						users
							.filter((u) => Boolean(u.$id))
							.map((u) => {
								const department = u.department || "Other";
								const division = u.division || null;
								return {
									id: String(u.$id),
									name: u.fullName || u.email || "User",
									imageUrl: resolveAvatarDisplayUrl({ avatar: u.avatar }),
									subtitle:
										[department, division].filter(Boolean).join(" · ") || null,
									department,
									division,
									email: u.email || null,
								};
							}),
					);
				},
			)
			.catch((error) => {
				if (cancelled) return;
				setDirectoryPeople([]);
				toast({
					title: "Error",
					description: toUserFacingErrorMessage(
						error,
						"Could not load people.",
					),
					variant: "destructive",
				});
			})
			.finally(() => {
				if (!cancelled) setDirectoryLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [addMemberOpen, orgHeaders, toast]);

	const addMember = async () => {
		const userIds = addMemberIds
			.split(",")
			.map((id) => id.trim())
			.filter(Boolean);
		if (userIds.length === 0) return;
		if (!(await ensureStepUp())) return;
		setAddingMember(true);
		try {
			const response = await fetch(`/api/admin/groups/${groupId}/members`, {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({
					userIds,
					expiresAt: addMemberExpiry || null,
				}),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to add member");
			}
			const names = userIds
				.map(
					(id) =>
						addablePeople.find((person) => person.id === id)?.name || "Someone",
				)
				.filter(Boolean);
			toast({
				title: userIds.length === 1 ? "Member added" : "Members added",
				description:
					userIds.length === 1
						? `${names[0]} is now in ${groupName}`
						: `${userIds.length} people are now in ${groupName}`,
			});
			setAddMemberOpen(false);
			setAddMemberIds("");
			setAddMemberExpiry("");
			void load(true);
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

	const removeMembers = async (toRemove: GroupMember[]) => {
		const userIds = toRemove.map((member) => member.userId);
		const response = await fetch(`/api/admin/groups/${groupId}/members`, {
			method: "DELETE",
			headers: { "Content-Type": "application/json", ...orgHeaders },
			body: JSON.stringify(
				userIds.length === 1 ? { userId: userIds[0] } : { userIds },
			),
		});
		const data = await response.json();
		if (!data.success) {
			throw new Error(data.error || "Failed to remove member");
		}
		setMembers((prev) => prev.filter((m) => !userIds.includes(m.userId)));
		setSelectedMemberIds((prev) => {
			const next = new Set(prev);
			for (const id of userIds) next.delete(id);
			return next;
		});
		toast({
			title: userIds.length === 1 ? "Member removed" : "Members removed",
			description:
				userIds.length === 1
					? `${toRemove[0]?.name} is no longer in ${groupName}`
					: `${userIds.length} people are no longer in ${groupName}`,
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
			void load(true);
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

	const addablePeople = useMemo(() => {
		const taken = new Set(members.map((m) => m.userId));
		return directoryPeople.filter((person) => !taken.has(person.id));
	}, [directoryPeople, members]);

	const selectedAddMemberIds = useMemo(
		() =>
			addMemberIds
				.split(",")
				.map((id) => id.trim())
				.filter(Boolean),
		[addMemberIds],
	);

	const allMembersSelected =
		members.length > 0 &&
		members.every((member) => selectedMemberIds.has(member.userId));
	const someMembersSelected =
		members.some((member) => selectedMemberIds.has(member.userId)) &&
		!allMembersSelected;

	const selectedMembers = useMemo(
		() => members.filter((member) => selectedMemberIds.has(member.userId)),
		[members, selectedMemberIds],
	);

	const grantedRoleLabel = useMemo(() => {
		if (grantedRoles.length === 0) return "—";
		return grantedRoles.map((role) => role.name).join(", ");
	}, [grantedRoles]);

	const removalCount = pendingRemoval.length;
	const removalIsBulk = removalCount > 1;
	const removalNames = pendingRemoval.map((member) => member.name);

	if (loading) {
		return (
			<div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8 xl:px-12">
				<Skeleton className="h-8 w-20" />
				<Skeleton className="h-9 w-56" />
				<Skeleton className="h-10 w-full max-w-xl" />
				<GlassCardSkeleton title={false} subtitle={false}>
					<CaalmDataTableSkeleton columns={5} rows={6} />
				</GlassCardSkeleton>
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

			<h1 className="h1 sidebar-gradient-text">{groupName}</h1>
			<p className="mt-2 text-sm text-slate-600 sm:text-base">
				Members get every role this group grants, union with their own direct
				roles.
			</p>

			<div className="mt-6">
				<SegmentedToggle<DetailTab>
					value={tab}
					onChange={(next) => {
						setTab(next);
						if (next !== "members") setSelectedMemberIds(new Set());
						if (next === "members") void load(true);
					}}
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
							{hasScopeRule && scopeRule ? (
								<div className="mb-4 flex items-start gap-2 rounded-lg border border-blue/30 bg-blue/10 p-3 text-sm text-slate-700">
									<Info
										className="mt-0.5 h-4 w-4 shrink-0 text-navy-blue"
										aria-hidden
									/>
									<p>
										{describeScopeRule("group", scopeRule)} A person is limited
										only when every contract path they have is ruled.
									</p>
								</div>
							) : null}
							{members.length === 0 ? (
								<p className="body-2 py-10 text-center text-slate-500">
									Nobody is in this group yet.
								</p>
							) : (
								<CaalmDataTable className="pb-0">
									<TableHeader className="[&_tr]:border-b-0">
										<TableRow className={DATA_TABLE_HEADER_ROW}>
											{canManage ? (
												<TableHead
													className={cn(
														DATA_TABLE_HEADER_CELL,
														"w-10 pl-4 pr-2",
													)}
												>
													<Checkbox
														checked={
															allMembersSelected
																? true
																: someMembersSelected
																	? "indeterminate"
																	: false
														}
														onCheckedChange={(checked) => {
															setSelectedMemberIds(
																checked === true
																	? new Set(
																			members.map((member) => member.userId),
																		)
																	: new Set(),
															);
														}}
														aria-label="Select all members"
														className="cursor-pointer"
													/>
												</TableHead>
											) : null}
											<TableHead
												className={cn(
													DATA_TABLE_HEADER_CELL,
													canManage ? "px-3" : "pl-4 pr-3",
												)}
											>
												Member
											</TableHead>
											<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
												Role
											</TableHead>
											<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
												Contract scope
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
										{members.map((member) => {
											const selected = selectedMemberIds.has(member.userId);
											const subtitle = memberSubtitle(member);
											return (
												<TableRow
													key={member.userId}
													className={cn(
														DATA_TABLE_BODY_ROW_BASE,
														selected && SELECTED_ROW_CLASS,
													)}
												>
													{canManage ? (
														<TableCell
															className={cn(DATA_TABLE_CELL_FIRST, "w-10")}
														>
															<Checkbox
																checked={selected}
																onCheckedChange={(checked) => {
																	setSelectedMemberIds((prev) => {
																		const next = new Set(prev);
																		if (checked === true) {
																			next.add(member.userId);
																		} else {
																			next.delete(member.userId);
																		}
																		return next;
																	});
																}}
																aria-label={`Select ${member.name}`}
																className="cursor-pointer"
															/>
														</TableCell>
													) : null}
													<TableCell
														className={cn(
															DATA_TABLE_CELL,
															!canManage && "pl-4",
														)}
													>
														<div className="flex items-center gap-3">
															<Avatar
																name={member.name}
																userId={member.userId}
																imageUrl={member.avatarUrl}
																size="md"
															/>
															<div className="min-w-0">
																<p className={DATA_TABLE_PRIMARY_TITLE}>
																	{member.name}
																</p>
																{subtitle ? (
																	<p className={DATA_TABLE_PRIMARY_SUBTEXT}>
																		{subtitle}
																	</p>
																) : null}
															</div>
														</div>
													</TableCell>
													<TableCell
														className={cn(
															DATA_TABLE_CELL,
															"text-sm text-slate-600",
														)}
													>
														{grantedRoleLabel}
													</TableCell>
													<TableCell
														className={cn(
															DATA_TABLE_CELL,
															"text-sm text-slate-600",
														)}
													>
														<MemberScopeCell scope={member.contractScope} />
													</TableCell>
													<TableCell
														className={cn(
															DATA_TABLE_CELL,
															"text-sm text-slate-600",
														)}
													>
														<div className="flex flex-wrap items-center gap-2">
															{member.expiresAt ? (
																<>
																	<span>
																		{formatMembershipDate(member.expiresAt)}
																	</span>
																	<MembershipEndChip
																		expiresAt={member.expiresAt}
																		active={member.active}
																	/>
																</>
															) : (
																<span className="caalm-pill whitespace-nowrap border-slate-400 bg-gray-300/20 text-slate-500">
																	Permanent
																</span>
															)}
														</div>
													</TableCell>
													<TableCell className="py-3 text-right">
														{canManage ? (
															<Button
																type="button"
																variant="ghost"
																size="sm"
																onClick={() => {
																	setPendingRemoval([member]);
																	setRemoveDialogOpen(true);
																}}
																className="text-slate-600 hover:text-slate-700"
																aria-label={`Remove ${member.name} from this group`}
															>
																<UserMinus className="h-4 w-4" />
																Remove
															</Button>
														) : null}
													</TableCell>
												</TableRow>
											);
										})}
									</TableBody>
								</CaalmDataTable>
							)}
						</CardContent>
					</Card>
					{canManage ? (
						<BulkActionDock
							count={selectedMemberIds.size}
							noun="member"
							onClear={() => setSelectedMemberIds(new Set())}
						>
							<Button
								type="button"
								size="sm"
								className="delete-btn h-8 px-3 sm:px-4"
								onClick={() => {
									setPendingRemoval(selectedMembers);
									setRemoveDialogOpen(true);
								}}
							>
								<UserMinus className="h-4 w-4" />
								Remove
							</Button>
						</BulkActionDock>
					) : null}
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
								<PendingActionLabel
									pending={savingRoles}
									idleIcon={Save}
									idleLabel="Save roles"
									pendingLabel="Saving…"
								/>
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
						setAddMemberIds("");
						setAddMemberExpiry("");
					}
				}}
				icon={<UserPlus className="h-5 w-5" aria-hidden />}
				title="Add member"
				description={`Add one or more people to ${groupName}, optionally until a set date.`}
				size="form"
				pending={addingMember}
				footer={
					<>
						<Button
							type="button"
							variant="ghost"
							disabled={addingMember}
							onClick={() => setAddMemberOpen(false)}
							className={DIALOG_CANCEL_BTN_CLASS}
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={addingMember || selectedAddMemberIds.length === 0}
							onClick={addMember}
							className="primary-btn px-3 sm:px-4"
						>
							<PendingActionLabel
								pending={addingMember}
								idleIcon={UserPlus}
								idleLabel={
									selectedAddMemberIds.length > 1 ? "Add members" : "Add member"
								}
								pendingLabel="Adding…"
							/>
						</Button>
					</>
				}
			>
				<div className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor="add-group-member-person" className="text-slate-700">
							Person
						</Label>
						<TaskAssigneeFilter
							id="add-group-member-person"
							mode="multi"
							variant="field"
							value={addMemberIds}
							people={addablePeople}
							disabled={addingMember || directoryLoading}
							ariaLabel="Person"
							triggerLabel={directoryLoading ? "Loading people…" : undefined}
							onChange={setAddMemberIds}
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
				open={removeDialogOpen}
				onOpenChange={setRemoveDialogOpen}
				variant="destructive"
				icon={<UserMinus className="h-5 w-5" aria-hidden />}
				confirmIcon={<UserMinus className="h-4 w-4" aria-hidden />}
				title={removalIsBulk ? "Remove members" : "Remove member"}
				description={
					removalIsBulk
						? `${removalCount} people will lose the roles ${groupName} grants. They keep roles assigned to them directly, and they stay in the organization.`
						: `${removalNames[0] || "This person"} will lose the roles ${groupName} grants. They keep roles assigned to them directly, and they stay in the organization.`
				}
				summaryRows={[
					{ label: "Group", value: groupName, lead: true },
					{
						label: removalIsBulk ? "Members" : "Member",
						value: removalIsBulk
							? `${removalCount} selected`
							: removalNames[0] || "—",
					},
					{ label: "Roles lost", value: rolesLostLabel(grantedRoles) },
					{
						label: "Scope rule",
						value: hasScopeRule
							? "They lose this group's contract limits"
							: "None on this group",
					},
				]}
				helperText={
					hasScopeRule
						? "They also lose any contract access that only this group's roles and scope rule allowed."
						: "They also lose any contract access that only this group's roles allowed."
				}
				confirmLabel={removalIsBulk ? "Remove members" : "Remove member"}
				pendingLabel="Removing…"
				onConfirm={async () => {
					try {
						if (pendingRemoval.length > 0) {
							await removeMembers(pendingRemoval);
						}
						setPendingRemoval([]);
						setRemoveDialogOpen(false);
					} catch (error) {
						void load(true);
						throw error;
					}
				}}
			/>
		</div>
	);
};

export default GroupDetail;
