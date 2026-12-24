"use client";

import {
	AlertTriangle,
	ArrowLeft,
	Lock,
	Plus,
	RefreshCw,
	Save,
	ShieldCheck,
	Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

interface GroupRoleMapRow {
	scimGroup: string;
	roleIds: string[];
}

interface RoleOption {
	$id: string;
	name: string;
	permissionKeys: string[];
}

// Mirror of isRoleBlockedForScim in src/lib/sso/scim-mapping.ts. We duplicate the
// rule here because that module pulls in server-only Appwrite code, so it cannot
// be imported into a client component. Keep both in sync.
const SCIM_BLOCKED_PERMISSION_KEYS = [
	PERMISSIONS.USERS.ASSIGN_ROLES,
	PERMISSIONS.ROLES.MANAGE,
	PERMISSIONS.SSO.MANAGE,
] as string[];

function isRoleBlockedForScimClient(
	roleId: string,
	permissionKeys: readonly string[],
): boolean {
	if (roleId === "role_super_admin") return true;
	return permissionKeys.some(
		(key) =>
			SCIM_BLOCKED_PERMISSION_KEYS.includes(key) || key.startsWith("platform."),
	);
}

interface SyncResult {
	groupsSynced: number;
	membersAdded: number;
	membersRemoved: number;
	rolesChanged: number;
	deactivated: number;
	keptLastAdmin: number;
	notInvited: number;
	skippedForSod: number;
	unmatchedMappings: string[];
	blockedRoleIds: string[];
}

function parseDomains(value: string): string[] {
	return value
		.split(",")
		.map((v) => v.trim())
		.filter(Boolean);
}

const SsoSettings = () => {
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [syncing, setSyncing] = useState(false);
	const [entitled, setEntitled] = useState(false);
	const [serverConfigured, setServerConfigured] = useState(false);
	const [ssoreadyOrganizationId, setSsoreadyOrganizationId] = useState("");
	const [ssoreadyExternalId, setSsoreadyExternalId] = useState("");
	const [domains, setDomains] = useState("");
	const [enabled, setEnabled] = useState(false);
	const [scimEnabled, setScimEnabled] = useState(false);
	const [breakGlassEmails, setBreakGlassEmails] = useState<string[]>([]);
	const [groupRoleMap, setGroupRoleMap] = useState<GroupRoleMapRow[]>([]);
	const [roleOptions, setRoleOptions] = useState<RoleOption[]>([]);
	const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const { toast } = useToast();
	const { orgId } = useOrganization();
	const { ensureStepUp } = useStepUp();

	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	// Roles too powerful to ever hand out through directory sync.
	const blockedRoleIds = useMemo(
		() =>
			new Set(
				roleOptions
					.filter((r) =>
						isRoleBlockedForScimClient(r.$id, r.permissionKeys ?? []),
					)
					.map((r) => r.$id),
			),
		[roleOptions],
	);

	const load = useCallback(async () => {
		setLoading(true);
		setLoadError(null);
		try {
			const [ssoRes, rolesRes] = await Promise.all([
				fetch("/api/admin/sso", { headers: orgHeaders }),
				fetch(`/api/admin/roles?include=details&orgId=${orgId || ""}`),
			]);
			const ssoData = await ssoRes.json();
			const rolesData = await rolesRes.json();
			if (ssoData.success) {
				setEntitled(Boolean(ssoData.data.entitled));
				setServerConfigured(Boolean(ssoData.data.serverConfigured));
				setBreakGlassEmails(
					Array.isArray(ssoData.data.breakGlassEmails)
						? ssoData.data.breakGlassEmails
						: [],
				);
				const connection = ssoData.data.connection;
				if (connection) {
					setSsoreadyOrganizationId(connection.ssoreadyOrganizationId || "");
					setSsoreadyExternalId(connection.ssoreadyExternalId || "");
					setDomains((connection.domains || []).join(", "));
					setEnabled(Boolean(connection.enabled));
					setScimEnabled(Boolean(connection.scimEnabled));
					setGroupRoleMap(connection.groupRoleMap || []);
				}
			}
			if (rolesData.success) {
				setRoleOptions(rolesData.data || []);
			}
			if (!ssoData.success) {
				setLoadError(ssoData.error || "Failed to load SSO settings");
			}
		} catch {
			setLoadError("Failed to load SSO settings");
		} finally {
			setLoading(false);
		}
	}, [orgId, orgHeaders]);

	useEffect(() => {
		void load();
	}, [load]);

	const save = async () => {
		if (!(await ensureStepUp())) return;
		setSaving(true);
		try {
			const response = await fetch("/api/admin/sso", {
				method: "PUT",
				headers: { "Content-Type": "application/json", ...orgHeaders },
				body: JSON.stringify({
					ssoreadyOrganizationId: ssoreadyOrganizationId.trim() || null,
					ssoreadyExternalId: ssoreadyExternalId.trim() || null,
					domains: parseDomains(domains),
					enabled,
					scimEnabled,
					groupRoleMap,
				}),
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to save SSO settings");
			}
			toast({ title: "Saved", description: "SSO settings updated" });
			void load();
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	const runSyncNow = async () => {
		if (!(await ensureStepUp())) return;
		setSyncing(true);
		setSyncResult(null);
		try {
			const response = await fetch("/api/admin/sso/sync", {
				method: "POST",
				headers: orgHeaders,
			});
			const data = await response.json();
			if (!data.success) {
				throw new Error(data.error || "Directory sync failed");
			}
			setSyncResult(data.data);
			toast({ title: "Sync complete", description: "Directory sync finished" });
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setSyncing(false);
		}
	};

	if (loading) {
		return (
			<div className="page-container space-y-6 py-6">
				<Skeleton className="h-9 w-64" />
				<GlassCardSkeleton>
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-24 w-full" />
				</GlassCardSkeleton>
			</div>
		);
	}

	if (loadError) {
		return (
			<div className="page-container py-6">
				<Card className="glass-card overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center gap-3 py-16 text-center">
						<p className="h5 sidebar-gradient-text">Could not load SSO settings</p>
						<p className="body-2 max-w-md text-slate-600">{loadError}</p>
						<Button
							type="button"
							className="primary-btn"
							onClick={() => void load()}
						>
							Try again
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	const disabled = saving || !entitled;

	return (
		<div className="page-container space-y-8 py-6">
			<Link
				href="/settings/roles"
				className="inline-flex w-fit items-center gap-1.5 text-sm text-slate-600 transition-colors hover:text-slate-700"
			>
				<ArrowLeft className="h-4 w-4" aria-hidden />
				Roles and permissions
			</Link>

			<div>
				<h1 className="h1 sidebar-gradient-text">Single sign-on &amp; SCIM</h1>
				<p className="mt-2 text-slate-600">
					Let your identity provider sign people in and keep your groups in
					sync. Enterprise plans only.
				</p>
			</div>

			{!entitled ? (
				<div className="flex items-start gap-2 rounded-lg border border-orange/30 bg-orange/10 p-4 text-sm text-slate-700">
					<AlertTriangle
						className="mt-0.5 h-4 w-4 shrink-0 text-orangeInk"
						aria-hidden
					/>
					<p>
						SSO and SCIM provisioning need the Enterprise subscription tier.
						Upgrade to turn this on for your organization.
					</p>
				</div>
			) : null}

			{!serverConfigured ? (
				<div className="flex items-start gap-2 rounded-lg border border-orange/30 bg-orange/10 p-4 text-sm text-slate-700">
					<AlertTriangle
						className="mt-0.5 h-4 w-4 shrink-0 text-orangeInk"
						aria-hidden
					/>
					<p>
						The SSOReady server isn't configured in this environment
						(SSOREADY_API_KEY). Settings can be saved but sign-in and sync won't
						work until it is.
					</p>
				</div>
			) : null}

			<Card className="glass-card w-full">
				<div className="glass-card-cap" />
				<CardContent className="space-y-5 p-6">
					<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
						<div className="space-y-2">
							<Label htmlFor="sso-org-id" className="text-slate-700">
								SSOReady organization ID
							</Label>
							<Input
								id="sso-org-id"
								value={ssoreadyOrganizationId}
								onChange={(e) => setSsoreadyOrganizationId(e.target.value)}
								disabled={disabled}
								placeholder="org_..."
								className="glass-form-control disabled:opacity-80"
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="sso-external-id" className="text-slate-700">
								SSOReady external ID (optional)
							</Label>
							<Input
								id="sso-external-id"
								value={ssoreadyExternalId}
								onChange={(e) => setSsoreadyExternalId(e.target.value)}
								disabled={disabled}
								className="glass-form-control disabled:opacity-80"
							/>
						</div>
					</div>

					<div className="space-y-2">
						<Label htmlFor="sso-domains" className="text-slate-700">
							Email domains
						</Label>
						<Input
							id="sso-domains"
							value={domains}
							onChange={(e) => setDomains(e.target.value)}
							disabled={disabled}
							placeholder="acme.com, acme.io"
							className="glass-form-control disabled:opacity-80"
						/>
						<p className="text-xs text-slate-500">
							People who sign in with one of these email domains are sent to
							your identity provider.
						</p>
					</div>

					<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
						<label className="flex items-center gap-3 text-sm text-slate-700">
							<Switch
								checked={enabled}
								onCheckedChange={setEnabled}
								disabled={disabled}
							/>
							SSO sign-in enabled
						</label>
						<label className="flex items-center gap-3 text-sm text-slate-700">
							<Switch
								checked={scimEnabled}
								onCheckedChange={setScimEnabled}
								disabled={disabled}
							/>
							SCIM provisioning enabled
						</label>
					</div>
					<div className="space-y-1 text-xs text-slate-500">
						<p>
							While SSO sign-in is on, people with these email domains must sign
							in through your identity provider. CAALM won&apos;t send them an
							email sign-in code.
						</p>
						<p>
							{breakGlassEmails.length > 0
								? `Emergency accounts that can still sign in with an email code: ${breakGlassEmails.join(", ")}. Each use is recorded in the audit log.`
								: "No emergency accounts are set up. To add one for when your identity provider is down, contact CAALM support."}
						</p>
					</div>
				</CardContent>
			</Card>

			<section className="space-y-3">
				<div>
					<h2 className="text-xl font-semibold sidebar-gradient-text">
						Group to role mapping
					</h2>
					<p className="mt-1 text-sm text-slate-600">
						Map each identity-provider group to the roles its members receive.
						Admin-capable roles can never be mapped here.
					</p>
				</div>
				<Card className="glass-card w-full">
					<div className="glass-card-cap" />
					<CardContent className="space-y-4 p-6">
						{groupRoleMap.length === 0 ? (
							<p className="body-2 py-4 text-center text-slate-500">
								No group mappings yet.
							</p>
						) : (
							groupRoleMap.map((row, index) => (
								<div
									key={index}
									className="space-y-3 rounded-lg border border-white/40 bg-white/30 p-4"
								>
									<div className="flex items-start gap-2">
										<div className="flex-1 space-y-2">
											<Label className="text-slate-700">
												Identity provider group
											</Label>
											<Input
												value={row.scimGroup}
												disabled={disabled}
												onChange={(e) => {
													const value = e.target.value;
													setGroupRoleMap((prev) =>
														prev.map((r, i) =>
															i === index ? { ...r, scimGroup: value } : r,
														),
													);
												}}
												placeholder="e.g. legal-team"
												className="glass-form-control disabled:opacity-80"
											/>
										</div>
										<Button
											type="button"
											variant="ghost"
											size="icon"
											disabled={disabled}
											onClick={() =>
												setGroupRoleMap((prev) =>
													prev.filter((_, i) => i !== index),
												)
											}
											className="mt-6 h-9 w-9 shrink-0 text-slate-500 hover:text-slate-700"
											aria-label="Remove mapping"
										>
											<Trash2 className="h-4 w-4" />
										</Button>
									</div>
									<div className="flex flex-wrap gap-2">
										{roleOptions.map((role) => {
											const isBlocked = blockedRoleIds.has(role.$id);
											const selected = row.roleIds.includes(role.$id);
											return (
												<button
													key={role.$id}
													type="button"
													disabled={disabled || isBlocked}
													title={
														isBlocked
															? "Admin-capable roles can't be assigned by directory sync."
															: undefined
													}
													aria-pressed={selected}
													onClick={() => {
														if (isBlocked) return;
														setGroupRoleMap((prev) =>
															prev.map((r, i) =>
																i === index
																	? {
																			...r,
																			roleIds: selected
																				? r.roleIds.filter(
																						(id) => id !== role.$id,
																					)
																				: [...r.roleIds, role.$id],
																		}
																	: r,
															),
														);
													}}
													className={cn(
														"caalm-pill transition-colors disabled:cursor-not-allowed",
														isBlocked
															? "border-slate-200 bg-slate-100 text-slate-400"
															: selected
																? "border-blue/40 bg-blue/15 text-navy-blue"
																: "border-white/50 bg-white/40 text-slate-600 hover:bg-white/60",
													)}
												>
													{isBlocked ? (
														<Lock className="h-3 w-3" aria-hidden />
													) : null}
													{role.name}
												</button>
											);
										})}
									</div>
									<p className="text-xs text-slate-500">
										Admin-capable roles are locked and can&apos;t be granted by
										directory sync.
									</p>
								</div>
							))
						)}
						<Button
							type="button"
							variant="ghost"
							disabled={disabled}
							onClick={() =>
								setGroupRoleMap((prev) => [
									...prev,
									{ scimGroup: "", roleIds: [] },
								])
							}
							className="text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30"
						>
							<Plus className="h-4 w-4" />
							Add mapping
						</Button>
					</CardContent>
				</Card>
			</section>

			<div className="flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
				<Button
					type="button"
					variant="ghost"
					onClick={runSyncNow}
					disabled={syncing || !entitled || !scimEnabled}
					className="shrink-0 text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30"
				>
					<RefreshCw
						className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`}
					/>
					{syncing ? "Syncing…" : "Run directory sync now"}
				</Button>
				<Button
					type="button"
					onClick={save}
					disabled={disabled}
					className="primary-btn shrink-0"
				>
					<PendingActionLabel
						pending={saving}
						idleIcon={Save}
						idleLabel="Save settings"
						pendingLabel="Saving…"
					/>
				</Button>
			</div>

			{syncResult ? (
				<Card className="glass-card w-full">
					<div className="glass-card-cap" />
					<CardContent className="space-y-2 p-6">
						<div className="flex items-center gap-2">
							<ShieldCheck className="h-4 w-4 text-slate-600" aria-hidden />
							<h3 className="font-semibold text-slate-700">Last sync result</h3>
						</div>
						<div className="grid grid-cols-2 gap-2 text-sm text-slate-600 sm:grid-cols-4">
							<p>Groups synced: {syncResult.groupsSynced}</p>
							<p>Members added: {syncResult.membersAdded}</p>
							<p>Members removed: {syncResult.membersRemoved}</p>
							<p>Roles changed: {syncResult.rolesChanged}</p>
							<p>Deactivated: {syncResult.deactivated}</p>
							<p>Kept last admin: {syncResult.keptLastAdmin}</p>
							<p>Not invited: {syncResult.notInvited}</p>
							<p>Skipped for SoD: {syncResult.skippedForSod}</p>
						</div>
						{syncResult.unmatchedMappings.length > 0 ? (
							<p className="text-sm text-orangeInk">
								Unmatched groups: {syncResult.unmatchedMappings.join(", ")}
							</p>
						) : null}
						{syncResult.blockedRoleIds.length > 0 ? (
							<p className="flex items-start gap-1.5 text-sm text-orangeInk">
								<Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
								<span>
									Skipped {syncResult.blockedRoleIds.length} admin-capable{" "}
									{syncResult.blockedRoleIds.length === 1 ? "role" : "roles"}{" "}
									that directory sync can never grant.
								</span>
							</p>
						) : null}
					</CardContent>
				</Card>
			) : null}
		</div>
	);
};

export default SsoSettings;
