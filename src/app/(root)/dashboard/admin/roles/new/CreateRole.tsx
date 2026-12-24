"use client";

import {
	ArrowLeft,
	ArrowRight,
	Briefcase,
	Copy,
	Eye,
	FilePlus,
	FileSearch,
	FolderOpen,
	Info,
	Trash2,
	Monitor,
	PenLine,
	Save,
	Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PermissionSelector from "@/components/admin/PermissionSelector";
import { PermissionGate } from "@/components/PermissionGate";
import SaveProgressCard from "@/components/SaveProgressCard";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { PERMISSIONS } from "@/constants/permissions";
import {
	getRoleTemplate,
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

type RoleDraftSummary = {
	$id: string;
	name: string;
	description: string;
	permissionKeys: string[];
	templateId: string;
	cloneFromRoleId: string;
	lastSavedAt: string;
};

const TYPE_SELECT_LABEL =
	"mb-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400";
const TYPE_SELECT_ICON_TILE =
	"flex shrink-0 items-center justify-center rounded-[9px] border border-navy-blue/[.12] bg-navy-blue/[.07]";

const TEMPLATE_ICONS: Record<RoleTemplateId, typeof FilePlus> = {
	blank: FilePlus,
	viewer: Eye,
	contract_reviewer: FileSearch,
	executive: Briefcase,
	department_manager: Users,
	content_creator: PenLine,
	it_operator: Monitor,
};

function adminQuery(orgId: string | null | undefined) {
	const q = new URLSearchParams();
	if (orgId?.trim()) q.set("orgId", orgId.trim());
	const s = q.toString();
	return s ? `?${s}` : "";
}

function isRoleTemplateId(value: string): value is RoleTemplateId {
	return ROLE_TEMPLATES.some((template) => template.id === value);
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
					<Skeleton className="h-5 w-32" />
					<Skeleton className="h-4 w-64" />
					<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
					</div>
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{Array.from({ length: 6 }).map((_, i) => (
							<Skeleton key={`tpl-sk-${i}`} className="h-28 w-full rounded-xl" />
						))}
					</div>
				</GlassCardSkeleton>
				<GlassCardSkeleton>
					<Skeleton className="h-5 w-28" />
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-40 w-full" />
				</GlassCardSkeleton>
			</div>
		</div>
	);
}

const CreateRole = ({
	cloneFromRoleId,
	draftId,
}: {
	cloneFromRoleId?: string;
	draftId?: string;
}) => {
	const isClone = Boolean(cloneFromRoleId) && !draftId;
	const [permissions, setPermissions] = useState<Permission[]>([]);
	const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(
		new Set(),
	);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [savingDraft, setSavingDraft] = useState(false);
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
	const [manualEdits, setManualEdits] = useState(false);
	const [backConfirmOpen, setBackConfirmOpen] = useState(false);
	const [pendingTemplate, setPendingTemplate] = useState<RoleTemplateId | null>(
		null,
	);
	const [drafts, setDrafts] = useState<RoleDraftSummary[]>([]);
	const [draftsOpen, setDraftsOpen] = useState(false);
	const [currentDraftId, setCurrentDraftId] = useState<string | null>(
		draftId || null,
	);
	const [draftLoading, setDraftLoading] = useState(Boolean(draftId));
	const [draftError, setDraftError] = useState(false);
	const [draftToDelete, setDraftToDelete] = useState<string | null>(null);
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
		setManualEdits(false);
		if (id !== "blank") {
			setFormData((prev) => ({
				name: prev.name.trim() ? prev.name : template.name,
				description: prev.description.trim()
					? prev.description
					: template.description,
			}));
		}
	};

	// Confirm before a template throws away cloned or hand-edited permissions.
	const requestTemplate = (id: RoleTemplateId) => {
		const replacingLiveSet =
			(isClone && selectedPermissions.size > 0) ||
			(manualEdits && selectedPermissions.size > 0);
		if (replacingLiveSet) {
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

	const fetchDrafts = useCallback(async () => {
		try {
			const response = await fetch(
				`/api/admin/roles/drafts${adminQuery(orgId)}`,
				{
					headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
				},
			);
			const data = await response.json();
			if (data.success && Array.isArray(data.data)) {
				setDrafts(data.data as RoleDraftSummary[]);
			}
		} catch {
			// Drafts are optional on this page. A list miss should not block create.
		}
	}, [orgId]);

	useEffect(() => {
		void fetchDrafts();
	}, [fetchDrafts]);

	const applyDraft = useCallback((draft: RoleDraftSummary) => {
		setCurrentDraftId(draft.$id);
		setFormData({
			name: draft.name || "",
			description: draft.description || "",
		});
		setSelectedPermissions(new Set(draft.permissionKeys || []));
		setTemplateId(
			draft.templateId && isRoleTemplateId(draft.templateId)
				? draft.templateId
				: null,
		);
		if (draft.cloneFromRoleId) {
			setClonedFromName(draft.name || "saved draft");
			setClonedCount(draft.permissionKeys.length);
		}
		setDirty(false);
		setManualEdits(false);
		setDraftsOpen(false);
	}, []);

	const loadDraft = useCallback(async () => {
		if (!draftId) return;
		setDraftLoading(true);
		setDraftError(false);
		try {
			const response = await fetch(
				`/api/admin/roles/drafts${adminQuery(orgId)}${
					adminQuery(orgId) ? "&" : "?"
				}draftId=${encodeURIComponent(draftId)}`,
				{
					headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
				},
			);
			const data = await response.json();
			if (!data.success || !data.data?.$id) {
				throw new Error(data.error || "Could not load the role draft");
			}
			applyDraft(data.data as RoleDraftSummary);
		} catch (error) {
			setDraftError(true);
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(
					error,
					"Could not load the role draft",
				),
				variant: "destructive",
			});
		} finally {
			setDraftLoading(false);
		}
	}, [applyDraft, draftId, orgId, toast]);

	useEffect(() => {
		void loadDraft();
	}, [loadDraft]);

	// Clone: start from an existing role's description and permissions.
	const loadClone = useCallback(async () => {
		if (!cloneFromRoleId || draftId) return;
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
	}, [cloneFromRoleId, draftId, orgId, toast]);

	useEffect(() => {
		void loadClone();
	}, [loadClone]);

	const handleSelectionChange = (next: Set<string>) => {
		setSelectedPermissions(next);
		setDirty(true);
		setManualEdits(true);
	};

	const handleBack = () => {
		if (dirty) {
			setBackConfirmOpen(true);
			return;
		}
		router.push("/settings/roles");
	};

	const saveDraft = async () => {
		try {
			setSavingDraft(true);
			const response = await fetch(`/api/admin/roles/drafts${adminQuery(orgId)}`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					...(orgId?.trim() ? { "x-org-id": orgId.trim() } : {}),
				},
				body: JSON.stringify({
					draftId: currentDraftId,
					name: formData.name,
					description: formData.description,
					permissionKeys: Array.from(selectedPermissions),
					templateId,
					cloneFromRoleId: cloneFromRoleId || "",
				}),
			});
			const data = await response.json();
			if (!data.success || !data.data?.$id) {
				throw new Error(data.error || "Could not save this role draft");
			}
			setCurrentDraftId(data.data.$id);
			setDirty(false);
			await fetchDrafts();
			toast({
				title: "Draft saved",
				description: "You can leave and continue this role later.",
			});
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(
					error,
					"Could not save this role draft. Please try again.",
				),
				variant: "destructive",
			});
		} finally {
			setSavingDraft(false);
		}
	};

	const deleteDraft = async (id: string) => {
		try {
			const response = await fetch(
				`/api/admin/roles/drafts${adminQuery(orgId)}${
					adminQuery(orgId) ? "&" : "?"
				}draftId=${encodeURIComponent(id)}`,
				{
					method: "DELETE",
					headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
				},
			);
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Could not delete this role draft");
			}
			if (currentDraftId === id) setCurrentDraftId(null);
			await fetchDrafts();
			toast({ title: "Draft deleted" });
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(
					error,
					"Could not delete this role draft. Please try again.",
				),
				variant: "destructive",
			});
		}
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
				if (currentDraftId) {
					await fetch(`/api/admin/roles/drafts${adminQuery(orgId)}`, {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							...(orgId?.trim() ? { "x-org-id": orgId.trim() } : {}),
						},
						body: JSON.stringify({
							draftId: currentDraftId,
							name: formData.name,
							description: formData.description,
							permissionKeys: Array.from(selectedPermissions),
							templateId,
							cloneFromRoleId: cloneFromRoleId || "",
							isCompleted: true,
						}),
					}).catch(() => undefined);
				}
				toast({
					title: "Success",
					description: "Role created successfully",
				});
				setDirty(false);
				router.push("/settings/roles");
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

	const selectedTemplate =
		templateId && templateId !== "blank" ? getRoleTemplate(templateId) : null;

	if (isClone && cloneError) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<Button
					variant="ghost"
					size="sm"
					className="mb-4 shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
					onClick={() => router.push("/settings/roles")}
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

	if (draftId && draftError) {
		return (
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
				<Button
					variant="ghost"
					size="sm"
					className="mb-4 shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
					onClick={() => router.push("/settings/roles")}
				>
					<ArrowLeft className="h-4 w-4" />
					Back
				</Button>
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center gap-3 py-16 text-center">
						<p className="h5 sidebar-gradient-text">
							We couldn't load that role draft
						</p>
						<p className="body-2 max-w-md text-slate-600">
							Check your connection and try again.
						</p>
						<Button
							type="button"
							className="primary-btn"
							onClick={() => void loadDraft()}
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
					onClick={() => router.push("/settings/roles")}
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

	if (loading || (isClone && cloneLoading) || (draftId && draftLoading)) {
		return (
			<CreateRoleSkeleton
				label={
					draftId
						? "Opening draft…"
						: isClone
							? "Copying role…"
							: "Loading permissions…"
				}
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
					<Copy className="mt-0.5 h-4 w-4 shrink-0 text-navy-blue" aria-hidden />
					<p>
						Cloned from &ldquo;{clonedFromName}&rdquo; with {clonedCount}{" "}
						{clonedCount === 1 ? "permission" : "permissions"}. Saving creates a
						new custom role and leaves &ldquo;{clonedFromName}&rdquo; unchanged.
					</p>
				</div>
			) : null}

			{selectedTemplate ? (
				<div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-blue/30 bg-blue/10 p-3 text-sm text-slate-700">
					<p>
						Based on <span className="font-semibold">{selectedTemplate.name}</span>
						. {selectedTemplate.permissionKeys.length}{" "}
						{selectedTemplate.permissionKeys.length === 1
							? "permission was"
							: "permissions were"}{" "}
						pre-selected below.
					</p>
					<button
						type="button"
						className="text-sm font-medium text-navy-blue hover:underline"
						onClick={() => {
							setTemplateId(null);
							setDirty(true);
						}}
					>
						Clear template
					</button>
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
					<Card className="glass-card w-full">
						<div className="glass-card-cap" />
						<CardContent className="space-y-6 p-4 sm:p-6">
							<div>
								<h2 className="h5 sidebar-gradient-text">Role details</h2>
								<p className="mt-1 text-sm text-slate-600">
									These fields identify the role for admins and in assignment
									pickers.
								</p>
							</div>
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

							<div>
								<h2 className="h5 sidebar-gradient-text">
									Start from a template
								</h2>
								<p className="mt-1 text-sm text-slate-600">
									Pick a job-shaped starting point, then fine-tune permissions
									below.
								</p>
							</div>

							<div>
								<p className={TYPE_SELECT_LABEL}>Saved drafts</p>
								<div
									role="button"
									tabIndex={0}
									aria-label={`Drafts — ${drafts.length === 0 ? "No drafts saved" : `${drafts.length} draft${drafts.length === 1 ? "" : "s"}`}`}
									className={cn(
										"group mb-[18px] flex cursor-pointer items-center gap-3.5 rounded-xl border-[1.5px] border-slate-200 bg-white/80 px-4 py-3.5 transition-[border-color,background-color,box-shadow] duration-200",
										"hover:border-[#078fab] hover:bg-[#078fab]/[.04] hover:shadow-[0_2px_12px_rgba(7,143,171,0.10)]",
										"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#078fab]",
									)}
									onClick={() => {
										void fetchDrafts();
										setDraftsOpen((open) => !open);
									}}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.preventDefault();
											void fetchDrafts();
											setDraftsOpen((open) => !open);
										}
									}}
								>
									<div className={cn(TYPE_SELECT_ICON_TILE, "h-9 w-9")}>
										<FolderOpen
											className="h-[17px] w-[17px] text-navy-blue"
											aria-hidden
										/>
									</div>
									<div className="min-w-0 flex-1">
										<p className="text-sm font-bold text-navy-blue">Drafts</p>
										<p className="text-xs leading-snug text-slate-500">
											Resume a role you started earlier and pick up where you
											left off
										</p>
									</div>
									<span className="flex shrink-0 items-center gap-1.5 text-[11.5px] font-semibold text-slate-400">
										<Info className="h-3 w-3" aria-hidden />
										{drafts.length === 0
											? "No drafts saved"
											: `${drafts.length} draft${drafts.length === 1 ? "" : "s"}`}
									</span>
								</div>

								{draftsOpen ? (
									<div className="mb-4 space-y-2">
										{drafts.length === 0 ? (
											<p className="text-sm text-slate-600">
												No saved drafts yet. Use Save Progress to keep this role
												and finish it later.
											</p>
										) : (
											drafts.map((draft) => (
												<div
													key={draft.$id}
													className="flex items-center justify-between gap-3 rounded-xl border-[1.5px] border-slate-200 bg-white/80 px-4 py-3"
												>
													<div className="min-w-0">
														<p className="truncate text-sm font-bold text-navy-blue">
															{draft.name.trim() || "Untitled role"}
														</p>
														<p className="text-xs text-slate-500">
															{draft.permissionKeys.length}{" "}
															{draft.permissionKeys.length === 1
																? "permission"
																: "permissions"}
														</p>
													</div>
													<div className="flex shrink-0 items-center gap-2">
														<Button
															type="button"
															variant="ghost"
															className="text-slate-600"
															onClick={() => applyDraft(draft)}
														>
															Continue
														</Button>
														<Button
															type="button"
															className="delete-btn px-3"
															onClick={() => setDraftToDelete(draft.$id)}
														>
															<Trash2 className="h-4 w-4" />
															Delete
														</Button>
													</div>
												</div>
											))
										)}
									</div>
								) : null}

								<p className={TYPE_SELECT_LABEL}>Role templates</p>
								<div
									className={cn(
										ROLE_TEMPLATES.length > 9 &&
											"max-h-[32rem] overflow-y-hidden hover:overflow-y-auto focus-within:overflow-y-auto",
									)}
								>
								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
									{ROLE_TEMPLATES.map((template) => {
										const IconComponent = TEMPLATE_ICONS[template.id];
										const selected = templateId === template.id;
										return (
											<div
												key={template.id}
												role="button"
												tabIndex={0}
												aria-pressed={selected}
												aria-label={`${template.name} — ${template.permissionKeys.length} permissions`}
												className={cn(
													"group flex flex-col rounded-xl border-[1.5px] border-slate-200 bg-white/80 px-3.5 pb-3 pt-3.5 transition-[border-color,background-color,box-shadow] duration-200",
													"cursor-pointer hover:border-[#078fab] hover:bg-[#078fab]/[.04] hover:shadow-[0_2px_12px_rgba(7,143,171,0.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#078fab]",
													selected &&
														"border-[#078fab] bg-[#078fab]/[.04] shadow-[0_2px_12px_rgba(7,143,171,0.10)]",
												)}
												onClick={() => requestTemplate(template.id)}
												onKeyDown={(e) => {
													if (e.key === "Enter" || e.key === " ") {
														e.preventDefault();
														requestTemplate(template.id);
													}
												}}
											>
												<div
													className={cn(
														TYPE_SELECT_ICON_TILE,
														"mb-2.5 h-8 w-8 rounded-lg",
													)}
												>
													<IconComponent
														className="h-4 w-4 text-navy-blue"
														aria-hidden
													/>
												</div>
												<h3 className="mb-[5px] text-[13.5px] font-bold leading-tight text-navy-blue">
													{template.name}
												</h3>
												<p className="flex-1 text-[11.5px] leading-normal text-slate-500">
													{template.description}
												</p>
												<div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2">
													<span className="text-[11px] font-semibold text-slate-400">
														{template.permissionKeys.length} permissions
													</span>
													<span
														className="flex h-5 w-5 items-center justify-center rounded-[5px] bg-[#078fab]/[.08] text-[#078fab] transition-[transform,background-color] duration-200 group-hover:translate-x-0.5 group-hover:bg-[#078fab]/[.16]"
														aria-hidden
													>
														<ArrowRight className="h-2.5 w-2.5" />
													</span>
												</div>
											</div>
										);
									})}
								</div>
								</div>
							</div>

							<SaveProgressCard
								onSave={() => void saveDraft()}
								isSaving={savingDraft}
								description="Save this role now and come back later to finish it."
							/>
						</CardContent>
					</Card>

					<Card className="glass-card w-full">
						<div className="glass-card-cap" />
						<CardContent className="p-4 sm:p-6">
							<div className="mb-4">
								<h2 className="h5 sidebar-gradient-text">Permissions</h2>
								<p className="mt-1 text-sm text-slate-600">
									Permissions control what actions users assigned to a role can
									perform within the system. Only toggled items will be granted.
								</p>
							</div>
							<div className="max-h-[70vh] overflow-y-auto pr-2">
								<PermissionSelector
									permissions={permissions}
									selectedPermissions={selectedPermissions}
									onSelectionChange={handleSelectionChange}
									disabled={saving}
								/>
							</div>
							<div className="mt-4 flex items-center justify-between gap-3 rounded-[10px] border border-slate-100 bg-slate-50/90 px-3.5 py-3">
								<div className="min-w-0 flex-1">
									<p className="text-xs font-bold text-slate-700">
										{summaryPhrase}
									</p>
									<p className="text-[11px] text-slate-400">
										Create this role to grant the selected permissions.
									</p>
								</div>
								<Button
									type="button"
									onClick={() => void handleSave()}
									disabled={saving || !formData.name.trim()}
									className="btn-primary shrink-0 gap-1.5"
								>
									<PendingActionLabel
										pending={saving}
										idleIcon={Save}
										idleLabel="Create role"
										pendingLabel="Creating…"
										iconClassName="h-[13px] w-[13px]"
									/>
								</Button>
							</div>
						</CardContent>
					</Card>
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
					router.push("/settings/roles");
				}}
			/>

			<ConfirmDialog
				open={pendingTemplate !== null}
				onOpenChange={(open) => {
					if (!open) setPendingTemplate(null);
				}}
				icon={<Copy className="h-5 w-5" aria-hidden />}
				title="Replace current permissions?"
				description={`This replaces the ${selectedPermissions.size} ${
					selectedPermissions.size === 1 ? "permission" : "permissions"
				} currently selected with the template's set.`}
				confirmLabel="Replace"
				requireStepUp={false}
				onConfirm={async () => {
					if (pendingTemplate) applyTemplate(pendingTemplate);
					setPendingTemplate(null);
				}}
			/>

			<ConfirmDialog
				open={draftToDelete !== null}
				onOpenChange={(open) => {
					if (!open) setDraftToDelete(null);
				}}
				icon={<FolderOpen className="h-5 w-5" aria-hidden />}
				title="Delete this draft?"
				description="This saved role draft will be removed. You cannot undo this."
				confirmLabel="Delete"
				requireStepUp={false}
				onConfirm={async () => {
					if (draftToDelete) await deleteDraft(draftToDelete);
					setDraftToDelete(null);
				}}
			/>
		</div>
	);
};

export default CreateRole;
