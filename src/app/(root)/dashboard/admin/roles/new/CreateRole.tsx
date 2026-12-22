"use client";

import { ArrowLeft, Copy, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PermissionSelector from "@/components/admin/PermissionSelector";
import { PermissionGate } from "@/components/PermissionGate";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { PERMISSIONS } from "@/constants/permissions";
import {
	ROLE_TEMPLATES,
	type RoleTemplateId,
} from "@/constants/role-templates";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cloneRoleName } from "@/lib/rbac/role-admin-helpers";
import { cn } from "@/lib/utils";

interface Permission {
	$id: string;
	key: string;
	name: string;
	category: string;
	description?: string;
}

function adminQuery(orgId: string | null | undefined) {
	const q = new URLSearchParams();
	if (orgId?.trim()) q.set("orgId", orgId.trim());
	const s = q.toString();
	return s ? `?${s}` : "";
}

/** Skeleton that mirrors the create/clone form (details, templates, picker). */
function CreateRoleSkeleton({ label }: { label: string }) {
	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
			<Skeleton className="mb-4 h-8 w-20" />
			<Skeleton className="h-9 w-48" />
			<p className="mt-2 text-sm text-slate-600">{label}</p>
			<div className="mt-8 space-y-8">
				<GlassCardSkeleton>
					<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
					</div>
				</GlassCardSkeleton>
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{Array.from({ length: 6 }).map((_, i) => (
						<Skeleton key={`tpl-sk-${i}`} className="h-24 w-full rounded-lg" />
					))}
				</div>
				<GlassCardSkeleton>
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-40 w-full" />
				</GlassCardSkeleton>
			</div>
		</div>
	);
}

