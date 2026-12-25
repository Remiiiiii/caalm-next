"use client";

import { ClipboardCheck, KeyRound, Save, Shield } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import useSWR from "swr";
import { PermissionGate } from "@/components/PermissionGate";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import { CardContent, Card as GlassCard } from "@/components/ui/card";
import { LoadingSpinner } from "@/components/ui/loading";
import { Switch } from "@/components/ui/switch";
import { PERMISSIONS } from "@/constants/permissions";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { usePermissions } from "@/hooks/usePermissions";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import type { Organization } from "@/lib/rbac/organizations";
import { fetcher } from "@/lib/swr-config";

interface OrgResponse {
	success: boolean;
	data: { organization: Organization };
}

export default function SecuritySettingsPage() {
	const { orgId } = useOrganization();
	const { toast } = useToast();
	const { ensureStepUp } = useStepUp();
	const { permissions } = usePermissions();
	const canEditPolicy = permissions.includes(PERMISSIONS.SETTINGS.EDIT);
	const canManageSso = permissions.includes(PERMISSIONS.SSO.MANAGE);
	const canManageReviews = permissions.includes(
		PERMISSIONS.ACCESS_REVIEWS.MANAGE,
	);

	const url = orgId
		? `/api/organizations?orgId=${encodeURIComponent(orgId)}`
		: "/api/organizations";
	const { data, isLoading, mutate } = useSWR<OrgResponse>(
		canEditPolicy ? url : null,
		fetcher,
	);
	const org = data?.data?.organization;
	const [require2fa, setRequire2fa] = useState(false);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!org) return;
		setRequire2fa(Boolean(org.settings?.require2fa));
	}, [org]);

	const handleSavePolicy = useCallback(async () => {
		const require2faChanged = Boolean(org?.settings?.require2fa) !== require2fa;
		if (require2faChanged && !(await ensureStepUp())) {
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
						settings: { require2fa },
					}),
				},
			);
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(
					typeof body.error === "string" ? body.error : "Save failed",
				);
			}
			toast({ title: "Security policy saved" });
			await mutate();
		} catch (error) {
			console.error("[CLIENT] SecuritySettingsPage:", error);
			toast({
				title: "Could not save",
				description: toUserFacingErrorMessage(
					error,
					"Could not save the security policy. Please try again.",
				),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	}, [orgId, org, require2fa, mutate, toast, ensureStepUp]);

	if (canEditPolicy && isLoading) {
		return (
			<div className="py-12 flex justify-center">
				<LoadingSpinner size="sm" label="Loading security settings…" />
			</div>
		);
	}

	return (
		<div className="space-y-6">
			{canEditPolicy ? (
				<GlassCard className="glass-card">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6 bg-slate-50 space-y-4">
						<div className="flex items-center gap-2 mb-2">
							<Shield className="h-4 w-4 text-navy-blue" />
							<p className="text-sm font-medium sidebar-gradient-text">
								Sign-in policy
							</p>
						</div>
						<div className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2">
							<div>
								<p className="text-sm font-medium text-slate-700">
									Require 2FA for org members
								</p>
								<p className="text-xs text-slate-500">
									Users still set up 2FA on My Settings. Company SSO accounts
									follow the company sign-in.
								</p>
							</div>
							<Switch checked={require2fa} onCheckedChange={setRequire2fa} />
						</div>
						<PermissionGate permission={PERMISSIONS.SETTINGS.EDIT}>
							<Button
								type="button"
								className="primary-btn px-3 sm:px-4 cursor-pointer"
								disabled={saving}
								onClick={handleSavePolicy}
							>
								<PendingActionLabel
									pending={saving}
									idleIcon={Save}
									idleLabel="Save security policy"
									pendingLabel="Saving…"
								/>
							</Button>
						</PermissionGate>
					</CardContent>
				</GlassCard>
			) : null}

			{canManageSso ? (
				<GlassCard className="glass-card">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6 space-y-3">
						<div className="flex items-center gap-2">
							<KeyRound className="h-4 w-4 text-navy-blue" />
							<p className="text-sm font-medium sidebar-gradient-text">
								SSO and SCIM
							</p>
						</div>
						<p className="text-sm text-slate-600">
							Connect company sign-in and directory provisioning.
						</p>
						<Button asChild className="primary-btn px-3 sm:px-4 cursor-pointer">
							<Link href="/dashboard/admin/sso">
								<KeyRound className="h-4 w-4" />
								Open SSO settings
							</Link>
						</Button>
					</CardContent>
				</GlassCard>
			) : null}

			{canManageReviews ? (
				<GlassCard className="glass-card">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6 space-y-3">
						<div className="flex items-center gap-2">
							<ClipboardCheck className="h-4 w-4 text-navy-blue" />
							<p className="text-sm font-medium sidebar-gradient-text">
								Access reviews
							</p>
						</div>
						<p className="text-sm text-slate-600">
							Review who still needs sensitive access, then keep or revoke it.
						</p>
						<Button asChild className="primary-btn px-3 sm:px-4 cursor-pointer">
							<Link href="/dashboard/admin/access-reviews">
								<ClipboardCheck className="h-4 w-4" />
								Open access reviews
							</Link>
						</Button>
					</CardContent>
				</GlassCard>
			) : null}
		</div>
	);
}
