"use client";

import { Check, Download, Minus } from "lucide-react";
import { useMemo, useState } from "react";
import Avatar from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import type {
	EffectivePermissionEntry,
	PermissionSource,
} from "@/lib/rbac/role-admin-helpers";
import { permissionLabel } from "@/lib/rbac/role-admin-helpers";

export type EffectivePermissionsData = {
	user?: {
		userId: string;
		name: string;
		avatarUrl?: string;
	};
	roles: Array<{ roleId: string; roleName: string }>;
	permissions: EffectivePermissionEntry[];
};

function sourceLabel(source: PermissionSource): string {
	return source.type === "role"
		? source.roleName
		: `Included with ${permissionLabel(source.viaKey)}`;
}

function downloadCsv(filename: string, rows: string[][]) {
	const csv = rows
		.map((row) =>
			row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
		)
		.join("\n");
	const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	link.click();
	URL.revokeObjectURL(url);
}

export function EffectivePermissionsPanel({
	data,
	userName,
	userId,
	compact = false,
}: {
	data: EffectivePermissionsData;
	userName: string;
	userId: string;
	compact?: boolean;
}) {
	const [query, setQuery] = useState("");
	const grantedCount = data.permissions.filter((p) => p.sources.length > 0)
		.length;

	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return data.permissions;
		return data.permissions.filter(
			(p) =>
				p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q),
		);
	}, [data.permissions, query]);

	const grouped = useMemo(() => {
		const groups = new Map<string, EffectivePermissionEntry[]>();
		for (const entry of filtered) {
			const list = groups.get(entry.category) ?? [];
			list.push(entry);
			groups.set(entry.category, list);
		}
		return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
	}, [filtered]);

	const exportCsv = () => {
		const rows = [
			["Permission", "Key", "Status", "Sources"],
			...data.permissions.map((p) => [
				p.label,
				p.key,
				p.sources.length > 0 ? "Granted" : "Not granted",
				p.sources.map(sourceLabel).join("; "),
			]),
		];
		downloadCsv("effective-permissions.csv", rows);
	};

	return (
		<div className="space-y-4">
			<div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div className="flex items-center gap-3">
					<Avatar
						name={data.user?.name || userName}
						userId={data.user?.userId || userId}
						imageUrl={data.user?.avatarUrl}
						size="md"
					/>
					<div>
						<p className="text-sm font-semibold text-slate-700">
							{data.user?.name || userName}
						</p>
						<div className="mt-1 flex flex-wrap gap-1.5">
							{data.roles.length === 0 ? (
								<span className="text-xs text-slate-500">No roles</span>
							) : (
								data.roles.map((role) => (
									<span
										key={role.roleId}
										className="caalm-pill border-blue/30 bg-blue/10 text-navy-blue"
									>
										{role.roleName}
									</span>
								))
							)}
						</div>
					</div>
				</div>
				<Button
					type="button"
					variant="ghost"
					className="shrink-0 border border-white/40 bg-white/20 text-slate-600 hover:bg-white/30 hover:text-slate-700"
					onClick={exportCsv}
				>
					<Download className="h-4 w-4" />
					Export CSV
				</Button>
			</div>

			{grantedCount === 0 ? (
				<p className="rounded-lg border border-white/40 bg-white/30 p-3 text-sm text-slate-600">
					This person has no granted permissions in this organization.
				</p>
			) : null}

			<SearchField
				value={query}
				onChange={(e) => setQuery(e.target.value)}
				placeholder="Search permissions by label or key"
				aria-label="Search permissions"
				containerClassName="md:max-w-none"
			/>

			<div
				className={
					compact
						? "max-h-[50vh] space-y-4 overflow-y-auto pr-1"
						: "space-y-4"
				}
			>
				{grouped.length === 0 ? (
					<p className="py-6 text-center text-sm text-slate-500">
						No permissions match your search
					</p>
				) : (
					grouped.map(([category, entries]) => (
						<section key={category} className="space-y-2">
							<h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
								{category.replace(/_/g, " ")}
							</h3>
							<ul className="divide-y divide-slate-200/70">
								{entries.map((entry) => {
									const granted = entry.sources.length > 0;
									return (
										<li key={entry.key} className="py-2">
											<div className="flex flex-wrap items-center gap-2">
												<span className="text-sm font-medium text-slate-700">
													{entry.label}
												</span>
												{granted ? (
													<span className="caalm-pill border-green/30 bg-green/10 text-greenInk">
														<Check className="h-3 w-3" aria-hidden />
														Granted
													</span>
												) : (
													<span className="caalm-pill border-slate-300 bg-white/50 text-slate-600">
														<Minus className="h-3 w-3" aria-hidden />
														Not granted
													</span>
												)}
												{entry.sensitive ? (
													<span className="caalm-pill border-red/30 bg-red/10 text-redInk">
														Sensitive
													</span>
												) : null}
											</div>
											<p className="mt-0.5 text-[10px] text-slate-500">
												{entry.key}
											</p>
											{granted ? (
												<div className="mt-1 flex flex-wrap gap-1.5">
													{entry.sources.map((source, index) => (
														<span
															key={`${entry.key}-${index}`}
															className="caalm-pill border-slate-200 bg-slate-100 text-slate-600"
														>
															{sourceLabel(source)}
														</span>
													))}
												</div>
											) : null}
										</li>
									);
								})}
							</ul>
						</section>
					))
				)}
			</div>
		</div>
	);
}
