"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
	EffectivePermissionsPanel,
	type EffectivePermissionsData,
} from "@/components/users/EffectivePermissionsPanel";
import { useOrganization } from "@/contexts/OrganizationContext";

export default function EffectivePermissionsPage({
	userId,
}: {
	userId: string;
}) {
	const { orgId } = useOrganization();
	const [data, setData] = useState<EffectivePermissionsData | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);

	const load = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const response = await fetch(
				`/api/admin/users/${encodeURIComponent(userId)}/effective-permissions`,
				{
					headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
				},
			);
			const json = await response.json();
			if (json.success) {
				setData(json.data as EffectivePermissionsData);
			} else {
				setError(json.error || "Could not load this person's permissions");
			}
		} catch {
			setError("Could not load this person's permissions");
		} finally {
			setLoading(false);
		}
	}, [userId, orgId]);

	useEffect(() => {
		void load();
	}, [load]);

	return (
		<div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8 xl:px-12">
			<Link
				href="/dashboard/user-management"
				className="inline-flex w-fit items-center gap-1.5 text-sm text-slate-600 hover:text-slate-700"
			>
				<ArrowLeft className="h-4 w-4" aria-hidden />
				User management
			</Link>
			<div>
				<h1 className="h1 sidebar-gradient-text">Effective permissions</h1>
				<p className="mt-2 text-sm text-slate-600">
					Every permission in the catalog, whether this person has it, and
					where a grant comes from.
				</p>
			</div>
			<Card className="glass-card overflow-hidden">
				<div className="glass-card-cap" />
				<CardContent className="p-4 sm:p-6">
					{loading ? (
						<div className="space-y-3" role="status" aria-label="Loading permissions">
							<Skeleton className="h-12 w-64" />
							<Skeleton className="h-10 w-full" />
							<Skeleton className="h-40 w-full" />
						</div>
					) : error ? (
						<div className="flex flex-col items-center gap-3 py-12 text-center">
							<p className="h5 sidebar-gradient-text">
								Could not load permissions
							</p>
							<p className="body-2 max-w-md text-slate-600">{error}</p>
							<Button
								type="button"
								className="primary-btn"
								onClick={() => void load()}
							>
								Try again
							</Button>
						</div>
					) : data ? (
						<EffectivePermissionsPanel
							data={data}
							userName={data.user?.name || "This person"}
							userId={userId}
						/>
					) : null}
				</CardContent>
			</Card>
		</div>
	);
}