const CreateRole = ({ cloneFromRoleId }: { cloneFromRoleId?: string }) => {
	const isClone = Boolean(cloneFromRoleId);
	const [permissions, setPermissions] = useState<Permission[]>([]);
	const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(
		new Set(),
	);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [formData, setFormData] = useState({
		name: "",
		description: "",
	});
	// In clone mode no template is "selected" — the live set comes from the
	// source role, so a highlighted Blank would misrepresent it.
	const [templateId, setTemplateId] = useState<RoleTemplateId | null>(
		isClone ? null : "blank",
	);
	const [clonedFromName, setClonedFromName] = useState<string | null>(null);
	const [clonedCount, setClonedCount] = useState(0);
	const [cloneLoading, setCloneLoading] = useState(isClone);
	const [cloneError, setCloneError] = useState(false);
	const [catalogError, setCatalogError] = useState(false);
	const [dirty, setDirty] = useState(false);
	const [backConfirmOpen, setBackConfirmOpen] = useState(false);
	const [pendingTemplate, setPendingTemplate] = useState<RoleTemplateId | null>(
		null,
	);
	const { toast } = useToast();
	const { ensureStepUp } = useStepUp();
	const router = useRouter();
	const { orgId } = useOrganization();
	const catalogRequestSeq = useRef(0);

	const applyTemplate = (id: RoleTemplateId) => {
		const template = ROLE_TEMPLATES.find((t) => t.id === id);
		if (!template) return;
		setTemplateId(id);
		setSelectedPermissions(new Set(template.permissionKeys));
		setDirty(true);
		if (id !== "blank") {
			setFormData((prev) => ({
				name: prev.name.trim() ? prev.name : template.name,
				description: prev.description.trim()
					? prev.description
					: template.description,
			}));
		}
	};

	// In clone mode, swapping to a template throws away the copied permissions,
	// so ask first and name what is lost.
	const requestTemplate = (id: RoleTemplateId) => {
		if (isClone && selectedPermissions.size > 0) {
			setPendingTemplate(id);
			return;
		}
		applyTemplate(id);
	};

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

	const fetchPermissions = useCallback(async () => {
		const seq = ++catalogRequestSeq.current;
		try {
			setLoading(true);
			setCatalogError(false);
			const response = await fetch(
				`/api/admin/permissions${adminQuery(orgId)}`,
				{
					headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
				},
			);
			const data = await response.json();
			if (seq !== catalogRequestSeq.current) return;

			if (data.success) {
				setPermissions(data.data.all || []);
			} else {
				setCatalogError(true);
				toast({
					title: "Error",
					description: toUserFacingErrorMessage(
						data.error,
						"Could not load the permission catalog",
					),
					variant: "destructive",
				});
			}
		} catch (error) {
			if (seq !== catalogRequestSeq.current) return;
			setCatalogError(true);
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(
					error,
					"Could not load the permission catalog",
				),
				variant: "destructive",
			});
		} finally {
			if (seq === catalogRequestSeq.current) setLoading(false);
		}
	}, [orgId, toast]);

	useEffect(() => {
		void fetchPermissions();
	}, [fetchPermissions]);

	// Clone: start from an existing role's description and permissions.
	const loadClone = useCallback(async () => {
		if (!cloneFromRoleId) return;
		setCloneLoading(true);
		setCloneError(false);
		try {
			const response = await fetch(
				`/api/admin/roles/${encodeURIComponent(cloneFromRoleId)}`,
				{
					headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
				},
			);
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Could not load the role to clone");
			}
			const source = data.data.role as { name: string; description?: string };
			const keys = (data.data.permissions as unknown[]).filter(
				(k): k is string => typeof k === "string",
			);
			setClonedFromName(source.name);
			setClonedCount(keys.length);
			setFormData({
				name: cloneRoleName(source.name),
				description: source.description || "",
			});
			setSelectedPermissions(new Set(keys));
		} catch (error) {
			setCloneError(true);
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(
					error,
					"Could not load the role to clone",
				),
				variant: "destructive",
			});
		} finally {
			setCloneLoading(false);
		}
	}, [cloneFromRoleId, orgId, toast]);

	useEffect(() => {
		void loadClone();
	}, [loadClone]);

	const handleSelectionChange = (next: Set<string>) => {
		setSelectedPermissions(next);
		setDirty(true);
	};

	const handleBack = () => {
		if (dirty) {
			setBackConfirmOpen(true);
			return;
		}
		router.push("/dashboard/admin/roles");
	};

	const handleSave = async () => {
		if (!formData.name.trim()) {
			toast({
				title: "Error",
				description: "Role name is required",
				variant: "destructive",
			});
			return;
		}

		try {
			setSaving(true);
			if (!(await ensureStepUp())) {
				setSaving(false);
				return;
			}
			const response = await fetch(`/api/admin/roles${adminQuery(orgId)}`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					...(orgId?.trim() ? { "x-org-id": orgId.trim() } : {}),
				},
				body: JSON.stringify({
					name: formData.name,
					description: formData.description,
					orgId: orgId || null,
					permissionKeys: Array.from(selectedPermissions),
				}),
			});

			const data = await response.json();

			if (data.success) {
				toast({
					title: "Success",
					description: "Role created successfully",
				});
				setDirty(false);
				router.push("/dashboard/admin/roles");
			} else {
				toast({
					title: "Error",
					description: data.error || "Failed to create role",
					variant: "destructive",
				});
			}
		} catch {
			toast({
				title: "Error",
				description: "Failed to create role",
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	const summaryPhrase = (() => {
		const { count, groupCount } = selectionSummary;
		const p = count === 1 ? "permission" : "permissions";
		const g = groupCount === 1 ? "group" : "groups";
		return `Selected: ${count} ${p} across ${groupCount} ${g}`;
	})();

	if (isClone && cloneError) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<Button
					variant="ghost"
					size="sm"
					className="mb-4 shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
					onClick={() => router.push("/dashboard/admin/roles")}
				>
					<ArrowLeft className="h-4 w-4" />
					Back
				</Button>
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center gap-3 py-16 text-center">
						<p className="h5 sidebar-gradient-text">
							We couldn't load the role to clone
						</p>
						<p className="body-2 max-w-md text-slate-600">
							Check your connection and try again.
						</p>
						<Button
							type="button"
							className="primary-btn"
							onClick={() => void loadClone()}
						>
							Try again
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	if (catalogError) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<Button
					variant="ghost"
					size="sm"
					className="mb-4 shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
					onClick={() => router.push("/dashboard/admin/roles")}
				>
					<ArrowLeft className="h-4 w-4" />
					Back
				</Button>
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center gap-3 py-16 text-center">
						<p className="h5 sidebar-gradient-text">
							We couldn't load the permission catalog
						</p>
						<p className="body-2 max-w-md text-slate-600">
							Check your connection and try again.
						</p>
						<Button
							type="button"
							className="primary-btn"
							onClick={() => void fetchPermissions()}
						>
							Try again
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	if (loading || (isClone && cloneLoading)) {
		return (
			<CreateRoleSkeleton
				label={isClone ? "Copying role…" : "Loading permissions…"}
			/>
		);
	}

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="mb-4 shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
				onClick={handleBack}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>
			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div className="flex flex-col gap-3 sm:flex-row sm:items-start">
					<div>
						<h1 className="h1 sidebar-gradient-text">
							{isClone ? "Clone role" : "Create role"}
						</h1>
						<p className="mt-2 text-sm text-slate-600 sm:text-base">
							{isClone
								? "Rename it and adjust permissions, then save as a new custom role."
								: "Define a name and description, then choose permissions from your organization's catalog."}
						</p>
					</div>
				</div>
			</div>

			{isClone && clonedFromName ? (
				<div className="mt-4 flex items-start gap-2 rounded-lg border border-blue/30 bg-blue/10 p-3 text-sm text-slate-700">
					<Copy className="mt-0.5 h-4 w-4 shrink-0 text-blueInk" aria-hidden />
					<p>
						Cloned from &ldquo;{clonedFromName}&rdquo; with {clonedCount}{" "}
						{clonedCount === 1 ? "permission" : "permissions"}. Saving creates a
						new custom role and leaves &ldquo;{clonedFromName}&rdquo; unchanged.
					</p>
				</div>
			) : null}

			<PermissionGate
				permission={PERMISSIONS.ROLES.MANAGE}
				fallback={
					<p className="body-2 py-10 text-center text-slate-600">
						You don&apos;t have permission to create roles.
					</p>
				}
			>
				<div className="mt-8 space-y-8">
					<section className="space-y-3">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Role details
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								These fields identify the role for admins and in assignment
								pickers.
							</p>
						</div>
						<Card className="glass-card w-full">
							<div className="glass-card-cap" />
							<CardContent className="p-4 sm:p-6">
								<div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-end">
									<div className="space-y-2">
										<Label htmlFor="name" className="text-slate-700">
											Name *
										</Label>
										<Input
											id="name"
											value={formData.name}
											onChange={(e) => {
												setFormData({ ...formData, name: e.target.value });
												setDirty(true);
											}}
											placeholder="e.g. Project manager"
											className="glass-form-control"
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="description" className="text-slate-700">
											Description
										</Label>
										<Input
											id="description"
											value={formData.description}
											onChange={(e) => {
												setFormData({
													...formData,
													description: e.target.value,
												});
												setDirty(true);
											}}
											placeholder="Short summary of what this role is for"
											className="glass-form-control"
										/>
									</div>
								</div>
							</CardContent>
						</Card>
					</section>

					<section className="space-y-3">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Start from a template
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								Pick a job-shaped starting point, then fine-tune permissions
								below.
							</p>
						</div>
						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
							{ROLE_TEMPLATES.map((template) => (
								<button
									key={template.id}
									type="button"
									onClick={() => requestTemplate(template.id)}
									className={cn(
										"glass-card interactive-glass-card p-4 text-left",
										templateId === template.id &&
											"ring-2 ring-blueInk/40",
									)}
								>
									<div className="glass-card-cap" />
									<p className="text-sm font-semibold text-slate-700">
										{template.name}
									</p>
									<p className="mt-1 text-xs text-slate-600">
										{template.description}
									</p>
									<p className="mt-2 text-[11px] font-medium text-blueInk">
										{template.permissionKeys.length} permissions
									</p>
								</button>
							))}
						</div>
					</section>

					<section className="space-y-3">
						<div>
							<h2 className="text-xl font-semibold sidebar-gradient-text">
								Permissions
							</h2>
							<p className="mt-1 text-sm text-slate-600">
								Permissions control what actions users assigned to a role can
								perform within the system. Only toggled items will be granted.
							</p>
						</div>
						<Card className="glass-card w-full">
							<div className="glass-card-cap" />
							<CardContent className="p-4 sm:p-6">
								<div className="max-h-[70vh] overflow-y-auto pr-2">
									<PermissionSelector
										permissions={permissions}
										selectedPermissions={selectedPermissions}
										onSelectionChange={handleSelectionChange}
										disabled={saving}
									/>
								</div>
							</CardContent>
						</Card>
					</section>

					<footer className="flex flex-col gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
						<p className="text-sm text-slate-600">{summaryPhrase}</p>
						<Button
							type="button"
							onClick={() => void handleSave()}
							disabled={saving || !formData.name.trim()}
							className="primary-btn w-full sm:w-auto sm:shrink-0"
						>
							<Save className="h-4 w-4" />
							{saving ? "Creating role…" : "Create role"}
						</Button>
					</footer>
				</div>
			</PermissionGate>

			<ConfirmDialog
				open={backConfirmOpen}
				onOpenChange={setBackConfirmOpen}
				icon={<ArrowLeft className="h-5 w-5" aria-hidden />}
				title="Leave without saving?"
				description="You have unsaved changes. Leaving now discards them."
				confirmLabel="Leave"
				requireStepUp={false}
				onConfirm={async () => {
					setDirty(false);
					router.push("/dashboard/admin/roles");
				}}
			/>

			<ConfirmDialog
				open={pendingTemplate !== null}
				onOpenChange={(open) => {
					if (!open) setPendingTemplate(null);
				}}
				icon={<Copy className="h-5 w-5" aria-hidden />}
				title="Replace cloned permissions?"
				description={`This replaces the ${clonedCount} ${
					clonedCount === 1 ? "permission" : "permissions"
				} copied from "${clonedFromName ?? "the source role"}" with the template's set.`}
				confirmLabel="Replace"
				requireStepUp={false}
				onConfirm={async () => {
					if (pendingTemplate) applyTemplate(pendingTemplate);
					setPendingTemplate(null);
				}}
			/>
		</div>
	);
};

export default CreateRole;
