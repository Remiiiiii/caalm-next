"use client";

import { ListChecks } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AppDialog } from "@/components/ui/app-dialog";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading";
import type {
	EffectivePermissionEntry,
	PermissionSource,
} from "@/lib/rbac/role-admin-helpers";
import { permissionLabel } from "@/lib/rbac/role-admin-helpers";

type EffectivePermissionsData = {
	roles: Array<{ roleId: string; roleName: string }>;
	permissions: EffectivePermissionEntry[];
};

function sourceText(source: PermissionSource): string {
	return source.type === "role"
		? `Role: ${source.roleName}`
		: `Included with ${permissionLabel(source.viaKey)}`;
}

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
	const [query, setQuery] = useState("");

	useEffect(() => {
		if (!open || !userId) return;
		let cancelled = false;
		setLoading(true);
		setError(null);
		setData(null);
		setQuery("");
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

	const filtered = useMemo(() => {
		const list = data?.permissions ?? [];
		const q = query.trim().toLowerCase();
		if (!q) return list;
		return list.filter(
			(p) =>
				p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q),
		);
	}, [data, query]);

	return (
		<AppDialog
			open={open}
			onOpenChange={onOpenChange}
			icon={<ListChecks className="h-5 w-5" aria-hidden />}
			title="Effective permissions"
			description={`What ${userName} can do in this organization, and where each permission comes from.`}
			size="form"
		>
			{loading ? (
				<LoadingSpinner
					size="md"
					label="Loading permissions…"
					className="min-h-[160px] !p-0"
				/>
			) : error ? (
				<p className="py-6 text-center text-sm text-slate-600">{error}</p>
			) : data ? (
				<div className="space-y-4">
					<p className="text-sm text-slate-600">
						{data.roles.length === 0
							? "This person has no roles in this organization."
							: `Roles: ${data.roles.map((r) => r.roleName).join(", ")}`}
					</p>
					{data.permissions.length > 0 ? (
						<>
							<Input
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder="Search permissions..."
								className="border-white/40 bg-white/40"
								aria-label="Search permissions"
							/>
							<ul className="max-h-[50vh] divide-y divide-slate-200/70 overflow-y-auto pr-1">
								{filtered.map((p) => (
									<li key={p.key} className="py-2">
										<div className="flex items-center gap-2">
											<span className="text-sm font-medium text-slate-700">
												{p.label}
											</span>
											{p.sensitive ? (
												<span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
													Sensitive
												</span>
											) : null}
										</div>
										<p className="mt-0.5 text-xs text-slate-500">
											{p.sources.map(sourceText).join(" · ")}
										</p>
									</li>
								))}
								{filtered.length === 0 ? (
									<li className="py-6 text-center text-sm text-slate-500">
										No permissions match your search
									</li>
								) : null}
							</ul>
						</>
					) : null}
				</div>
			) : null}
		</AppDialog>
	);
}
