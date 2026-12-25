"use client";

import {
	BrickWall,
	Building2,
	CircleCheck,
	CreditCard,
	MapPinned,
	Palette,
	Save,
	ShieldCheck,
	ShieldUser,
	TriangleAlert,
	UsersCollaboration,
	Webhook,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import { PermissionGate } from "@/components/PermissionGate";
import { ApprovalDelegationsManager } from "@/components/settings/ApprovalDelegationsManager";
import { ApprovalSlaPoliciesManager } from "@/components/settings/ApprovalSlaPoliciesManager";
import { ApprovalWorkflowTemplatesManager } from "@/components/settings/ApprovalWorkflowTemplatesManager";
import { OrganizationLogoUploader } from "@/components/settings/OrganizationLogoUploader";
import { OrgStructureManager } from "@/components/settings/OrgStructureManager";
import { SecurityEvidencePackCard } from "@/components/settings/SecurityEvidencePackCard";
import { TenantDataExportCard } from "@/components/settings/TenantDataExportCard";
import { TenantDeletionCard } from "@/components/settings/TenantDeletionCard";
import { TimezoneSelect } from "@/components/settings/TimezoneSelect";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import { Card as GlassCard } from "@/components/ui/card";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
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
import { DEPARTMENT_COMPLIANCE_TARGET } from "@/lib/dashboard/department-performance";
import { resolveOrgLogoFileId } from "@/lib/organizations/org-logo";
import {
	firstOrgProfileErrors,
	type OrganizationProfileForm,
	organizationProfileFormSchema,
} from "@/lib/rbac/organization-profile.schema";
import type { Organization } from "@/lib/rbac/organizations";
import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import { fetcher } from "@/lib/swr-config";
import { cn } from "@/lib/utils";

const FIELD_INPUT_CLASS = "glass-form-control";

type OrgSettingsTab =
	| "profile"
	| "branding"
	| "address"
	| "limits"
	| "structure"
	| "approval-sla"
	| "approval-routing"
	| "approval-delegation"
	| "data-portability";

type SidebarItem = {
	id: OrgSettingsTab | "security" | "billing" | "integrations";
	label: string;
	icon: typeof Building2;
	href?: string;
	complete?: boolean;
	danger?: boolean;
};

function FieldError({ id, message }: { id: string; message?: string }) {
	if (!message) return null;
	return (
		<p id={id} className="text-xs text-red" role="alert">
			{message}
		</p>
	);
}

function FieldLabel({
	htmlFor,
	children,
	required,
}: {
	htmlFor?: string;
	children: string;
	required: boolean;
}) {
	return (
		<div className="flex items-center gap-2">
			<Label htmlFor={htmlFor} className="text-sm font-medium text-slate-700">
				{children}
			</Label>
			<span className="text-xs text-slate-500">
				{required ? "Required" : "Optional"}
			</span>
		</div>
	);
}

function FormSection({
	title,
	description,
	children,
}: {
	title: string;
	description: string;
	children: ReactNode;
}) {
	return (
		<section className="min-w-0 space-y-4 rounded-xl border border-slate-300/80 bg-white/75 p-4 sm:p-5">
			<div className="space-y-1">
				<p className="text-sm font-medium uppercase tracking-[0.1em] text-slate-700">
					{title}
				</p>
				<p className="text-sm text-slate-600">{description}</p>
			</div>
			{children}
		</section>
	);
}

interface OrgResponse {
	success: boolean;
	data: { organization: Organization };
}

export default function OrganizationSettingsPage() {
	const { orgId, refreshOrgProfile } = useOrganization();
	const { permissions, loading: permissionsLoading } = usePermissions();
	const { toast } = useToast();
	const { ensureStepUp } = useStepUp();
	const canEdit = permissions.includes(PERMISSIONS.SETTINGS.EDIT);
	const [activeTab, setActiveTab] = useState<OrgSettingsTab>("profile");

	const url = orgId
		? `/api/organizations?orgId=${encodeURIComponent(orgId)}`
		: "/api/organizations";

	const { data, isLoading, mutate } = useSWR<OrgResponse>(url, fetcher);
	const org = data?.data?.organization;

	const [name, setName] = useState("");
	const [domain, setDomain] = useState("");
	const [timezone, setTimezone] = useState("America/New_York");
	const [websiteUrl, setWebsiteUrl] = useState("");
	const [street, setStreet] = useState("");
	const [city, setCity] = useState("");
	const [state, setState] = useState("");
	const [zipcode, setZipcode] = useState("");
	const [phone, setPhone] = useState("");
	const [email, setEmail] = useState("");
	const [maxUsers, setMaxUsers] = useState(10);
	const [maxDepartments, setMaxDepartments] = useState(3);
	const [departmentComplianceTarget, setDepartmentComplianceTarget] = useState(
		DEPARTMENT_COMPLIANCE_TARGET,
	);
	const [saving, setSaving] = useState(false);
	const [fieldErrors, setFieldErrors] = useState<
		Partial<Record<keyof OrganizationProfileForm, string>>
	>({});

	const clearFieldError = useCallback((key: keyof OrganizationProfileForm) => {
		setFieldErrors((current) => {
			if (!current[key]) return current;
			const next = { ...current };
			delete next[key];
			return next;
		});
	}, []);

	useEffect(() => {
		if (!org) return;
		setName(org.name || "");
		setDomain(org.domain || "");
		setTimezone(
			typeof org.settings?.timezone === "string" && org.settings.timezone
				? org.settings.timezone
				: "America/New_York",
		);
		setWebsiteUrl(
			typeof org.settings?.websiteUrl === "string"
				? org.settings.websiteUrl
				: "",
		);
		setStreet(
			typeof org.settings?.street === "string" && org.settings.street
				? org.settings.street
				: typeof org.settings?.address === "string"
					? org.settings.address
					: "",
		);
		setCity(typeof org.settings?.city === "string" ? org.settings.city : "");
		setState(typeof org.settings?.state === "string" ? org.settings.state : "");
		setZipcode(
			typeof org.settings?.zipcode === "string" ? org.settings.zipcode : "",
		);
		setPhone(typeof org.settings?.phone === "string" ? org.settings.phone : "");
		setEmail(typeof org.settings?.email === "string" ? org.settings.email : "");
		setMaxUsers(org.settings?.maxUsers ?? 10);
		setMaxDepartments(org.settings?.maxDepartments ?? 3);
		setDepartmentComplianceTarget(
			typeof org.settings?.departmentComplianceTarget === "number"
				? org.settings.departmentComplianceTarget
				: DEPARTMENT_COMPLIANCE_TARGET,
		);
	}, [org]);

	const handleSaveProfile = useCallback(async () => {
		if (!canEdit) return;
		const parsed = organizationProfileFormSchema.safeParse({
			name,
			domain,
			timezone,
			websiteUrl,
			street,
			city,
			state,
			zipcode,
			phone,
			email,
		});
		if (!parsed.success) {
			setFieldErrors(firstOrgProfileErrors(parsed.error));
			toast({
				title: "Fix the highlighted fields",
				description: parsed.error.issues[0]?.message ?? "Check the form",
				variant: "destructive",
			});
			return;
		}
		setFieldErrors({});
		if (!(await ensureStepUp())) return;
		setSaving(true);
		try {
			const profile = parsed.data;
			const res = await fetch(
				orgId
					? `/api/organizations?orgId=${encodeURIComponent(orgId)}`
					: "/api/organizations",
				{
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						name: profile.name,
						domain: profile.domain,
						settings: {
							maxUsers: org?.settings?.maxUsers ?? 10,
							maxDepartments: org?.settings?.maxDepartments ?? 3,
							features: org?.settings?.features || [],
							timezone: profile.timezone,
							websiteUrl: profile.websiteUrl,
							street: profile.street,
							city: profile.city,
							state: profile.state,
							zipcode: profile.zipcode,
							phone: profile.phone,
							email: profile.email,
						},
					}),
				},
			);
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(body.error || "Save failed");
			}
			toast({ title: "Organization profile saved" });
			await mutate();
			await refreshOrgProfile();
		} catch (error) {
			toast({
				title: "Could not save",
				description: error instanceof Error ? error.message : "Try again",
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	}, [
		canEdit,
		orgId,
		name,
		domain,
		timezone,
		websiteUrl,
		street,
		city,
		state,
		zipcode,
		phone,
		email,
		org,
		mutate,
		refreshOrgProfile,
		toast,
		ensureStepUp,
	]);

	const handleSaveLimits = useCallback(async () => {
		if (!canEdit) return;
		setSaving(true);
		try {
			// Do not send identity fields (e.g. websiteUrl) — those require step-up.
			const res = await fetch(
				orgId
					? `/api/organizations?orgId=${encodeURIComponent(orgId)}`
					: "/api/organizations",
				{
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						settings: {
							maxUsers,
							maxDepartments,
							departmentComplianceTarget,
							features: org?.settings?.features || [],
						},
					}),
				},
			);
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(body.error || "Save failed");
			}
			toast({ title: "Limits saved" });
			await mutate();
		} catch (error) {
			toast({
				title: "Could not save limits",
				description: error instanceof Error ? error.message : "Try again",
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	}, [
		canEdit,
		orgId,
		maxUsers,
		maxDepartments,
		departmentComplianceTarget,
		org,
		mutate,
		toast,
	]);

	const profileForm = {
		name,
		domain,
		timezone,
		websiteUrl,
		street,
		city,
		state,
		zipcode,
		phone,
		email,
	};
	const profileComplete =
		organizationProfileFormSchema
			.pick({
				name: true,
				domain: true,
				timezone: true,
				websiteUrl: true,
			})
			.safeParse(profileForm).success && Boolean(domain.trim());
	const addressComplete =
		Boolean(street.trim()) &&
		Boolean(city.trim()) &&
		Boolean(state.trim()) &&
		Boolean(zipcode.trim()) &&
		organizationProfileFormSchema
			.pick({
				street: true,
				city: true,
				state: true,
				zipcode: true,
				phone: true,
				email: true,
				websiteUrl: true,
			})
			.safeParse(profileForm).success;
	const limitsComplete =
		maxUsers >= 1 &&
		maxDepartments >= 1 &&
		departmentComplianceTarget >= 1 &&
		departmentComplianceTarget <= 100;

	const canBilling = permissionSatisfied(
		permissions,
		PERMISSIONS.SETTINGS.BILLING,
	);
	const canIntegrations = permissionSatisfied(
		permissions,
		PERMISSIONS.SETTINGS.INTEGRATIONS,
	);
	const canSecurity =
		permissionSatisfied(permissions, PERMISSIONS.SETTINGS.EDIT) ||
		permissionSatisfied(permissions, PERMISSIONS.SSO.MANAGE) ||
		permissionSatisfied(permissions, PERMISSIONS.ACCESS_REVIEWS.MANAGE);

	const sidebarItems: SidebarItem[] = [
		{
			id: "profile",
			label: "Organization profile",
			icon: Building2,
			complete: profileComplete,
		},
		{ id: "branding", label: "Branding", icon: Palette },
		{
			id: "address",
			label: "Address and contact",
			icon: MapPinned,
			complete: addressComplete,
		},
		{
			id: "limits",
			label: "Limits",
			icon: BrickWall,
			complete: limitsComplete,
		},
		{ id: "structure", label: "Org structure", icon: Building2 },
		{ id: "approval-sla", label: "Approval SLAs", icon: ShieldCheck },
		{ id: "approval-routing", label: "Approval routing", icon: ShieldCheck },
		{
			id: "approval-delegation",
			label: "Delegation",
			icon: UsersCollaboration,
		},
		...(canSecurity
			? [
					{
						id: "security" as const,
						label: "Security and SSO",
						icon: ShieldUser,
						href: "/settings/security",
					},
				]
			: []),
		...(canBilling
			? [
					{
						id: "billing" as const,
						label: "Billing",
						icon: CreditCard,
						href: "/settings/billing",
					},
				]
			: []),
		...(canIntegrations
			? [
					{
						id: "integrations" as const,
						label: "API and webhooks",
						icon: Webhook,
						href: "/settings/billing?tab=integrations",
					},
				]
			: []),
		{
			id: "data-portability",
			label: "Danger zone",
			icon: TriangleAlert,
			danger: true,
		},
	];

	const lastSavedLabel = org?.updatedAt
		? `Last saved ${new Date(org.updatedAt).toLocaleString()}`
		: null;

	const discardProfile = () => {
		if (!org) return;
		setName(org.name || "");
		setDomain(org.domain || "");
		setTimezone(
			typeof org.settings?.timezone === "string" && org.settings.timezone
				? org.settings.timezone
				: "America/New_York",
		);
		setWebsiteUrl(
			typeof org.settings?.websiteUrl === "string"
				? org.settings.websiteUrl
				: "",
		);
		setFieldErrors({});
	};

	const discardAddress = () => {
		if (!org) return;
		setStreet(
			typeof org.settings?.street === "string" && org.settings.street
				? org.settings.street
				: typeof org.settings?.address === "string"
					? org.settings.address
					: "",
		);
		setCity(typeof org.settings?.city === "string" ? org.settings.city : "");
		setState(typeof org.settings?.state === "string" ? org.settings.state : "");
		setZipcode(
			typeof org.settings?.zipcode === "string" ? org.settings.zipcode : "",
		);
		setPhone(typeof org.settings?.phone === "string" ? org.settings.phone : "");
		setEmail(typeof org.settings?.email === "string" ? org.settings.email : "");
		setWebsiteUrl(
			typeof org.settings?.websiteUrl === "string"
				? org.settings.websiteUrl
				: "",
		);
		setFieldErrors({});
	};

	const discardLimits = () => {
		if (!org) return;
		setMaxUsers(org.settings?.maxUsers ?? 10);
		setMaxDepartments(org.settings?.maxDepartments ?? 3);
		setDepartmentComplianceTarget(
			typeof org.settings?.departmentComplianceTarget === "number"
				? org.settings.departmentComplianceTarget
				: DEPARTMENT_COMPLIANCE_TARGET,
		);
	};

	if (permissionsLoading || isLoading) {
		return (
			<div className="space-y-6" role="status" aria-busy="true">
				<span className="sr-only">Loading organization</span>
				<Skeleton className="h-4 w-40" />
				<GlassCardSkeleton title={false} subtitle={false}>
					<div className="grid grid-cols-[16rem_minmax(0,1fr)] gap-6">
						<div className="space-y-2">
							<Skeleton className="h-8 w-full" />
							<Skeleton className="h-8 w-full" />
							<Skeleton className="h-8 w-full" />
							<Skeleton className="h-8 w-full" />
						</div>
						<div className="space-y-3">
							<Skeleton className="h-10 w-full" />
							<Skeleton className="h-10 w-full" />
							<Skeleton className="h-24 w-full" />
						</div>
					</div>
				</GlassCardSkeleton>
			</div>
		);
	}

	if (!org) {
		return <p className="text-slate-600">Organization could not be loaded.</p>;
	}

	return (
		<TooltipProvider>
			<div className="space-y-6">
				<p className="text-sm text-slate-600">
					<Link href="/settings" className="text-navy-blue hover:underline">
						Settings
					</Link>
					{" / Organization"}
				</p>
				<div className="flex items-center gap-3 mb-2">
					<Building2 className="h-5 w-5 text-navy-blue" />
					<div>
						<p className="text-sm text-slate-600">
							Tier:{" "}
							<span className="font-medium text-slate-700 capitalize">
								{org.subscriptionTier}
							</span>
							{" · "}
							Status:{" "}
							<span className="font-medium text-slate-700 capitalize">
								{org.status}
							</span>
						</p>
					</div>
				</div>

				<GlassCard className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<div className="grid grid-cols-[16rem_minmax(0,1fr)]">
						<nav
							aria-label="Organization settings sections"
							className="border-r border-slate-200/70"
						>
							<div className="m-3 rounded-xl border border-slate-300/80 bg-white/75 p-2">
								<ul className="space-y-1">
									{sidebarItems.map((item) => {
										const Icon = item.icon;
										const active = !item.href && item.id === activeTab;
										const glyph = item.complete ? (
											<Tooltip>
												<TooltipTrigger asChild>
													<span className="inline-flex">
														<CircleCheck
															className="h-4 w-4 text-greenInk"
															role="img"
															aria-label="All required fields complete"
														/>
													</span>
												</TooltipTrigger>
												<TooltipContent>
													All required fields complete
												</TooltipContent>
											</Tooltip>
										) : (
											<Icon
												className={cn(
													"h-4 w-4",
													item.danger ? "text-redInk" : "text-slate-500",
												)}
												aria-hidden
											/>
										);
										const rowClass = cn(
											"flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm",
											item.danger
												? active
													? "bg-red/10 font-semibold text-redInk"
													: "text-redInk hover:bg-red/5"
												: active
													? "bg-blue/10 font-semibold text-navy-blue"
													: "text-slate-700 hover:bg-white/50",
										);
										return (
											<li
												key={item.id}
												className={
													item.danger
														? "mt-2 border-t border-slate-200 pt-2"
														: undefined
												}
											>
												{item.href ? (
													<Link href={item.href} className={rowClass}>
														{glyph}
														{item.label}
													</Link>
												) : (
													<button
														type="button"
														className={rowClass}
														aria-current={active ? "page" : undefined}
														onClick={() =>
															setActiveTab(item.id as OrgSettingsTab)
														}
													>
														{glyph}
														{item.label}
													</button>
												)}
											</li>
										);
									})}
								</ul>
							</div>
						</nav>

						<div className="min-w-0 space-y-4 p-4 sm:p-6">
							{activeTab === "branding" ? (
								<div>
									<FormSection
										title="Branding"
										description="Shown on agreements and public-facing pages."
									>
										<OrganizationLogoUploader
											orgId={org.$id}
											logoFileId={resolveOrgLogoFileId(org.settings)}
											canEdit={canEdit}
											onChanged={async () => {
												await mutate();
												await refreshOrgProfile();
											}}
										/>
									</FormSection>
									{lastSavedLabel ? (
										<p className="mt-4 text-xs text-slate-500">
											{lastSavedLabel}
										</p>
									) : null}
								</div>
							) : null}

							{activeTab === "profile" ? (
								<div>
									<div className="w-full min-w-0 space-y-4">
										<FormSection
											title="Organization identity"
											description="Core details used to identify your organization across CAALM."
										>
											{/* Short paired values share a row */}
											<div className="grid grid-cols-2 gap-4 min-w-0">
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-name" required>
														Organization name
													</FieldLabel>
													<Input
														id="org-name"
														value={name}
														onChange={(e) => {
															setName(e.target.value);
															clearFieldError("name");
														}}
														disabled={!canEdit}
														aria-invalid={Boolean(fieldErrors.name)}
														aria-describedby={
															fieldErrors.name ? "org-name-error" : undefined
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-name-error"
														message={fieldErrors.name}
													/>
												</div>
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-domain" required>
														Email domain
													</FieldLabel>
													<Input
														id="org-domain"
														value={domain}
														onChange={(e) => {
															setDomain(e.target.value);
															clearFieldError("domain");
														}}
														disabled={!canEdit}
														placeholder="example.com"
														aria-invalid={Boolean(fieldErrors.domain)}
														aria-describedby={
															fieldErrors.domain
																? "org-domain-error org-domain-hint"
																: "org-domain-hint"
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-domain-error"
														message={fieldErrors.domain}
													/>
													<p
														id="org-domain-hint"
														className="text-xs text-slate-500"
													>
														Users signing up with this domain join your org
														automatically.
													</p>
												</div>
											</div>
											{/* Long values stay full-width */}
											<div className="space-y-2 min-w-0">
												<FieldLabel htmlFor="org-timezone" required>
													Organization timezone
												</FieldLabel>
												<TimezoneSelect
													id="org-timezone"
													value={timezone}
													onValueChange={(value) => {
														setTimezone(value);
														clearFieldError("timezone");
													}}
													disabled={!canEdit}
												/>
												<p className="text-xs text-slate-500">
													Used for date and time display across CAALM, plus
													scheduled jobs (readiness, digests, expiry notices) at
													the local 9:00 window.
												</p>
												<FieldError
													id="org-timezone-error"
													message={fieldErrors.timezone}
												/>
											</div>
										</FormSection>

										<PermissionGate permission={PERMISSIONS.SETTINGS.EDIT}>
											<div className="flex justify-end gap-2 pt-2">
												<Button
													type="button"
													variant="ghost"
													className={DIALOG_CANCEL_BTN_CLASS}
													onClick={discardProfile}
												>
													Discard
												</Button>
												<Button
													type="button"
													className="primary-btn px-3 sm:px-4 cursor-pointer"
													disabled={saving || !name.trim()}
													onClick={handleSaveProfile}
												>
													<PendingActionLabel
														pending={saving}
														idleIcon={Save}
														idleLabel="Save profile"
														pendingLabel="Saving…"
													/>
												</Button>
											</div>
										</PermissionGate>
										{lastSavedLabel ? (
											<p className="text-xs text-slate-500">{lastSavedLabel}</p>
										) : null}
									</div>
								</div>
							) : null}

							{activeTab === "address" ? (
								<div>
									<div className="w-full min-w-0 space-y-4">
										<FormSection
											title="Address and contact"
											description="Printed in the letterhead of every agreement you create."
										>
											<div className="space-y-2 min-w-0">
												<FieldLabel htmlFor="org-street" required>
													Street
												</FieldLabel>
												<Input
													id="org-street"
													value={street}
													onChange={(e) => {
														setStreet(e.target.value);
														clearFieldError("street");
													}}
													disabled={!canEdit}
													placeholder="9802 SW 77th Ave"
													aria-invalid={Boolean(fieldErrors.street)}
													aria-describedby={
														fieldErrors.street ? "org-street-error" : undefined
													}
													className={FIELD_INPUT_CLASS}
												/>
												<FieldError
													id="org-street-error"
													message={fieldErrors.street}
												/>
											</div>
											<div className="grid grid-cols-3 gap-4 min-w-0">
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-city" required>
														City
													</FieldLabel>
													<Input
														id="org-city"
														value={city}
														onChange={(e) => {
															setCity(e.target.value);
															clearFieldError("city");
														}}
														disabled={!canEdit}
														placeholder="Miami"
														aria-invalid={Boolean(fieldErrors.city)}
														aria-describedby={
															fieldErrors.city ? "org-city-error" : undefined
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-city-error"
														message={fieldErrors.city}
													/>
												</div>
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-state" required>
														State
													</FieldLabel>
													<Input
														id="org-state"
														value={state}
														onChange={(e) => {
															setState(e.target.value);
															clearFieldError("state");
														}}
														disabled={!canEdit}
														placeholder="FL"
														aria-invalid={Boolean(fieldErrors.state)}
														aria-describedby={
															fieldErrors.state ? "org-state-error" : undefined
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-state-error"
														message={fieldErrors.state}
													/>
												</div>
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-zipcode" required>
														Zipcode
													</FieldLabel>
													<Input
														id="org-zipcode"
														value={zipcode}
														onChange={(e) => {
															setZipcode(e.target.value);
															clearFieldError("zipcode");
														}}
														disabled={!canEdit}
														placeholder="33156"
														aria-invalid={Boolean(fieldErrors.zipcode)}
														aria-describedby={
															fieldErrors.zipcode
																? "org-zipcode-error"
																: undefined
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-zipcode-error"
														message={fieldErrors.zipcode}
													/>
												</div>
											</div>
											{/* Phone, public email, and website share one row */}
											<div className="grid grid-cols-3 gap-4 min-w-0">
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-phone" required={false}>
														Phone
													</FieldLabel>
													<Input
														id="org-phone"
														value={phone}
														onChange={(e) => {
															setPhone(e.target.value);
															clearFieldError("phone");
														}}
														disabled={!canEdit}
														placeholder="(202) 555-0100"
														aria-invalid={Boolean(fieldErrors.phone)}
														aria-describedby={
															fieldErrors.phone ? "org-phone-error" : undefined
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-phone-error"
														message={fieldErrors.phone}
													/>
												</div>
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-email" required={false}>
														Public email
													</FieldLabel>
													<Input
														id="org-email"
														type="email"
														value={email}
														onChange={(e) => {
															setEmail(e.target.value);
															clearFieldError("email");
														}}
														disabled={!canEdit}
														placeholder="hello@example.org"
														aria-invalid={Boolean(fieldErrors.email)}
														aria-describedby={
															fieldErrors.email ? "org-email-error" : undefined
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-email-error"
														message={fieldErrors.email}
													/>
												</div>
												<div className="space-y-2 min-w-0">
													<FieldLabel htmlFor="org-website" required={false}>
														Public website URL
													</FieldLabel>
													<Input
														id="org-website"
														type="url"
														value={websiteUrl}
														onChange={(e) => {
															setWebsiteUrl(e.target.value);
															clearFieldError("websiteUrl");
														}}
														disabled={!canEdit}
														placeholder="https://example.org"
														aria-invalid={Boolean(fieldErrors.websiteUrl)}
														aria-describedby={
															fieldErrors.websiteUrl
																? "org-website-error"
																: undefined
														}
														className={FIELD_INPUT_CLASS}
													/>
													<FieldError
														id="org-website-error"
														message={fieldErrors.websiteUrl}
													/>
												</div>
											</div>
										</FormSection>

										<PermissionGate permission={PERMISSIONS.SETTINGS.EDIT}>
											<div className="flex justify-end gap-2 pt-2">
												<Button
													type="button"
													variant="ghost"
													className={DIALOG_CANCEL_BTN_CLASS}
													onClick={discardAddress}
												>
													Discard
												</Button>
												<Button
													type="button"
													className="primary-btn px-3 sm:px-4 cursor-pointer"
													disabled={saving || !name.trim()}
													onClick={handleSaveProfile}
												>
													<PendingActionLabel
														pending={saving}
														idleIcon={Save}
														idleLabel="Save address"
														pendingLabel="Saving…"
													/>
												</Button>
											</div>
										</PermissionGate>
										{lastSavedLabel ? (
											<p className="text-xs text-slate-500">{lastSavedLabel}</p>
										) : null}
									</div>
								</div>
							) : null}

							{activeTab === "limits" ? (
								<div className="min-w-0 space-y-4 rounded-xl border border-slate-300/80 bg-white/75 p-4 sm:p-5">
									<div className="grid grid-cols-2 gap-4">
										<div className="space-y-2">
											<Label htmlFor="max-users">Max users</Label>
											<Input
												id="max-users"
												type="number"
												min={1}
												value={maxUsers}
												onChange={(e) =>
													setMaxUsers(Number(e.target.value) || 1)
												}
												disabled={!canEdit}
												className="bg-white border-[0.25px] border-solid border-slate-300"
											/>
										</div>
										<div className="space-y-2">
											<Label htmlFor="max-depts">Max departments</Label>
											<Input
												id="max-depts"
												type="number"
												min={1}
												value={maxDepartments}
												onChange={(e) =>
													setMaxDepartments(Number(e.target.value) || 1)
												}
												disabled={!canEdit}
												className="bg-white border-[0.25px] border-solid border-slate-300"
											/>
										</div>
									</div>
									<div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
										<Label htmlFor="dept-compliance-target">
											Department compliance target (%)
										</Label>
										<p className="text-xs text-slate-600">
											Used by the dashboard Department performance widget.
											Scores at or above this % are on target; within 15 pts
											below is amber; further below is red.
										</p>
										<Input
											id="dept-compliance-target"
											type="number"
											min={1}
											max={100}
											value={departmentComplianceTarget}
											onChange={(e) =>
												setDepartmentComplianceTarget(
													Math.min(
														100,
														Math.max(1, Number(e.target.value) || 1),
													),
												)
											}
											disabled={!canEdit}
											className="max-w-[8rem] bg-white border-[0.25px] border-solid border-slate-300"
										/>
									</div>
									<PermissionGate permission={PERMISSIONS.SETTINGS.EDIT}>
										<div className="flex justify-end gap-2">
											<Button
												type="button"
												variant="ghost"
												className={DIALOG_CANCEL_BTN_CLASS}
												onClick={discardLimits}
											>
												Discard
											</Button>
											<Button
												type="button"
												className="btn-primary px-3 sm:px-4 cursor-pointer"
												disabled={saving}
												onClick={handleSaveLimits}
											>
												<PendingActionLabel
													pending={saving}
													idleIcon={Save}
													idleLabel="Save limits"
													pendingLabel="Saving…"
												/>
											</Button>
										</div>
									</PermissionGate>
									{lastSavedLabel ? (
										<p className="text-xs text-slate-500">{lastSavedLabel}</p>
									) : null}
								</div>
							) : null}

							{activeTab === "approval-sla" ? (
								<ApprovalSlaPoliciesManager canEdit={canEdit} />
							) : null}
							{activeTab === "approval-routing" ? (
								<ApprovalWorkflowTemplatesManager canEdit={canEdit} />
							) : null}
							{activeTab === "approval-delegation" ? (
								<ApprovalDelegationsManager />
							) : null}

							{activeTab === "structure" ? (
								<OrgStructureManager
									orgId={org.$id}
									canEdit={canEdit}
									maxDepartments={maxDepartments}
								/>
							) : null}

							{activeTab === "data-portability" ? (
								<div className="space-y-6">
									<TenantDataExportCard orgId={org.$id} canEdit={canEdit} />
									<TenantDeletionCard orgId={org.$id} canEdit={canEdit} />
									<SecurityEvidencePackCard orgId={org.$id} canEdit={canEdit} />
								</div>
							) : null}
						</div>
					</div>
				</GlassCard>
			</div>
		</TooltipProvider>
	);
}
