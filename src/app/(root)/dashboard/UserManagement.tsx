"use client";

import {
	ArrowUpDown,
	ChevronDown,
	ChevronsUpDown,
	Filter,
	TriangleAlert,
} from "lucide-react";
import Image from "next/image";
import { LoadError } from "@/components/LoadError";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ASSIGN_SIZE } from "@/components/tasks/TaskAssigneePicker";
import Avatar from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	DATA_TABLE_ACTIONS_HEAD,
	DATA_TABLE_ACTIONS_TRIGGER,
	DATA_TABLE_BODY_ROW_BASE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_SUBTEXT,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
	AppDropdownMenuTrigger,
	DropdownMenu,
} from "@/components/ui/dropdown-menu";
import { PageIndex } from "@/components/ui/page-index";
import { SearchField } from "@/components/ui/search-field";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { UserAssignmentGraph } from "@/components/users/UserAssignmentGraph";
import {
	type UserActionKind,
	UserManagementActionDialogs,
} from "@/components/users/UserManagementActionDialogs";
import { EffectivePermissionsDialog } from "@/components/users/EffectivePermissionsDialog";
import { UserManagementRowActions } from "@/components/users/UserManagementRowActions";
import {
	UserManagementBulkBar,
	UserManagementFilterMenu,
	UserManagementSortMenu,
} from "@/components/users/UserManagementTableMenus";
import {
	type GraphLineage,
	USER_MANAGEMENT_VIEW_STORAGE_KEY,
	UserManagementLineageToggle,
	UserManagementViewToggle,
	type UserManagementViewType,
} from "@/components/users/UserManagementViewToggle";
import { PERMISSIONS } from "@/constants/permissions";
import { useAuth } from "@/contexts/AuthContext";
import {
	setViewAsClientHint,
	useImpersonation,
} from "@/contexts/ImpersonationContext";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/usePermissions";
import { useRealtime } from "@/hooks/useRealtime";
import { type UserManagementUser, useUsers } from "@/hooks/useUsers";
import { appwriteConfig } from "@/lib/appwrite/config";
import { isSameUserIdentity } from "@/lib/impersonation/policy";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import {
	formatUserDateTimeLabel,
	hasAssignedRole,
	pageSlice,
	USER_MANAGEMENT_PAGE_SIZE,
	USER_ROLE_BADGE_SHAPE,
	userRoleBadgeClass,
} from "@/lib/users/user-management-display";
import { cn, resolveAvatarDisplayUrl } from "@/lib/utils";

type DateRangeFilter = "all" | "today" | "last7days" | "last30days";

type SortKey =
	| "fullName"
	| "email"
	| "roleName"
	| "assignedByName"
	| "assignedDate"
	| "lastActiveAt";

type SortDirection = "asc" | "desc";

function UsersNotFoundState({
	message,
	action,
}: {
	message: string;
	action?: ReactNode;
}) {
	return (
		<div className="flex flex-col items-center justify-center text-center py-12 px-4">
			<Image
				src="/assets/icons/no-data.svg"
				alt={message}
				width={250}
				height={250}
				className="mx-auto mb-4"
			/>
			<p className="body-1 text-slate-700">{message}</p>
			{action}
		</div>
	);
}

