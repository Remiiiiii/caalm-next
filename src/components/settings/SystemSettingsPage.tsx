"use client";

import { Link2, Save, Shield, ToggleLeft } from "lucide-react";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import { PermissionGate } from "@/components/PermissionGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, Card as GlassCard } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import type { Organization } from "@/lib/rbac/organizations";
import { fetcher } from "@/lib/swr-config";
import {
	type ManagerUserIdSource,
	parseManagerUserIdSource,
} from "@/lib/users/manager-user-id-source";

interface OrgResponse {
	success: boolean;
	data: { organization: Organization };
}

const FEATURE_FLAGS = [
	{ key: "ai_extraction", label: "AI document extraction" },
	{ key: "advanced_analytics", label: "Advanced analytics" },
	{ key: "outlook_sync", label: "Outlook calendar sync" },
	{ key: "approvals_workflow", label: "Approvals workflow" },
	{ key: "demo_mode", label: "Demo mode banners" },
];

export default function SystemSettingsPage() {
	const { orgId } = useOrganization();
	const { toast } = useToast();
	const { ensureStepUp } = useStepUp();
	const url = orgId
		? `/api/organizations?orgId=${encodeURIComponent(orgId)}`
		: "/api/organizations";
	const { data, isLoading, mutate } = useSWR<OrgResponse>(url, fetcher);
	const org = data?.data?.organization;

	const [features, setFeatures] = useState<string[]>([]);
	const [require2fa, setRequire2fa] = useState(false);
	const [managerUserIdSource, setManagerUserIdSource] = useState<
		ManagerUserIdSource | ""
	>("");
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!org) return;
		const feats = org.settings?.features || [];
		setFeatures(feats);
		setRequire2fa(Boolean(org.settings?.require2fa));
		setManagerUserIdSource(
			parseManagerUserIdSource(org.settings?.managerUserId_source) || "",
		);
	}, [org]);

	const toggleFeature = (key: string) => {
		setFeatures((prev) =>
			prev.includes(key) ? prev.filter((f) => f !== key) : [...prev, key],
		);
	};

	const handleSavePlatform = useCallback(async () => {
		setSaving(true);
		try {
			const require2faChanged =
				Boolean(org?.settings?.require2fa) !== require2fa;
			if (require2faChanged && !(await ensureStepUp())) {
				return;
			}
			const res = await fetch(
				orgId
					? `/api/organizations?orgId=${encodeURIComponent(orgId)}`
					: "/api/organizations",
				{
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						settings: {
							maxUsers: org?.settings?.maxUsers ?? 10,
							maxDepartments: org?.settings?.maxDepartments ?? 3,
							features,
							require2fa,
						},
					}),
				},
			);
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(body.error || "Save failed");
			}
			toast({ title: "System settings saved" });
			await mutate();
		} catch (error) {
			toast({
				title: "Could not save",
				description: error instanceof Error ? error.message : "Try again",
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	}, [orgId, org, features, require2fa, mutate, toast, ensureStepUp]);

	const handleSaveManagerSource = useCallback(async () => {
		if (!managerUserIdSource) {
			toast({
				title: "Choose a source",
				description: "Pick CAALM or SCIM before saving.",
				variant: "destructive",
			});
			return;
		}
		setSaving(true);
		try {
			const res = await fetch(
				orgId
					? `/api/organizations?orgId=${encodeURIComponent(orgId)}`
					: "/api/organizations",
				{
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						settings: {
							managerUserId_source: managerUserIdSource,
						},
					}),
				},
			);
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(body.error || "Save failed");
			}
			toast({ title: "Manager field source saved" });
			await mutate();
		} catch (error) {
			toast({
				title: "Could not save",
				description: error instanceof Error ? error.message : "Try again",
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	}, [orgId, managerUserIdSource, mutate, toast]);

	if (isLoading) {
		return (
			<div className="py-12 flex justify-center">
				<LoadingSpinner size="sm" label="Loading system settings…" />
			</div>
		);
	}

	return (
		<div className="space-y-6">
			<Tabs defaultValue="platform">
				<TabsList>
					<TabsTrigger value="platform">Platform</TabsTrigger>
					<TabsTrigger value="security">Security defaults</TabsTrigger>
					<TabsTrigger value="integrations">Integrations</TabsTrigger>
				</TabsList>

				<TabsContent value="platform" className="mt-4">
					<GlassCard className="glass-card">
						<div className="glass-card-cap" />
						<CardContent className="p-4 sm:p-6 bg-slate-50 space-y-4">
							<div className="flex items-center gap-2 mb-2">
								<ToggleLeft className="h-4 w-4 text-navy-blue" />
								<p className="text-sm font-medium sidebar-gradient-text">
									Feature flags
								</p>
							</div>
							<ul className="space-y-3">
								{FEATURE_FLAGS.map((flag) => (
									<li
										key={flag.key}
										className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2"
									>
										<Label htmlFor={flag.key} className="cursor-pointer">
											{flag.label}
										</Label>
										<Switch
											id={flag.key}
											checked={features.includes(flag.key)}
											onCheckedChange={() => toggleFeature(flag.key)}
										/>
									</li>
								))}
							</ul>
							<PermissionGate permission={PERMISSIONS.SETTINGS.EDIT}>
								<Button
									type="button"
									className="primary-btn px-3 sm:px-4 cursor-pointer"
									disabled={saving}
									onClick={handleSavePlatform}
								>
									<PendingActionLabel
										pending={saving}
										idleIcon={Save}
										idleLabel="Save platform settings"
										pendingLabel="Saving…"
									/>
								</Button>
							</PermissionGate>
						</CardContent>
					</GlassCard>
				</TabsContent>

				<TabsContent value="security" className="mt-4">
					<GlassCard className="glass-card">
						<div className="glass-card-cap" />
						<CardContent className="p-4 sm:p-6 bg-slate-50 space-y-4">
							<div className="flex items-center gap-2 mb-2">
								<Shield className="h-4 w-4 text-navy-blue" />
								<p className="text-sm font-medium sidebar-gradient-text">
									Security defaults
								</p>
							</div>
							<div className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2">
								<div>
									<p className="text-sm font-medium text-slate-700">
										Require 2FA for org members
									</p>
									<p className="text-xs text-slate-500">
										Stored as org policy; users configure 2FA under Settings.
									</p>
								</div>
								<Switch checked={require2fa} onCheckedChange={setRequire2fa} />
							</div>
							<Button
								asChild
								variant="outline"
								className="primary-btn px-3 sm:px-4 cursor-pointer"
							>
								<Link href="/settings">Open user security settings</Link>
							</Button>
							<PermissionGate permission={PERMISSIONS.SETTINGS.EDIT}>
								<Button
									type="button"
									className="primary-btn px-3 sm:px-4 cursor-pointer"
									disabled={saving}
									onClick={handleSavePlatform}
								>
									<PendingActionLabel
										pending={saving}
										idleIcon={Save}
										idleLabel="Save security defaults"
										pendingLabel="Saving…"
									/>
								</Button>
							</PermissionGate>
						</CardContent>
					</GlassCard>
				</TabsContent>

				<TabsContent value="integrations" className="mt-4">
					<GlassCard className="glass-card">
						<div className="glass-card-cap" />
						<CardContent className="p-4 sm:p-6 bg-slate-50 space-y-4">
							<div className="flex items-center gap-2 mb-2">
								<Link2 className="h-4 w-4 text-navy-blue" />
								<p className="text-sm font-medium sidebar-gradient-text">
									Integrations overview
								</p>
							</div>
							<div className="rounded-md border border-slate-200 bg-white px-3 py-3 space-y-3">
								<div>
									<p className="text-sm font-medium text-slate-700">
										Manager field source
									</p>
									<p className="text-xs text-slate-500">
										When reconnecting the user assignment graph, copy the new
										assigner onto managerUserId only if CAALM owns that field.
									</p>
								</div>
								<Select
									value={managerUserIdSource || undefined}
									onValueChange={(value) =>
										setManagerUserIdSource(value as ManagerUserIdSource)
									}
								>
									<SelectTrigger className="max-w-md">
										<SelectValue placeholder="Not set — leave manager unchanged" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="manual">CAALM (manual)</SelectItem>
										<SelectItem value="scim">SCIM / IdP</SelectItem>
									</SelectContent>
								</Select>
								<PermissionGate permission={PERMISSIONS.SETTINGS.EDIT}>
									<div className="flex justify-end">
										<Button
											type="button"
											className="primary-btn px-3 sm:px-4 cursor-pointer"
											disabled={saving}
											onClick={handleSaveManagerSource}
										>
											<PendingActionLabel
												pending={saving}
												idleIcon={Save}
												idleLabel="Save manager source"
												pendingLabel="Saving…"
											/>
										</Button>
									</div>
								</PermissionGate>
							</div>
							<div className="rounded-md border border-slate-200 bg-white px-3 py-3 flex items-center justify-between">
								<div>
									<p className="text-sm font-medium text-slate-700">
										Billing &amp; Outlook
									</p>
									<p className="text-xs text-slate-500">
										Managed on the billing integrations page
									</p>
								</div>
								<Badge variant="outline" className="border-slate-200">
									Configured in billing
								</Badge>
							</div>
							<Button
								asChild
								className="primary-btn px-3 sm:px-4 cursor-pointer"
							>
								<Link href="/settings/billing?tab=integrations">
									Open integrations
								</Link>
							</Button>
						</CardContent>
					</GlassCard>
				</TabsContent>
			</Tabs>
		</div>
	);
}
