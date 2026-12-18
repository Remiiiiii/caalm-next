"use client";

import { AlertTriangle, Plus, Trash2, UsersRound } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PermissionGate } from "@/components/PermissionGate";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	DATA_TABLE_ACTIONS_HEAD,
	DATA_TABLE_BODY_ROW_CLICKABLE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
	DATA_TABLE_PRIMARY_TITLE,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading";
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
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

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
	const { toast } = useToast();
	const router = useRouter();
	const { orgId } = useOrganization();
	const { permissions } = usePermissions();

	const canManage = permissions.includes(PERMISSIONS.ROLES.MANAGE);
	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const fetchGroups = useCallback(async () => {
		try {
			setLoading(true);
			const response = await fetch("/api/admin/groups", {
				headers: orgHeaders,
			});
			const data = await response.json();
			if (data.success) {
				setGroups(data.data || []);
			} else {
				toast({
					title: "Error",
					description: data.error || "Failed to fetch groups",
					variant: "destructive",
				});
			}
		} catch {
			toast({
				title: "Error",
				description: "Failed to fetch groups",
				variant: "destructive",
			});
		} finally {
			setLoading(false);
		}
	}, [orgHeaders, toast]);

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
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="text-3xl font-bold sidebar-gradient-text">
						User groups
					</h1>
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

			<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
				<Input
					placeholder="Search groups by name..."
					value={searchTerm}
					onChange={(e) => setSearchTerm(e.target.value)}
					className="max-w-md border-white/40 bg-white/40"
				/>
			</div>

			{loading ? (
				<LoadingSpinner
					size="lg"
					label="Loading groups…"
					className="min-h-[200px] !p-0 py-16"
				/>
			) : filteredGroups.length === 0 ? (
				<div className="flex flex-col items-center justify-center text-center py-12 px-4">
					<Image
						src="/assets/icons/no-data.svg"
						alt="No groups found"
						width={250}
						height={250}
						className="mx-auto mb-4"
					/>
					<p className="text-2xl font-bold text-slate-700">OOPS!</p>
					<p className="body-1 text-slate-700">
						{groups.length === 0
							? "No groups yet. Create one to get started."
							: "No groups match your search"}
					</p>
				</div>
			) : (
				<Card className="w-full glass-card border border-white/40 bg-white/30 shadow-lg backdrop-blur">
					<div className="glass-card-cap" />
					<CardContent className="p-6">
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
										Roles granted
									</TableHead>
									<TableHead className={DATA_TABLE_ACTIONS_HEAD}>
										<span className="sr-only">Actions</span>
									</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody className="[&_tr:last-child>td]:border-b-0">
								{filteredGroups.map((group) => (
									<TableRow
										key={group.$id}
										className={DATA_TABLE_BODY_ROW_CLICKABLE}
										onClick={() =>
											router.push(`/dashboard/admin/groups/${group.$id}`)
										}
									>
										<TableCell className="py-4">
											<p className={DATA_TABLE_PRIMARY_TITLE}>{group.name}</p>
										</TableCell>
										<TableCell className="max-w-md py-4">
											<span className={DATA_TABLE_BODY_TEXT}>
												{group.description?.trim() ? group.description : "—"}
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
												<Button
													type="button"
													variant="ghost"
													size="icon"
													className="h-9 w-9 rounded-full text-slate-500 hover:bg-white/30 hover:text-slate-700"
													aria-label={`Delete ${group.name}`}
													onClick={(e) => {
														e.stopPropagation();
														setDeleteTarget(group);
													}}
												>
													<Trash2 className="h-4 w-4" />
												</Button>
											) : null}
										</TableCell>
									</TableRow>
								))}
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
						>
							Cancel
						</Button>
						<Button
							type="button"
							disabled={creating || !newName.trim()}
							onClick={createGroup}
							className="primary-btn px-3 sm:px-4"
						>
							<Plus className="h-4 w-4" />
							{creating ? "Creating…" : "Create group"}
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
							className="border-white/40 bg-white/40"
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
							className="border-white/40 bg-white/40"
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
		</div>
	);
};

export default GroupsManagement;