const UserManagement = () => {
	const { toast } = useToast();
	const { user: actor } = useAuth();
	const { ensureStepUp } = useStepUp();
	const { isImpersonating, readOnly } = useImpersonation();
	const { permissions } = usePermissions();
	const canManageUsers =
		permissions.includes(PERMISSIONS.USERS.EDIT) && !readOnly;
	const canDeactivateUsers =
		permissions.includes(PERMISSIONS.USERS.DEACTIVATE) && !readOnly;
	const canViewUsers = permissions.includes(PERMISSIONS.USERS.VIEW);
	const canAssignRoles =
		permissions.includes(PERMISSIONS.USERS.ASSIGN_ROLES) && !readOnly;
	const canImpersonate =
		permissions.includes(PERMISSIONS.USERS.IMPERSONATE) && !isImpersonating;
	const canViewRoles = permissionSatisfied(permissions, PERMISSIONS.ROLES.VIEW);
	const [permissionsUser, setPermissionsUser] =
		useState<UserManagementUser | null>(null);

	const [searchTerm, setSearchTerm] = useState("");
	const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
	const [selectedAssignedBy, setSelectedAssignedBy] = useState<string[]>([]);
	const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
	const [dateRangeFilter, setDateRangeFilter] =
		useState<DateRangeFilter>("all");
	const [sortConfig, setSortConfig] = useState<{
		key: SortKey;
		direction: SortDirection;
	}>({
		key: "fullName",
		direction: "asc",
	});

	const [actionUser, setActionUser] = useState<UserManagementUser | null>(null);
	const [actionKind, setActionKind] = useState<UserActionKind>(null);
	const [actionBusy, setActionBusy] = useState(false);
	const [view, setView] = useState<UserManagementViewType>("table");
	const [lineage, setLineage] = useState<GraphLineage>("reporting");
	const [page, setPage] = useState(1);
	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const [bulkAction, setBulkAction] = useState(false);
	const [orgRoleNames, setOrgRoleNames] = useState<string[]>([]);
	const [orgDepartmentNames, setOrgDepartmentNames] = useState<string[]>([]);

	const { orgId, loading: orgLoading } = useOrganization();
	const { users, isLoading, error, refresh } = useUsers({
		orgId,
		enableRealTime: true,
		pollingInterval: 15000,
	});
	const listLoading = orgLoading || !orgId || isLoading;

	useRealtime({
		collectionId: appwriteConfig.usersCollectionId,
		enabled: Boolean(orgId),
		onUpdate: refresh,
	});

	useEffect(() => {
		const saved = window.localStorage.getItem(
			USER_MANAGEMENT_VIEW_STORAGE_KEY,
		) as UserManagementViewType | null;
		if (saved === "table" || saved === "diagram") {
			setView(saved);
		}
	}, []);

	useEffect(() => {
		let cancelled = false;
		const loadRoles = async () => {
			try {
				const res = await fetch("/api/admin/roles");
				if (!res.ok) return;
				const json = await res.json();
				const names = Array.isArray(json?.data)
					? json.data
							.map((r: { name?: string }) => String(r.name || "").trim())
							.filter(Boolean)
					: [];
				if (!cancelled) setOrgRoleNames(names);
			} catch {
				// Keep filter based on loaded users if roles API is unavailable
			}
		};
		void loadRoles();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!orgId) return;
		let cancelled = false;
		const loadDepartments = async () => {
			try {
				const res = await fetch(
					`/api/org-units?orgId=${encodeURIComponent(orgId)}`,
				);
				if (!res.ok) return;
				const json = await res.json();
				const units = json?.data?.units;
				if (!Array.isArray(units)) return;
				const names = [
					...new Set(
						units
							.filter(
								(u: { type?: string; active?: boolean }) =>
									u.type === "department" && u.active !== false,
							)
							.flatMap((u: { name?: string; code?: string }) =>
								[
									String(u.name || "").trim(),
									String(u.code || "").trim(),
								].filter(Boolean),
							),
					),
				];
				if (!cancelled) setOrgDepartmentNames(names);
			} catch {
				// Fall back to departments derived from loaded users
			}
		};
		void loadDepartments();
		return () => {
			cancelled = true;
		};
	}, [orgId]);

	const allRoles = useMemo(() => {
		const fromUsers = users.map((user) => user.roleName || "Unassigned");
		return [...new Set([...orgRoleNames, ...fromUsers])].sort((a, b) =>
			a.localeCompare(b),
		);
	}, [users, orgRoleNames]);

	const allAssigners = useMemo(
		() =>
			[
				...new Set([
					...users.map((user) => user.assignedByName || "System"),
					...selectedAssignedBy,
				]),
			].sort((a, b) => a.localeCompare(b)),
		[users, selectedAssignedBy],
	);

	const allDepartments = useMemo(() => {
		const fromUsers = users
			.map((user) => user.department?.trim() || "Unassigned")
			.filter(Boolean);
		return [
			...new Set([...orgDepartmentNames, ...fromUsers, "Unassigned"]),
		].sort((a, b) => {
			if (a === "Unassigned") return 1;
			if (b === "Unassigned") return -1;
			return a.localeCompare(b);
		});
	}, [users, orgDepartmentNames]);

	const isWithinDateRange = (
		iso: string | undefined,
		range: DateRangeFilter,
	) => {
		if (range === "all") return true;
		if (!iso) return false;
		const date = new Date(iso);
		if (Number.isNaN(date.getTime())) return false;

		const now = new Date();
		const startToday = new Date(
			now.getFullYear(),
			now.getMonth(),
			now.getDate(),
		);
		if (range === "today") return date >= startToday;

		const days = range === "last7days" ? 7 : 30;
		const startWindow = new Date(now);
		startWindow.setDate(now.getDate() - days);
		return date >= startWindow;
	};

	const filteredAndSortedUsers = useMemo(() => {
		let next = users;

		if (searchTerm) {
			next = next.filter(
				(user) =>
					user.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
					user.email.toLowerCase().includes(searchTerm.toLowerCase()),
			);
		}

		if (selectedRoles.length > 0) {
			next = next.filter((user) =>
				selectedRoles.includes(user.roleName || "Unassigned"),
			);
		}

		if (selectedAssignedBy.length > 0) {
			next = next.filter((user) =>
				selectedAssignedBy.includes(user.assignedByName || "System"),
			);
		}

		if (selectedDepartments.length > 0) {
			next = next.filter((user) =>
				selectedDepartments.includes(user.department?.trim() || "Unassigned"),
			);
		}

		next = next.filter((user) =>
			isWithinDateRange(user.assignedDate || user.$createdAt, dateRangeFilter),
		);

		return [...next].sort((a, b) => {
			const dir = sortConfig.direction === "asc" ? 1 : -1;
			const valueA = a[sortConfig.key];
			const valueB = b[sortConfig.key];

			if (
				sortConfig.key === "assignedDate" ||
				sortConfig.key === "lastActiveAt"
			) {
				const timeA = valueA ? new Date(String(valueA)).getTime() : 0;
				const timeB = valueB ? new Date(String(valueB)).getTime() : 0;
				return (timeA - timeB) * dir;
			}

			return String(valueA || "").localeCompare(String(valueB || "")) * dir;
		});
	}, [
		users,
		searchTerm,
		selectedRoles,
		selectedAssignedBy,
		selectedDepartments,
		dateRangeFilter,
		sortConfig,
	]);

	const activeFilterCount =
		selectedRoles.length +
		selectedAssignedBy.length +
		selectedDepartments.length +
		(dateRangeFilter === "all" ? 0 : 1);

	const pagedUsers = useMemo(
		() => pageSlice(filteredAndSortedUsers, page, USER_MANAGEMENT_PAGE_SIZE),
		[filteredAndSortedUsers, page],
	);

	const selectedUsers = useMemo(
		() => filteredAndSortedUsers.filter((user) => selectedIds.has(user.$id)),
		[filteredAndSortedUsers, selectedIds],
	);

	const pageIds = pagedUsers.map((user) => user.$id);
	const allPageSelected =
		pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
	const somePageSelected = pageIds.some((id) => selectedIds.has(id));
	const canSelectUsers = canAssignRoles || canManageUsers;

	useEffect(() => {
		setPage(1);
	}, [
		searchTerm,
		selectedRoles,
		selectedAssignedBy,
		selectedDepartments,
		dateRangeFilter,
		sortConfig,
	]);

	useEffect(() => {
		const totalPages = Math.max(
			1,
			Math.ceil(filteredAndSortedUsers.length / USER_MANAGEMENT_PAGE_SIZE),
		);
		if (page > totalPages) setPage(totalPages);
	}, [filteredAndSortedUsers.length, page]);

	useEffect(() => {
		setSelectedIds((prev) => {
			if (prev.size === 0) return prev;
			const visible = new Set(filteredAndSortedUsers.map((user) => user.$id));
			const next = new Set([...prev].filter((id) => visible.has(id)));
			return next.size === prev.size ? prev : next;
		});
	}, [filteredAndSortedUsers]);

	useEffect(() => {
		if (view !== "table") setSelectedIds(new Set());
	}, [view]);

	const isActorUser = (user: UserManagementUser) =>
		isSameUserIdentity(
			{
				$id: actor?.$id,
				accountId: actor?.$id,
			},
			{ $id: user.$id, accountId: user.accountId },
		);

	const toggleSelected = (userId: string, checked: boolean) => {
		setSelectedIds((prev) => {
			const next = new Set(prev);
			if (checked) next.add(userId);
			else next.delete(userId);
			return next;
		});
	};

	const toggleSelectPage = (checked: boolean) => {
		setSelectedIds((prev) => {
			const next = new Set(prev);
			for (const id of pageIds) {
				if (checked) next.add(id);
				else next.delete(id);
			}
			return next;
		});
	};

	const openBulkAction = (
		kind: Extract<UserActionKind, "role" | "revoke" | "delete">,
	) => {
		if (selectedUsers.length === 0) return;
		if (
			(kind === "revoke" || kind === "delete") &&
			selectedUsers.every(isActorUser)
		) {
			toast({
				title: "Cannot update your own account this way",
				description: "Select at least one other user.",
				variant: "destructive",
			});
			return;
		}
		setBulkAction(true);
		setActionUser(selectedUsers[0]);
		setActionKind(kind);
	};

	const clearAllFilters = () => {
		setSelectedRoles([]);
		setSelectedAssignedBy([]);
		setSelectedDepartments([]);
		setDateRangeFilter("all");
	};

	const toggleSort = (key: SortKey) => {
		setSortConfig((current) => ({
			key,
			direction:
				current.key === key && current.direction === "asc" ? "desc" : "asc",
		}));
	};

	const applySortPreset = (key: SortKey, direction: SortDirection) => {
		setSortConfig({ key, direction });
	};

	const handleViewChange = (next: UserManagementViewType) => {
		setView(next);
		window.localStorage.setItem(USER_MANAGEMENT_VIEW_STORAGE_KEY, next);
	};

	const openAction = (user: UserManagementUser, kind: UserActionKind) => {
		setBulkAction(false);
		setActionUser(user);
		setActionKind(kind);
	};

	const closeAction = () => {
		setActionUser(null);
		setActionKind(null);
		setBulkAction(false);
	};

	const runAction = async (
		fn: () => Promise<void>,
		successTitle: string,
		successDescription?: string,
	) => {
		setActionBusy(true);
		try {
			await fn();
			toast({
				title: successTitle,
				description: successDescription,
			});
			setActionUser(null);
			setActionKind(null);
			setBulkAction(false);
			refresh();
		} catch (err) {
			toast({
				title: "Action failed",
				description: (err as Error).message || "Something went wrong",
				variant: "destructive",
			});
		} finally {
			setActionBusy(false);
		}
	};

	const renderSortableHead = (label: string, key: SortKey, className = "") => {
		const isActive = sortConfig.key === key;
		return (
			<TableHead className={cn(DATA_TABLE_HEADER_CELL, className)}>
				<Button
					type="button"
					variant="ghost"
					onClick={() => toggleSort(key)}
					className="h-auto px-0 py-0 font-semibold sidebar-gradient-text hover:bg-transparent hover:opacity-80"
				>
					{label}
					<ChevronsUpDown
						className={cn(
							"ml-1.5 h-3.5 w-3.5",
							isActive ? "text-navy-blue opacity-100" : "opacity-40",
						)}
					/>
				</Button>
			</TableHead>
		);
	};

	if (error) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 space-y-6">
				<div className="mb-4 flex w-full flex-col gap-1">
					<h1 className="h1 capitalize sidebar-gradient-text">
						User management
					</h1>
					<p className="text-sm text-slate-600">
						View and manage user accounts, roles, assignments, activity, and
						account actions in one place.
					</p>
				</div>
				<LoadError
					scale="page"
					title="We couldn't load user management"
					description="Something went wrong on our side. Your data hasn't changed."
					elementKey="user-management"
					error={{ requestPath: "/api/users" }}
					onRetry={() => refresh()}
				/>
			</div>
		);
	}

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 space-y-6">
			<div className="mb-4 flex w-full flex-col gap-1">
				<h1 className="h1 capitalize sidebar-gradient-text">User management</h1>
				<p className="text-sm text-slate-600">
					{view === "diagram" && lineage === "assignment"
						? "Access grant shows who gave each person their CAALM login or role. System is automatic setup. A line from a person means that admin invited or assigned them."
						: view === "diagram"
							? "Reporting shows who each person reports to at work. Solid lines are the manager. Dashed lines are a matrix manager."
							: "View and manage user accounts, roles, assignments, activity, and account actions in one place."}
				</p>
			</div>

			{listLoading ? (
				<div className="flex items-center justify-center py-8">
					<div className="text-center">
						<div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
						<p className="mt-2 text-sm text-slate-600">Loading users...</p>
					</div>
				</div>
			) : view === "diagram" ? (
				<>
					<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
						<SearchField
							placeholder="Search users by full name or email..."
							containerClassName="w-[26rem] max-w-full shrink-0"
							value={searchTerm}
							onChange={(e) => setSearchTerm(e.target.value)}
						/>
						<div className="flex items-center justify-end gap-2">
							<UserManagementLineageToggle
								lineage={lineage}
								onLineageChange={setLineage}
							/>
							<UserManagementViewToggle
								view={view}
								onViewChange={handleViewChange}
							/>
						</div>
					</div>
					{filteredAndSortedUsers.length === 0 ? (
						<UsersNotFoundState
							message="No users found"
							action={
								activeFilterCount > 0 ? (
									<Button
										variant="outline"
										size="sm"
										onClick={clearAllFilters}
										className="mt-3"
									>
										Clear filters
									</Button>
								) : undefined
							}
						/>
					) : (
						<UserAssignmentGraph
							users={filteredAndSortedUsers}
							allUsers={users}
							lineage={lineage}
							canEditGraph={canManageUsers}
							canView={canViewUsers}
							canEdit={canManageUsers}
							canDeactivate={canDeactivateUsers}
							canAssignRoles={canAssignRoles}
							canImpersonate={canImpersonate}
							actor={actor}
							onAction={openAction}
							onRefresh={refresh}
						/>
					)}
				</>
			) : (
				<Card className="glass-card">
					<div className="glass-card-cap" />
					<CardContent className="w-full p-4 sm:p-6">
						<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
							<SearchField
								placeholder="Search users by full name or email..."
								containerClassName="w-[26rem] max-w-full shrink-0"
								value={searchTerm}
								onChange={(e) => setSearchTerm(e.target.value)}
							/>
							<div className="flex items-center justify-end gap-2">
								<UserManagementViewToggle
									view={view}
									onViewChange={handleViewChange}
								/>
								<DropdownMenu>
									<AppDropdownMenuTrigger
										asChild
										className="border-0 bg-transparent p-0 shadow-none ring-0 hover:bg-transparent data-[state=open]:bg-transparent"
									>
										<Button
											variant="ghost"
											size="sm"
											className="primary-btn h-8 border-0 px-3 shadow-none focus-visible:ring-0 sm:px-4"
										>
											<Filter className="h-4 w-4" />
											<span className="hidden sm:inline">Filter</span>
											{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
											<ChevronDown className="h-4 w-4" />
										</Button>
									</AppDropdownMenuTrigger>
									<UserManagementFilterMenu
										roles={allRoles}
										departments={allDepartments}
										assigners={allAssigners}
										selectedRoles={selectedRoles}
										selectedDepartments={selectedDepartments}
										selectedAssignedBy={selectedAssignedBy}
										dateRange={dateRangeFilter}
										activeFilterCount={activeFilterCount}
										onToggleRole={(role, checked) =>
											setSelectedRoles((prev) =>
												checked
													? [...prev, role]
													: prev.filter((item) => item !== role),
											)
										}
										onToggleDepartment={(department, checked) =>
											setSelectedDepartments((prev) =>
												checked
													? [...prev, department]
													: prev.filter((item) => item !== department),
											)
										}
										onToggleAssigner={(assigner, checked) =>
											setSelectedAssignedBy((prev) =>
												checked
													? [...prev, assigner]
													: prev.filter((item) => item !== assigner),
											)
										}
										onDateRangeChange={setDateRangeFilter}
										onClear={clearAllFilters}
									/>
								</DropdownMenu>
								{view === "table" ? (
									<DropdownMenu>
										<AppDropdownMenuTrigger
											asChild
											className="border-0 bg-transparent p-0 shadow-none ring-0 hover:bg-transparent data-[state=open]:bg-transparent"
										>
											<Button
												variant="ghost"
												size="sm"
												className="primary-btn h-8 border-0 px-3 shadow-none focus-visible:ring-0 sm:px-4"
											>
												<ArrowUpDown className="h-4 w-4" />
												<span className="hidden sm:inline">Sort by</span>
												<ChevronDown className="h-4 w-4" />
											</Button>
										</AppDropdownMenuTrigger>
										<UserManagementSortMenu
											sortKey={sortConfig.key}
											direction={sortConfig.direction}
											onSort={applySortPreset}
										/>
									</DropdownMenu>
								) : null}
							</div>
						</div>
						{canSelectUsers ? (
							<div className="mb-3">
								<UserManagementBulkBar
									count={selectedUsers.length}
									canAssignRoles={canAssignRoles}
									canManageUsers={canManageUsers}
									onChangeRole={() => openBulkAction("role")}
									onRevokeSessions={() => openBulkAction("revoke")}
									onDelete={() => openBulkAction("delete")}
									onClear={() => setSelectedIds(new Set())}
								/>
							</div>
						) : null}
						<CaalmDataTable className="pb-0">
							<TableHeader className="[&_tr]:border-b-0">
								<TableRow className={DATA_TABLE_HEADER_ROW}>
									{canSelectUsers ? (
										<TableHead
											className={cn(DATA_TABLE_HEADER_CELL, "w-10 pl-4 pr-2")}
										>
											<Checkbox
												checked={
													allPageSelected
														? true
														: somePageSelected
															? "indeterminate"
															: false
												}
												onCheckedChange={(checked) =>
													toggleSelectPage(checked === true)
												}
												aria-label="Select all users on this page"
												className="cursor-pointer"
											/>
										</TableHead>
									) : null}
									{renderSortableHead("Full name", "fullName", "pl-4 pr-3")}
									{renderSortableHead(
										"Role / Dept · Division",
										"roleName",
										"px-3",
									)}
									{renderSortableHead("Assigned by", "assignedByName", "px-3")}
									{renderSortableHead("Assigned date", "assignedDate", "px-3")}
									{renderSortableHead("Last active", "lastActiveAt", "px-3")}
									<TableHead className={DATA_TABLE_ACTIONS_HEAD}>
										<span className="sr-only">Actions</span>
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody className="[&_tr:last-child>td]:border-b-0">
								{pagedUsers.map((user) => {
									const department = user.department?.trim() || "—";
									const division = user.division?.trim() || "—";
									const assigned = hasAssignedRole(user.roleName);
									return (
										<TableRow
											key={user.$id}
											className={cn(
												DATA_TABLE_BODY_ROW_BASE,
												selectedIds.has(user.$id) &&
													"bg-blue/10 [&>td:first-child]:relative [&>td:first-child]:before:absolute [&>td:first-child]:before:inset-y-0 [&>td:first-child]:before:left-0 [&>td:first-child]:before:w-0.5 [&>td:first-child]:before:bg-navy-blue",
											)}
										>
											{canSelectUsers ? (
												<TableCell className="py-3 pl-4 pr-2">
													<Checkbox
														checked={selectedIds.has(user.$id)}
														onCheckedChange={(checked) =>
															toggleSelected(user.$id, checked === true)
														}
														aria-label={`Select ${user.fullName}`}
														className="cursor-pointer"
													/>
												</TableCell>
											) : null}
											<TableCell className="py-3 pl-4 pr-3">
												<div className="flex min-w-55 items-center gap-2.5">
													<Avatar
														name={user.fullName}
														userId={user.$id}
														size={ASSIGN_SIZE}
														className="shrink-0 gap-0"
														imageUrl={resolveAvatarDisplayUrl(user)}
													/>
													<div className="min-w-0">
														<p
															className={cn(
																DATA_TABLE_PRIMARY_TITLE,
																"truncate",
															)}
														>
															{user.fullName}
														</p>
														<p
															className={cn(
																DATA_TABLE_PRIMARY_SUBTEXT,
																"truncate",
															)}
														>
															{user.email}
														</p>
													</div>
												</div>
											</TableCell>
											<TableCell className="px-3 py-3">
												<div className="min-w-0">
													{assigned ? (
														<span
															className={cn(
																USER_ROLE_BADGE_SHAPE,
																userRoleBadgeClass(user.roleName),
															)}
														>
															{user.roleName}
														</span>
													) : (
														<span
															className={cn(
																USER_ROLE_BADGE_SHAPE,
																userRoleBadgeClass(user.roleName),
															)}
														>
															<TriangleAlert className="h-3 w-3" />
															Unassigned
														</span>
													)}
													<p className="mt-0.5 truncate text-xs text-slate-500">
														{department} · {division}
													</p>
												</div>
											</TableCell>
											<TableCell className="px-3 py-3">
												<span className={DATA_TABLE_BODY_TEXT}>
													{user.assignedByName || "System"}
												</span>
											</TableCell>
											<TableCell className="whitespace-nowrap px-3 py-3">
												<span
													className={cn(
														DATA_TABLE_BODY_TEXT,
														"tabular-nums",
													)}
												>
													{formatUserDateTimeLabel(
														user.assignedDate || user.$createdAt,
													)}
												</span>
											</TableCell>
											<TableCell className="whitespace-nowrap px-3 py-3">
												<span
													className={cn(
														DATA_TABLE_BODY_TEXT,
														"tabular-nums",
													)}
												>
													{formatUserDateTimeLabel(
														user.lastActiveAt || user.$updatedAt,
													)}
												</span>
											</TableCell>
											<TableCell className="py-3 pr-4 pl-3 text-right">
												<div
													className={cn(
														"inline-flex justify-end",
														DATA_TABLE_ACTIONS_TRIGGER,
													)}
												>
													<UserManagementRowActions
														user={user}
														actor={actor}
														canManageUsers={canManageUsers}
														canAssignRoles={canAssignRoles}
														canImpersonate={canImpersonate}
														onAction={openAction}
														onViewPermissions={
															canViewRoles ? setPermissionsUser : undefined
														}
													/>
												</div>
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</CaalmDataTable>

						{filteredAndSortedUsers.length === 0 && (
							<UsersNotFoundState
								message="No users found"
								action={
									activeFilterCount > 0 ? (
										<Button
											variant="outline"
											size="sm"
											onClick={clearAllFilters}
											className="mt-3"
										>
											Clear filters
										</Button>
									) : undefined
								}
							/>
						)}
						<PageIndex
							page={page}
							totalItems={filteredAndSortedUsers.length}
							pageSize={USER_MANAGEMENT_PAGE_SIZE}
							onPageChange={setPage}
							hideWhenSinglePage
							showRange
							itemLabel="users"
							scrollToTop
						/>
					</CardContent>
				</Card>
			)}

			<EffectivePermissionsDialog
				open={permissionsUser !== null}
				onOpenChange={(open) => {
					if (!open) setPermissionsUser(null);
				}}
				userId={permissionsUser?.$id ?? null}
				userName={permissionsUser?.fullName || "This person"}
				orgId={orgId}
			/>
			<UserManagementActionDialogs
				user={actionUser}
				action={actionKind}
				roleOptions={allRoles.filter((r) => r !== "Unassigned")}
				busy={actionBusy}
				canManageUsers={canManageUsers}
				selectedUsers={bulkAction ? selectedUsers : undefined}
				onClose={closeAction}
				onOpenAction={(kind) => {
					if (!actionUser) return;
					openAction(actionUser, kind);
				}}
				onSaveEdit={async ({
					fullName,
					department,
					division,
					managerUserId,
					jobTitle,
					workLocation,
					costCenterId,
					matrixManagerUserId,
				}) => {
					if (!actionUser) return;
					await runAction(
						async () => {
							const res = await fetch("/api/user/update", {
								method: "PATCH",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({
									accountId: actionUser.accountId,
									fullName,
									department: department || undefined,
									division: division || undefined,
									managerUserId,
									jobTitle,
									workLocation,
									costCenterId,
									matrixManagerUserId,
								}),
							});
							const data = await res.json().catch(() => ({}));
							if (!res.ok)
								throw new Error(data.error || "Failed to update user");
						},
						"User updated",
						`${fullName} was saved`,
					);
				}}
				onSaveRole={async (roleName) => {
					const targets = bulkAction
						? selectedUsers
						: actionUser
							? [actionUser]
							: [];
					if (targets.length === 0) return;
					if (!(await ensureStepUp())) return;
					await runAction(
						async () => {
							for (const target of targets) {
								const res = await fetch("/api/admin/set-user-role", {
									method: "POST",
									headers: { "Content-Type": "application/json" },
									body: JSON.stringify({
										email: target.email,
										roleName,
										orgId,
									}),
								});
								const data = await res.json().catch(() => ({}));
								if (!res.ok)
									throw new Error(data.error || "Failed to change role");
							}
							setSelectedIds(new Set());
						},
						targets.length > 1 ? "Roles updated" : "Role updated",
						targets.length > 1
							? `${targets.length} users are now ${roleName}`
							: `${targets[0].fullName} is now ${roleName}`,
					);
				}}
				onConfirmReset={async () => {
					if (!actionUser) return;
					if (!(await ensureStepUp())) return;
					await runAction(
						async () => {
							const res = await fetch(
								`/api/admin/users/${actionUser.$id}/reset-password`,
								{ method: "POST" },
							);
							const data = await res.json().catch(() => ({}));
							if (!res.ok)
								throw new Error(data.error || "Failed to send reset email");
						},
						"Password reset sent",
						dataMessage(actionUser.email),
					);
				}}
				onConfirmRevoke={async () => {
					const targets = (
						bulkAction && selectedUsers.length > 0
							? selectedUsers
							: actionUser
								? [actionUser]
								: []
					).filter((user) => !isActorUser(user));
					if (targets.length === 0) return;
					if (!(await ensureStepUp())) return;
					await runAction(
						async () => {
							for (const target of targets) {
								const res = await fetch(
									`/api/admin/users/${target.$id}/revoke-sessions`,
									{ method: "POST" },
								);
								const data = await res.json().catch(() => ({}));
								if (!res.ok)
									throw new Error(data.error || "Failed to revoke sessions");
							}
							setSelectedIds(new Set());
						},
						"Sessions revoked",
						targets.length > 1
							? `${targets.length} users were signed out everywhere`
							: `${targets[0].fullName} was signed out everywhere`,
					);
				}}
				onConfirmSuspend={async () => {
					if (!actionUser) return;
					if (!(await ensureStepUp())) return;
					const nextStatus =
						actionUser.status === "suspended" ||
						actionUser.status === "inactive"
							? "active"
							: "suspended";
					await runAction(
						async () => {
							const res = await fetch("/api/user/update", {
								method: "PATCH",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({
									accountId: actionUser.accountId,
									status: nextStatus,
								}),
							});
							const data = await res.json().catch(() => ({}));
							if (!res.ok)
								throw new Error(data.error || "Failed to update status");
						},
						nextStatus === "active"
							? "Account reactivated"
							: "Account deactivated",
					);
				}}
				onConfirmDelete={async () => {
					const targets = (
						bulkAction && selectedUsers.length > 0
							? selectedUsers
							: actionUser
								? [actionUser]
								: []
					).filter((user) => !isActorUser(user));
					if (targets.length === 0) return;
					if (!(await ensureStepUp())) return;
					await runAction(
						async () => {
							for (const target of targets) {
								const res = await fetch(
									`/api/user/delete?userId=${encodeURIComponent(target.$id)}`,
									{ method: "DELETE" },
								);
								const data = await res.json().catch(() => ({}));
								if (!res.ok)
									throw new Error(data.error || "Failed to delete user");
							}
							setSelectedIds(new Set());
						},
						targets.length > 1 ? "Users deleted" : "User deleted",
						targets.length > 1
							? `${targets.length} users were removed`
							: `${targets[0].fullName} was removed`,
					);
				}}
				onConfirmImpersonate={async (reason) => {
					if (!actionUser) return;
					setActionBusy(true);
					try {
						if (!(await ensureStepUp())) {
							setActionBusy(false);
							return;
						}
						const res = await fetch("/api/impersonation/start", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							credentials: "same-origin",
							body: JSON.stringify({
								targetUserId: actionUser.$id,
								reason,
								orgId,
							}),
						});
						const data = (await res.json().catch(() => ({}))) as {
							error?: string;
						};
						if (!res.ok) {
							throw new Error(data.error || "Failed to start View as user");
						}
						setViewAsClientHint(actionUser.$id);
						toast({
							title: "Viewing as user",
							description: `You are viewing as ${actionUser.fullName}.`,
						});
						window.location.reload();
					} catch (err) {
						toast({
							title: "Could not start View as user",
							description: err instanceof Error ? err.message : "Unknown error",
							variant: "destructive",
						});
						setActionBusy(false);
					}
				}}
			/>
		</div>
	);
};

function dataMessage(email: string) {
	return `Check ${email} for the reset link`;
}

export default UserManagement;
