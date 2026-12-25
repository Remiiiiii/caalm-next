"use client";

import {
	AlertTriangle,
	ArrowLeft,
	FolderOpen,
	Pencil,
	Plus,
	Trash2,
	UsersRound,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PermissionGate } from "@/components/PermissionGate";
import { AppDialog } from "@/components/ui/app-dialog";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	CaalmDataTableEmpty,
	CaalmDataTableSkeleton,
	DATA_TABLE_ACTIONS_HEAD,
	DATA_TABLE_ACTIONS_TRIGGER,
	DATA_TABLE_BODY_ROW_CLICKABLE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import {
	AppDropdownMenuContent,
	AppDropdownMenuItem,
	DropdownMenu,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchField } from "@/components/ui/search-field";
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
import { cn } from "@/lib/utils";

interface GroupRow {
	$id: string;
	name: string;
	description: string;
	source: string;
	memberCount: number;
	roleIds: string[];
}

const GroupsManagement = () => {
	const [groups, setGroups] = useState<GroupRow[]>([]);
	const [loading, setLoading] = useState(true);
	const [searchTerm, setSearchTerm] = useState("");
	const [createOpen, setCreateOpen] = useState(false);
	const [creating, setCreating] = useState(false);
	const [newName, setNewName] = useState("");
	const [newDescription, setNewDescription] = useState("");
	const [deleteTarget, setDeleteTarget] = useState<GroupRow | null>(null);
	const [renameTarget, setRenameTarget] = useState<GroupRow | null>(null);
	const [renameName, setRenameName] = useState("");
	const [renaming, setRenaming] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);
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

	const fetchGroups = useCallback(async () => {
		try {
			setLoading(true);
			setLoadError(null);
			const response = await fetch("/api/admin/groups", {
				headers: orgHeaders,
			});
			const data = await response.json();
			if (data.success) {
				setGroups(data.data || []);
			} else {
				setLoadError(data.error || "Failed to fetch groups");
			}
		} catch {
			setLoadError("Failed to fetch groups");
		} finally {
			setLoading(false);
		}
	}, [orgHeaders]);

	useEffect(() => {
		void fetchGroups();
	}, [fetchGroups]);

	const filteredGroups = useMemo(
		() =>
			groups.filter((g) =>
				g.name.toLowerCase().includes(searchTerm.toLowerCase()),
			),
		[groups, searchTerm],
	);

	const createGroup = async () => {
		if (!(await ensureStepUp())) return;
		setCreating(true);
		try {
			const response = await fetch("/api/admin/groups", {
				method: "POST",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({ name: newName, description: newDescription }),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to create group");
			}
			toast({ title: "Success", description: "Group created" });
			setCreateOpen(false);
			setNewName("");
			setNewDescription("");
			router.push(`/dashboard/admin/groups/${data.data.$id}`);
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setCreating(false);
		}
	};

	return (
		<div className="page-container space-y-8 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
				onClick={() => router.push("/settings/roles")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="h1 sidebar-gradient-text">User groups</h1>
					<p className="mt-2 text-slate-600">
						Group people together and grant roles once, to the whole group.
						Membership and group-granted roles union into everyone's access.
					</p>
				</div>
				<PermissionGate permission={PERMISSIONS.ROLES.MANAGE}>
					<Button
						onClick={() => setCreateOpen(true)}
						className="primary-btn shrink-0"
					>
						<Plus className="h-4 w-4" />
						Create group
					</Button>
				</PermissionGate>
			</div>

			<SearchField
				placeholder="Search groups by name…"
				value={searchTerm}
				onChange={(e) => setSearchTerm(e.target.value)}
				aria-label="Search groups by name"
			/>

			{loading ? (
				<Card className="w-full glass-card">
					<div className="glass-card-cap" />
					<CardContent className="p-6">
						<CaalmDataTableSkeleton columns={5} rows={5} />
					</CardContent>
				</Card>
			) : loadError ? (
				<Card className="w-full glass-card">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center gap-3 py-16 text-center">
						<p className="h5 sidebar-gradient-text">Could not load groups</p>
						<p className="body-2 max-w-md text-slate-600">{loadError}</p>
						<Button
							type="button"
							className="primary-btn"
							onClick={() => void fetchGroups()}
						>
							Try again
						</Button>
					</CardContent>
				</Card>
			) : filteredGroups.length === 0 ? (
				<Card className="w-full glass-card">
					<div className="glass-card-cap" />
					<CardContent className="p-6">
						<CaalmDataTableEmpty
							title={
								groups.length === 0 ? "No groups yet" : "No groups match your search"
							}
							description={
								groups.length === 0
									? "Create a group to grant roles to many people at once."
									: "Try a different name."
							}
						/>
					</CardContent>
				</Card>
			) : (
				<Card className="w-full glass-card">
					<div className="glass-card-cap" />
					<CardContent className="p-6">
						<CaalmDataTable className="pb-0">
							<TableHeader className="[&_tr]:border-b-0">
								<TableRow className={DATA_TABLE_HEADER_ROW}>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}>
										Name
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Source
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Members
									</TableHead>
									<TableHead className={`${DATA_TABLE_HEADER_CELL} px-3`}>
										Roles granted
									</TableHead>
									<TableHead className={DATA_TABLE_ACTIONS_HEAD}>
										<span className="sr-only">Actions</span>
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody className="[&_tr:last-child>td]:border-b-0">
								{filteredGroups.map((group) => {
									const isScim = group.source?.toLowerCase() === "scim";
									return (
										<TableRow
											key={group.$id}
											className={DATA_TABLE_BODY_ROW_CLICKABLE}
											onClick={() =>
												router.push(`/dashboard/admin/groups/${group.$id}`)
											}
										>
											<TableCell className="py-4">
												<p className={DATA_TABLE_PRIMARY_TITLE}>{group.name}</p>
												{group.description?.trim() ? (
													<p className={`${DATA_TABLE_BODY_TEXT} mt-0.5`}>
														{group.description}
													</p>
												) : null}
											</TableCell>
											<TableCell className="py-4">
												<span
													className={cn(
														"caalm-pill",
														isScim
															? "border-blue/30 bg-blue/10 text-navy-blue"
															: "border-slate-200 bg-slate-100 text-slate-600",
													)}
												>
													{isScim ? "Directory synced" : "Manual"}
												</span>
											</TableCell>
											<TableCell
												className={`${DATA_TABLE_BODY_TEXT} whitespace-nowrap py-4`}
											>
												<span className="font-medium tabular-nums">
													{group.memberCount}
												</span>
											</TableCell>
											<TableCell
												className={`${DATA_TABLE_BODY_TEXT} whitespace-nowrap py-4`}
											>
												<span className="font-medium tabular-nums">
													{group.roleIds.length}
												</span>
											</TableCell>
											<TableCell className="py-4 text-right">
												{canManage ? (
													<div className={DATA_TABLE_ACTIONS_TRIGGER}>
														<DropdownMenu>
															<DropdownMenuTrigger asChild>
																<Button
																	type="button"
																	variant="ghost"
																	size="icon"
																	className="h-9 w-9 rounded-full shad-no-focus text-slate-500 transition-colors hover:bg-white/30 hover:text-slate-700"
																	aria-label={`Actions for ${group.name}`}
																	onClick={(e) => e.stopPropagation()}
																>
																	<Image
																		src="/assets/icons/dots.svg"
																		alt=""
																		width={34}
																		height={34}
																	/>
																</Button>
															</DropdownMenuTrigger>
															<AppDropdownMenuContent
																align="end"
																className="min-w-[200px]"
															>
																<AppDropdownMenuItem
																	icon={FolderOpen}
																	onSelect={(e) => {
																		e.preventDefault();
																		router.push(
																			`/dashboard/admin/groups/${group.$id}`,
																		);
																	}}
																>
																	Open group
																</AppDropdownMenuItem>
																<AppDropdownMenuItem
																	icon={Pencil}
																	onSelect={(e) => {
																		e.preventDefault();
																		setRenameTarget(group);
																		setRenameName(group.name);
																	}}
																>
																	Rename
																</AppDropdownMenuItem>
																<AppDropdownMenuItem
																	icon={Trash2}
																	tone="danger"
																	onSelect={(e) => {
																		e.preventDefault();
																		setDeleteTarget(group);
																	}}
																>
																	Delete group
																</AppDropdownMenuItem>
															</AppDropdownMenuContent>
														</DropdownMenu>
													</div>
												) : null}
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</CaalmDataTable>
					</CardContent>
				</Card>
			)}

			<AppDialog
				open={createOpen}
				onOpenChange={setCreateOpen}
				icon={<UsersRound className="h-5 w-5" aria-hidden />}
				title="Create group"
				description="Groups let you grant access to many people at once."
				size="form"
				pending={creating}
				footer={
					<>
						<Button
							type="button"
							variant="ghost"
							disabled={creating}
							onClick={() => setCreateOpen(false)}
							className={DIALOG_CANCEL_BTN_CLASS}
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={creating || !newName.trim()}
							onClick={createGroup}
							className="primary-btn px-3 sm:px-4"
						>
							<PendingActionLabel
								pending={creating}
								idleIcon={Plus}
								idleLabel="Create group"
								pendingLabel="Creating…"
							/>
						</Button>
					</>
				}
			>
				<div className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor="group-name" className="text-slate-700">
							Name
						</Label>
						<Input
							id="group-name"
							value={newName}
							onChange={(e) => setNewName(e.target.value)}
							placeholder="e.g. Legal reviewers"
							className="glass-form-control"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="group-description" className="text-slate-700">
							Description
						</Label>
						<Input
							id="group-description"
							value={newDescription}
							onChange={(e) => setNewDescription(e.target.value)}
							placeholder="Short summary of who belongs in this group"
							className="glass-form-control"
						/>
					</div>
				</div>
			</AppDialog>

			<ConfirmDialog
				open={deleteTarget !== null}
				onOpenChange={(open) => {
					if (!open) setDeleteTarget(null);
				}}
				variant="destructive"
				icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
				confirmIcon={<Trash2 className="h-4 w-4" aria-hidden />}
				title="Delete group"
				description={
					deleteTarget
						? `"${deleteTarget.name}" will be removed. Members keep any roles assigned to them directly.`
						: "This group will be removed."
				}
				summaryRows={
					deleteTarget
						? [
								{ label: "Group", value: deleteTarget.name, lead: true },
								{ label: "Members", value: String(deleteTarget.memberCount) },
							]
						: undefined
				}
				confirmLabel="Delete group"
				pendingLabel="Deleting…"
				requireStepUp
				onConfirm={async () => {
					if (!deleteTarget) return;
					const response = await fetch(
						`/api/admin/groups/${deleteTarget.$id}`,
						{ method: "DELETE", headers: orgHeaders },
					);
					const data = await response.json();
					if (!data.success) {
						throw new Error(data.error || "Failed to delete group");
					}
					toast({ title: "Success", description: "Group deleted" });
					setDeleteTarget(null);
					fetchGroups();
				}}
			/>

			<AppDialog
				open={renameTarget !== null}
				onOpenChange={(open) => {
					if (!open) setRenameTarget(null);
				}}
				icon={<Pencil className="h-5 w-5" aria-hidden />}
				title="Rename group"
				description="The new name shows in admin lists and assignment pickers."
				size="form"
				pending={renaming}
				footer={
					<>
						<Button
							type="button"
							variant="ghost"
							className={DIALOG_CANCEL_BTN_CLASS}
							disabled={renaming}
							onClick={() => setRenameTarget(null)}
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={renaming || !renameName.trim()}
							onClick={async () => {
								if (!renameTarget) return;
								setRenaming(true);
								try {
									const response = await fetch(
										`/api/admin/groups/${renameTarget.$id}`,
										{
											method: "PUT",
											headers: {
												"Content-Type": "application/json",
												...orgHeaders,
											},
											body: JSON.stringify({ name: renameName.trim() }),
										},
									);
									const data = await response.json();
									if (!data.success) {
										throw new Error(data.error || "Failed to rename group");
									}
									toast({ title: "Success", description: "Group renamed" });
									setRenameTarget(null);
									void fetchGroups();
								} catch (error) {
									toast({
										title: "Error",
										description: toUserFacingErrorMessage(error),
										variant: "destructive",
									});
								} finally {
									setRenaming(false);
								}
							}}
							className="primary-btn px-3 sm:px-4"
						>
							<PendingActionLabel
								pending={renaming}
								idleLabel="Save name"
								pendingLabel="Saving…"
							/>
						</Button>
					</>
				}
			>
				<div className="space-y-2">
					<Label htmlFor="rename-group-name" className="text-slate-700">
						Name
					</Label>
					<Input
						id="rename-group-name"
						value={renameName}
						onChange={(e) => setRenameName(e.target.value)}
						className="glass-form-control"
					/>
				</div>
			</AppDialog>
		</div>
	);
};

export default GroupsManagement;
