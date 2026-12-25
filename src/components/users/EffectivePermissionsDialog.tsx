"use client";

import { ListChecks } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
	EffectivePermissionsPanel,
	type EffectivePermissionsData,
} from "@/components/users/EffectivePermissionsPanel";

/**
 * Read-only inspector: every permission a member effectively holds and the
 * role or broader permission that grants it.
 */
export function EffectivePermissionsDialog({
	open,
	onOpenChange,
	userId,
	userName,
	orgId,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userId: string | null;
	userName: string;
	orgId?: string | null;
}) {
	const [data, setData] = useState<EffectivePermissionsData | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		if (!open || !userId) return;
		let cancelled = false;
		setLoading(true);
		setError(null);
		setData(null);
		const load = async () => {
			try {
				const response = await fetch(
					`/api/admin/users/${encodeURIComponent(userId)}/effective-permissions`,
					{
						headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
					},
				);
				const json = await response.json();
				if (cancelled) return;
				if (json.success) {
					setData(json.data as EffectivePermissionsData);
				} else {
					setError(json.error || "Could not load this person's permissions");
				}
			} catch {
				if (!cancelled) setError("Could not load this person's permissions");
			} finally {
				if (!cancelled) setLoading(false);
			}
		};
		void load();
		return () => {
			cancelled = true;
		};
	}, [open, userId, orgId]);

	return (
		<AppDialog
			open={open}
			onOpenChange={onOpenChange}
			icon={<ListChecks className="h-5 w-5" aria-hidden />}
			title="Effective permissions"
			description={`What ${userName} can do in this organization, and where each permission comes from.`}
			size="form"
			footer={
				userId ? (
					<Button asChild variant="ghost">
						<Link
							href={`/dashboard/admin/users/${encodeURIComponent(userId)}/effective-permissions`}
						>
							Open full view
						</Link>
					</Button>
				) : null
			}
		>
			{loading ? (
				<div className="space-y-3 py-4" role="status" aria-label="Loading permissions">
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-24 w-full" />
					<Skeleton className="h-24 w-full" />
				</div>
			) : error ? (
				<p className="py-6 text-center text-sm text-slate-600">{error}</p>
			) : data && userId ? (
				<EffectivePermissionsPanel
					data={data}
					userName={userName}
					userId={userId}
					compact
				/>
			) : null}
		</AppDialog>
	);
}
