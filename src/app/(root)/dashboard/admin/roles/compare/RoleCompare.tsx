"use client";

import { ArrowLeft, Check, Columns3, Minus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	DATA_TABLE_BODY_ROW_BASE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { LoadingSpinner } from "@/components/ui/loading";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import {
	buildRoleComparison,
	isSensitivePermission,
	type RoleForCompare,
} from "@/lib/rbac/role-admin-helpers";
import { cn } from "@/lib/utils";

const MAX_SELECTED = 4;

type RoleWithKeys = {
	$id: string;
	name: string;
	isSystemRole: boolean;
	permissionKeys?: string[];
};

type CompareFilter = "all" | "differences";

const RoleCompare = () => {
	const [roles, setRoles] = useState<RoleWithKeys[]>([]);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [filter, setFilter] = useState<CompareFilter>("differences");
	const [loading, setLoading] = useState(true);
	const { orgId } = useOrganization();
	const { toast } = useToast();
	const router = useRouter();

	useEffect(() => {
		let cancelled = false;
		const load = async () => {
			setLoading(true);
			try {
				const response = await fetch("/api/admin/roles?include=details", {
					headers: orgId?.trim() ? { "x-org-id": orgId.trim() } : undefined,
				});
				const data = await response.json();
				if (cancelled) return;
				if (data.success) {
					const list = (data.data || []) as RoleWithKeys[];
					setRoles(list);
					setSelectedIds(list.slice(0, 2).map((r) => r.$id));
				} else {
					toast({
						title: "Error",
						description: data.error || "Failed to fetch roles",
						variant: "destructive",
					});
				}
			} catch {
				if (!cancelled) {
					toast({
						title: "Error",
						description: "Failed to fetch roles",
						variant: "destructive",
					});
				}
			} finally {
				if (!cancelled) setLoading(false);
			}
		};
		void load();
		return () => {
			cancelled = true;
		};
	}, [orgId, toast]);

	const selectedRoles = useMemo<RoleForCompare[]>(
		() =>
			selectedIds
				.map((id) => roles.find((r) => r.$id === id))
				.filter((r): r is RoleWithKeys => Boolean(r))
				.map((r) => ({
					id: r.$id,
					name: r.name,
					permissionKeys: r.permissionKeys ?? [],
				})),
		[roles, selectedIds],
	);

	const allRows = useMemo(
		() => buildRoleComparison(selectedRoles),
		[selectedRoles],
	);
	const rows = useMemo(
		() =>
			filter === "differences" ? allRows.filter((r) => r.differs) : allRows,
		[allRows, filter],
	);
	const differenceCount = allRows.filter((r) => r.differs).length;

	const toggleRole = (roleId: string, checked: boolean) => {
		setSelectedIds((prev) => {
			if (!checked) return prev.filter((id) => id !== roleId);
			if (prev.includes(roleId) || prev.length >= MAX_SELECTED) return prev;
			return [...prev, roleId];
		});
	};

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6">
			<Button
				variant="ghost"
				size="sm"
				className="mb-4 shrink-0 text-slate-600 hover:text-slate-700 bg-white/20 backdrop-blur border border-white/40 hover:bg-white/30 transition-all duration-300"
				onClick={() => router.push("/dashboard/admin/roles")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>

			<div>
				<h1 className="h1 capitalize sidebar-gradient-text">Compare roles</h1>
				<p className="mt-2 text-sm text-slate-600 sm:text-base">
					Pick up to {MAX_SELECTED} roles to see their permissions side by side.
				</p>
			</div>

			{loading ? (
				<LoadingSpinner
					size="lg"
					label="Loading roles…"
					className="min-h-[240px] !p-0 py-16"
				/>
			) : (
				<div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr]">
					<Card className="glass-card w-full self-start">
						<div className="glass-card-cap" />
						<CardContent className="space-y-3 p-4">
							<p className="text-sm font-semibold text-slate-700">Roles</p>
							<ul className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
								{roles.map((role) => {
									const checked = selectedIds.includes(role.$id);
									const disabled =
										!checked && selectedIds.length >= MAX_SELECTED;
									return (
										<li key={role.$id}>
											<label
												className={cn(
													"flex cursor-pointer items-center gap-2 text-sm text-slate-700",
													disabled && "cursor-not-allowed opacity-60",
												)}
											>
												<Checkbox
													checked={checked}
													disabled={disabled}
													onCheckedChange={(value) =>
														toggleRole(role.$id, value === true)
													}
												/>
												<span>{role.name}</span>
												{role.isSystemRole ? (
													<span className="text-xs text-slate-500">
														Default
													</span>
												) : null}
											</label>
										</li>
									);
								})}
							</ul>
						</CardContent>
					</Card>

					<div className="space-y-4">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<SegmentedToggle<CompareFilter>
								value={filter}
								onChange={setFilter}
								ariaLabel="Which permissions to show"
								tabs={[
									{
										value: "differences",
										label: "Differences only",
										count: differenceCount,
									},
									{
										value: "all",
										label: "All permissions",
										count: allRows.length,
									},
								]}
							/>
						</div>
						<Card className="glass-card w-full">
							<div className="glass-card-cap" />
							<CardContent className="p-6">
								{selectedRoles.length < 2 ? (
									<p className="body-2 flex items-center justify-center gap-2 py-10 text-center text-slate-500">
										<Columns3 className="h-4 w-4" aria-hidden />
										Pick at least two roles to compare.
									</p>
								) : rows.length === 0 ? (
									<p className="body-2 py-10 text-center text-slate-500">
										{filter === "differences"
											? "These roles grant exactly the same permissions."
											: "None of these roles grant any permissions."}
									</p>
								) : (
									<CaalmDataTable className="pb-0">
										<TableHeader className="[&_tr]:border-b-0">
											<TableRow className={DATA_TABLE_HEADER_ROW}>
												<TableHead
													className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}
												>
													Permission
												</TableHead>
												{selectedRoles.map((role) => (
													<TableHead
														key={role.id}
														className={`${DATA_TABLE_HEADER_CELL} px-3 text-center`}
													>
														{role.name}
													</TableHead>
												))}
											</TableRow>
										</TableHeader>
										<TableBody className="[&_tr:last-child>td]:border-b-0">
											{rows.map((row) => (
												<TableRow
													key={row.key}
													className={DATA_TABLE_BODY_ROW_BASE}
												>
													<TableCell className="py-3">
														<span className={DATA_TABLE_BODY_TEXT}>
															{row.label}
														</span>
														{isSensitivePermission(row.key) ? (
															<span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
																Sensitive
															</span>
														) : null}
													</TableCell>
													{selectedRoles.map((role) => (
														<TableCell
															key={role.id}
															className="py-3 text-center"
														>
															{row.granted[role.id] ? (
																<Check
																	className="mx-auto h-4 w-4 text-emerald-600"
																	aria-label="Granted"
																/>
															) : (
																<Minus
																	className="mx-auto h-4 w-4 text-slate-400"
																	aria-label="Not granted"
																/>
															)}
														</TableCell>
													))}
												</TableRow>
											))}
										</TableBody>
									</CaalmDataTable>
								)}
							</CardContent>
						</Card>
					</div>
				</div>
			)}
		</div>
	);
};

export default RoleCompare;
