"use client";

import {
	AlertTriangle,
	Columns3,
	Copy,
	Eye,
	PencilIcon,
	Plus,
	Trash2,
	Trash2Icon,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PermissionGate } from "@/components/PermissionGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	CaalmDataTableEmpty,
	CaalmDataTableSkeleton,
	DATA_TABLE_ACTIONS_HEAD,
	DATA_TABLE_ACTIONS_TRIGGER,
	DATA_TABLE_BODY_ROW_BASE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
	AppDropdownMenuContent,
	AppDropdownMenuItem,
	DropdownMenu,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/usePermissions";
import { cn } from "@/lib/utils";

interface RoleRow {
	$id: string;
	name: string;
	description?: string;
	isSystemRole: boolean;
	orgId?: string;
	createdBy: string;
	memberCount?: number;
	permissionCount?: number;
	$createdAt?: string;
	createdAt?: string;
}

function getRoleCreatedIso(role: RoleRow): string | undefined {
	return role.$createdAt || role.createdAt;
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;
/** One integer + unit (sec, min, hour(s), or day(s)); `nowMs` fixed per page visit until refresh. */
function formatRoleCreatedLabel(
	iso: string | undefined,
	nowMs: number,
): string {
	if (!iso) return "—";
	const t = new Date(iso).getTime();
	if (Number.isNaN(t)) return "—";
	const elapsed = nowMs - t;
	if (elapsed < 0) return "—";

	if (elapsed >= DAY_MS) {
		const days = Math.floor(elapsed / DAY_MS);
		return `${days} ${days === 1 ? "day" : "days"} ago`;
	}
	if (elapsed >= HOUR_MS) {
		const hours = Math.floor(elapsed / HOUR_MS);
		return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
	}
	if (elapsed >= MIN_MS) {
		const mins = Math.floor(elapsed / MIN_MS);
		return `${mins} min ago`;
	}
	const secs = Math.floor(elapsed / 1000);
	return `${secs} sec ago`;
}

function RoleActionsMenu({
	role,
	variant,
	onDeleteRequest,
	canManage,
}: {
	role: RoleRow;
	variant: "default" | "custom";
	onDeleteRequest: (role: RoleRow) => void;
	canManage: boolean;
}) {
	const router = useRouter();

	const goToRole = () => {
		router.push(`/dashboard/admin/roles/${role.$id}`);
	};

	return (
		<div className={cn("inline-flex justify-end", DATA_TABLE_ACTIONS_TRIGGER)}>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						className="h-9 w-9 rounded-full shad-no-focus text-slate-500 transition-colors hover:bg-white/30 hover:text-slate-700"
						aria-label={`Actions for ${role.name}`}
					>
						<Image src="/assets/icons/dots.svg" alt="" width={34} height={34} />
					</Button>
				</DropdownMenuTrigger>
				<AppDropdownMenuContent align="end" className="min-w-[200px]">
					<AppDropdownMenuItem
						icon={variant === "default" || !canManage ? Eye : PencilIcon}
						onSelect={(e) => {
							e.preventDefault();
							goToRole();
						}}
					>
						{variant === "default" || !canManage
							? "View role"
							: "Edit role & permissions"}
					</AppDropdownMenuItem>
					<AppDropdownMenuItem
						icon={Copy}
						disabled={!canManage}
						onSelect={(e) => {
							e.preventDefault();
							if (canManage) {
								router.push(
									`/dashboard/admin/roles/new?cloneFrom=${encodeURIComponent(role.$id)}`,
								);
							}
						}}
					>
						Clone role
					</AppDropdownMenuItem>
					{variant === "custom" ? (
						<>
							<DropdownMenuSeparator />
							<AppDropdownMenuItem
								icon={Trash2Icon}
								tone="danger"
								disabled={!canManage}
								onSelect={(e) => {
									e.preventDefault();
									if (canManage) onDeleteRequest(role);
								}}
							>
								Delete role
							</AppDropdownMenuItem>
						</>
					) : null}
				</AppDropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}

const RolesManagement = ({
	customOnly = false,
	onChanged,
}: {
	/** Settings roles page only needs the custom-role table and delete flow. */
	customOnly?: boolean;
	onChanged?: () => void;
} = {}) => {
	const [roles, setRoles] = useState<RoleRow[]>([]);
	const [loading, setIsLoading] = useState(true);
	const [searchTerm, setSearchTerm] = useState("");
	const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
	const [roleToDelete, setRoleToDelete] = useState<RoleRow | null>(null);
	const [replacementRoleId, setReplacementRoleId] = useState("");
	const [pageNowMs] = useState(() => Date.now());
	const { toast } = useToast();
	const router = useRouter();
	const { orgId } = useOrganization();
	const { permissions } = usePermissions();

	const canManageRoles = permissions.includes(PERMISSIONS.ROLES.MANAGE);

	const fetchRoles = useCallback(async () => {
		try {
			setIsLoading(true);
			const response = await fetch(`/api/admin/roles?orgId=${orgId || ""}`);
			const data = await response.json();

			if (data.success) {
				setRoles(data.data || []);
			} else {
				toast({
					title: "Error",
					description: data.error || "Failed to fetch roles",
					variant: "destructive",
				});
			}
		} catch (error) {
			console.error("Error fetching roles:", error);
			toast({
				title: "Error",
				description: "Failed to fetch roles",
				variant: "destructive",
			});
		} finally {
			setIsLoading(false);
		}
	}, [orgId, toast]);

	useEffect(() => {
		void fetchRoles();
	}, [fetchRoles]);

	const filteredRoles = useMemo(
		() =>
			roles.filter((role) =>
				role.name.toLowerCase().includes(searchTerm.toLowerCase()),
			),
		[roles, searchTerm],
	);

	const defaultRoles = useMemo(
		() => filteredRoles.filter((r) => r.isSystemRole),
		[filteredRoles],
	);

	const customRoles = useMemo(
		() => filteredRoles.filter((r) => !r.isSystemRole),
		[filteredRoles],
	);

	const deleteMemberCount = roleToDelete?.memberCount ?? 0;
	const replacementOptions = useMemo(
		() => roles.filter((r) => r.$id !== roleToDelete?.$id),
		[roles, roleToDelete],
	);

	const typeBadge = (isDefault: boolean) => (
		<Badge
			variant={isDefault ? "default" : "secondary"}
			className={cn(
				"font-medium",
				isDefault
					? "font-medium! border-2 shrink-0 w-fit  text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border-white/50 hover:bg-white/30 transition-all duration-300 px-1.5 py-3 text-xs leading-none"
					: "font-medium! border-2 shrink-0 w-fit  text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border-white/50 hover:bg-white/30 transition-all duration-300 px-1.5 py-3 text-xs leading-none",
			)}
		>
			{isDefault ? "Default" : "Custom"}
		</Badge>
	);

	const renderRolesTable = (
		sectionRoles: RoleRow[],
		options: {
			showCreated: boolean;
			actionVariant: "default" | "custom";
			emptyLabel: string;
		},
	) => {
		if (sectionRoles.length === 0) {
			return (
				<p className="body-2 py-10 text-center text-slate-500">
					{options.emptyLabel}
				</p>
			);
		}

		return (
			<CaalmDataTable className="pb-0">
				<TableHeader className="[&_tr]:border-b-0">
					<TableRow className={DATA_TABLE_HEADER_ROW}>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}>
							Name
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Description
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Members
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Permissions
						</TableHead>
						<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
							Type
						</TableHead>
						{options.showCreated ? (
							<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
								Created
							</TableHead>
						) : null}
						<TableHead className={DATA_TABLE_ACTIONS_HEAD}>
							<span className="sr-only">Actions</span>
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody className="[&_tr:last-child>td]:border-b-0">
					{sectionRoles.map((role) => {
						return (
							<TableRow key={role.$id} className={DATA_TABLE_BODY_ROW_BASE}>
								<TableCell className="py-4">
									<p className={DATA_TABLE_PRIMARY_TITLE}>{role.name}</p>
								</TableCell>
								<TableCell className="max-w-md py-4">
									<span className={cn(DATA_TABLE_BODY_TEXT, "line-clamp-2")}>
										{role.description?.trim() ? role.description : "—"}
									</span>
								</TableCell>
								<TableCell
									className={cn(DATA_TABLE_BODY_TEXT, "whitespace-nowrap py-4")}
								>
									<span className="font-medium tabular-nums">
										{role.memberCount ?? 0}
									</span>
								</TableCell>
								<TableCell
									className={cn(DATA_TABLE_BODY_TEXT, "whitespace-nowrap py-4")}
								>
									<span className="font-medium tabular-nums">
										{role.permissionCount ?? 0}
									</span>
								</TableCell>
								<TableCell className="py-4 whitespace-nowrap">
									{typeBadge(options.actionVariant === "default")}
								</TableCell>
								{options.showCreated ? (
									<TableCell className="whitespace-nowrap py-4 text-slate-700">
										<span className="body-2 tabular-nums">
											{formatRoleCreatedLabel(
												getRoleCreatedIso(role),
												pageNowMs,
											)}
										</span>
									</TableCell>
								) : null}
								<TableCell className="py-4 text-right">
									<RoleActionsMenu
										role={role}
										variant={options.actionVariant}
										canManage={canManageRoles}
										onDeleteRequest={(r) => {
											setRoleToDelete(r);
											setDeleteDialogOpen(true);
										}}
									/>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</CaalmDataTable>
		);
	};

	const deleteDialog = (
		<ConfirmDialog
			open={deleteDialogOpen}
			onOpenChange={(open) => {
				setDeleteDialogOpen(open);
				if (!open) {
					setRoleToDelete(null);
					setReplacementRoleId("");
				}
			}}
			variant="destructive"
			icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
			confirmIcon={<Trash2 className="h-4 w-4" aria-hidden />}
			title="Delete role"
			description={
				deleteMemberCount > 0
					? `"${roleToDelete?.name}" still has ${deleteMemberCount} ${deleteMemberCount === 1 ? "member" : "members"}. Pick a role to move them to, then delete. This cannot be undone.`
					: roleToDelete
						? `Are you sure you want to delete "${roleToDelete.name}"? This action cannot be undone.`
						: "Are you sure you want to delete this role? This action cannot be undone."
			}
			summaryRows={
				roleToDelete
					? [
							{ label: "Role", value: roleToDelete.name, lead: true },
							{ label: "Members", value: String(deleteMemberCount) },
						]
					: undefined
			}
			helperText={
				deleteMemberCount > 0 ? (
					<div className="space-y-2">
						<label
							htmlFor="replacement-role"
							className="text-sm font-medium text-slate-700"
						>
							Move members to
						</label>
						<Select
							value={replacementRoleId}
							onValueChange={setReplacementRoleId}
						>
							<SelectTrigger
								id="replacement-role"
								className="border-white/40 bg-white/40"
							>
								<SelectValue placeholder="Choose a replacement role" />
							</SelectTrigger>
							<SelectContent>
								{replacementOptions.map((r) => (
									<SelectItem key={r.$id} value={r.$id}>
										{r.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				) : (
					"This will permanently remove the role from the system."
				)
			}
			confirmLabel={
				deleteMemberCount > 0 ? "Move members and delete" : "Delete role"
			}
			pendingLabel="Deleting…"
			onConfirm={async () => {
				if (!roleToDelete) return;
				if (deleteMemberCount > 0 && !replacementRoleId) {
					throw new Error("Choose a role to move members to first.");
				}
				const response = await fetch(`/api/admin/roles/${roleToDelete.$id}`, {
					method: "DELETE",
					headers: {
						"Content-Type": "application/json",
						...(orgId?.trim() ? { "x-org-id": orgId.trim() } : {}),
					},
					body: JSON.stringify(
						replacementRoleId ? { reassignToRoleId: replacementRoleId } : {},
					),
				});
				const data = await response.json();
				if (!data.success) {
					throw new Error(data.error || "Failed to delete role");
				}
				toast({
					title: "Success",
					description: "Role deleted successfully",
				});
				fetchRoles();
				onChanged?.();
				setRoleToDelete(null);
				setReplacementRoleId("");
			}}
		/>
	);

	if (customOnly) {
		return (
			<section className="space-y-3">
				<div>
					<h2 className="h5 sidebar-gradient-text">Custom Roles</h2>
					<p className="caption text-slate-500">
						Roles you define for your org. Use them to grant least-privilege
						access beyond the defaults.
					</p>
				</div>
				<Card className="w-full glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6">
						{loading ? (
							<CaalmDataTableSkeleton columns={7} rows={4} />
						) : (
							renderRolesTable(customRoles, {
								showCreated: true,
								actionVariant: "custom",
								emptyLabel: "No custom roles yet. Create one to get started.",
							})
						)}
					</CardContent>
				</Card>
				{deleteDialog}
			</section>
		);
	}

	return (
		<div className="page-container space-y-8 py-6">
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="text-3xl font-bold sidebar-gradient-text">
						Role management
					</h1>
					<p className="mt-2 text-slate-600">
						Default roles ship with the product. Custom roles are reusable
						permission sets for your organization.
					</p>
				</div>
				<div className="flex shrink-0 items-center gap-2">
					<Button
						variant="ghost"
						onClick={() => router.push("/dashboard/admin/roles/compare")}
						className="text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30"
					>
						<Columns3 className="h-4 w-4" />
						Compare roles
					</Button>
					<PermissionGate permission={PERMISSIONS.ROLES.MANAGE}>
						<Button
							onClick={() => router.push("/dashboard/admin/roles/new")}
							className="primary-btn shrink-0"
						>
							<Plus className="h-4 w-4" />
							Create role
						</Button>
					</PermissionGate>
				</div>
			</div>

			<div className="flex flex-col gap-3 sm:flex-row sm:items-center ">
				<Input
					placeholder="Search roles by name..."
					value={searchTerm}
					onChange={(e) => setSearchTerm(e.target.value)}
					className="max-w-md border-white/40 bg-white/40"
				/>
			</div>

			{loading ? (
				<div className="space-y-10">
					<Card className="w-full glass-card">
						<div className="glass-card-cap" />
						<CardContent className="p-6">
							<CaalmDataTableSkeleton columns={6} rows={4} />
						</CardContent>
					</Card>
					<Card className="w-full glass-card">
						<div className="glass-card-cap" />
						<CardContent className="p-6">
							<CaalmDataTableSkeleton columns={7} rows={4} />
						</CardContent>
					</Card>
				</div>
			) : filteredRoles.length === 0 ? (
				<Card className="w-full glass-card">
					<div className="glass-card-cap" />
					<CardContent className="p-6">
						<CaalmDataTableEmpty
							title={
								roles.length === 0
									? "No roles yet"
									: "No roles match your search"
							}
							description={
								roles.length === 0
									? "Create a custom role to get started."
									: "Try a different name, or clear the search."
							}
						/>
					</CardContent>
				</Card>
			) : (
				<div className="space-y-10">
					<section className="space-y-3">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Default Roles
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								Built-in roles with curated access. They are read-only; clone
								one to start a custom role with the same permissions.
							</p>
						</div>
						<Card className="w-full glass-card border border-white/40 bg-white/30 shadow-lg backdrop-blur">
							<div className="glass-card-cap" />
							<CardContent className="p-6">
								{renderRolesTable(defaultRoles, {
									showCreated: false,
									actionVariant: "default",
									emptyLabel: "No default roles in this workspace.",
								})}
							</CardContent>
						</Card>
					</section>

					<section className="space-y-3">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Custom Roles
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								Roles you define for your org. Use them to grant least-privilege
								access beyond the defaults.
							</p>
						</div>
						<Card className="w-full glass-card border border-white/40 bg-white/30 shadow-lg backdrop-blur">
							<div className="glass-card-cap" />
							<CardContent className="p-6">
								{renderRolesTable(customRoles, {
									showCreated: true,
									actionVariant: "custom",
									emptyLabel: "No custom roles yet. Create one to get started.",
								})}
							</CardContent>
						</Card>
					</section>
				</div>
			)}

			{deleteDialog}
		</div>
	);
};

export default RolesManagement;
