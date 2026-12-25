"use client";

import { Check, Lock, Minus } from "lucide-react";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { SearchField } from "@/components/ui/search-field";
import type { PermissionKey } from "@/constants/permissions";
import { SENSITIVE_PERMISSIONS } from "@/constants/permissions";
import { findSodConflicts } from "@/lib/rbac/sod-rules";
import { cn } from "@/lib/utils";

interface Permission {
	$id: string;
	key: string;
	name: string;
	category: string;
	description?: string;
}

interface PermissionSelectorProps {
	permissions: Permission[];
	selectedPermissions: Set<string>;
	onSelectionChange: (selected: Set<string>) => void;
	disabled?: boolean;
	/**
	 * Read-only view: shows a Granted / Not granted list instead of editable
	 * checkboxes. Use for default/system roles and any viewer without edit rights,
	 * so a locked role never looks like a broken editable one.
	 */
	readOnly?: boolean;
	/** When true, SoD conflicts are shown as errors (custom roles) */
	enforceSod?: boolean;
}

function formatCategoryLabel(category: string): string {
	return category.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const sensitiveSet = new Set(SENSITIVE_PERMISSIONS);

/** Shared tracks so name, description, key, and checkbox line up down the list. */
const PERMISSION_ROW_GRID =
	"grid grid-cols-[minmax(9rem,1fr)_minmax(0,2fr)_14rem_minmax(7.5rem,auto)] items-center gap-x-6 gap-y-1";

function SensitivePill() {
	return (
		<span className="caalm-pill bg-red/10 text-redInk border-red/30">
			Sensitive
		</span>
	);
}

/** Granted / Not granted status pill. Pairs color with an icon and a word so
 * the state never rides on color alone. */
function GrantPill({ granted }: { granted: boolean }) {
	return granted ? (
		<span className="caalm-pill bg-green/10 text-greenInk border-green/30">
			<Check className="h-3 w-3" aria-hidden />
			Granted
		</span>
	) : (
		<span className="caalm-pill border-slate-300 bg-white/50 text-slate-600">
			<Minus className="h-3 w-3" aria-hidden />
			Not granted
		</span>
	);
}

const PermissionSelector: React.FC<PermissionSelectorProps> = ({
	permissions,
	selectedPermissions,
	onSelectionChange,
	disabled = false,
	readOnly = false,
	enforceSod = true,
}) => {
	const [search, setSearch] = useState("");
	const [openCategories, setOpenCategories] = useState<string[]>([]);

	// Search matches name and key only. Category names stay on the grouping.
	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		if (!q) return permissions;
		return permissions.filter((p) => {
			const hay = `${p.name} ${p.key}`.toLowerCase();
			return hay.includes(q);
		});
	}, [permissions, search]);

	const permissionsByCategory = filtered.reduce(
		(acc: Record<string, Permission[]>, perm) => {
			const category = perm.category || "other";
			if (!acc[category]) {
				acc[category] = [];
			}
			acc[category].push(perm);
			return acc;
		},
		{},
	);

	const sortedCategories = Object.entries(permissionsByCategory).sort(
		([a], [b]) => a.localeCompare(b),
	);
	const matchingCategoryKey = sortedCategories
		.map(([category]) => category)
		.join("|");

	useEffect(() => {
		if (!search.trim()) return;
		setOpenCategories(
			matchingCategoryKey ? matchingCategoryKey.split("|") : [],
		);
	}, [search, matchingCategoryKey]);

	const sodConflicts = useMemo(
		() => findSodConflicts([...selectedPermissions] as PermissionKey[]),
		[selectedPermissions],
	);

	const handleToggle = (permissionKey: string) => {
		if (disabled || readOnly) return;

		const newSelected = new Set(selectedPermissions);
		if (newSelected.has(permissionKey)) {
			newSelected.delete(permissionKey);
		} else {
			newSelected.add(permissionKey);
		}
		onSelectionChange(newSelected);
	};

	const handleCategoryToggle = (category: string, select: boolean) => {
		if (disabled || readOnly) return;

		const newSelected = new Set(selectedPermissions);
		const categoryPermissions = permissionsByCategory[category] || [];

		categoryPermissions.forEach((perm) => {
			if (select) {
				newSelected.add(perm.key);
			} else {
				newSelected.delete(perm.key);
			}
		});
		onSelectionChange(newSelected);
	};

	const isCategorySelected = (category: string) => {
		const categoryPermissions = permissionsByCategory[category] || [];
		return (
			categoryPermissions.length > 0 &&
			categoryPermissions.every((perm) => selectedPermissions.has(perm.key))
		);
	};

	const isCategoryPartiallySelected = (category: string) => {
		const categoryPermissions = permissionsByCategory[category] || [];
		const selectedCount = categoryPermissions.filter((perm) =>
			selectedPermissions.has(perm.key),
		).length;
		return selectedCount > 0 && selectedCount < categoryPermissions.length;
	};

	const groupSelectedCount = (category: string) => {
		const categoryPermissions = permissionsByCategory[category] || [];
		return categoryPermissions.filter((perm) =>
			selectedPermissions.has(perm.key),
		).length;
	};

	return (
		<div className="space-y-3">
			<SearchField
				value={search}
				onChange={(e) => setSearch(e.target.value)}
				placeholder="Search permissions by name or key…"
				aria-label="Search permissions"
				containerClassName="md:max-w-none"
			/>

			{sodConflicts.length > 0 ? (
				<div
					className={cn(
						"rounded-md border px-3 py-2 text-sm",
						enforceSod
							? "border-red/30 bg-red/10 text-slate-700"
							: "border-orange/30 bg-orange/10 text-slate-700",
					)}
					role="status"
				>
					<p className="font-medium">
						{enforceSod
							? `Separation of duties conflict (${sodConflicts.length} ${
									sodConflicts.length === 1 ? "pair" : "pairs"
								})`
							: `Separation of duties note (${sodConflicts.length} ${
									sodConflicts.length === 1 ? "pair" : "pairs"
								})`}
					</p>
					<ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-slate-700">
						{sodConflicts.map(([a, b]) => (
							<li key={`${a}-${b}`}>
								{a} cannot be combined with {b} on the same custom role
							</li>
						))}
					</ul>
				</div>
			) : null}

			{sortedCategories.length === 0 ? (
				<p className="py-6 text-center text-sm text-slate-600">
					{search.trim()
						? "No permissions match your search."
						: "No permissions available."}
				</p>
			) : (
				<Accordion
					type="multiple"
					className="space-y-2"
					value={openCategories}
					onValueChange={setOpenCategories}
				>
					{sortedCategories.map(([category, perms]) => {
						const allSelected = isCategorySelected(category);
						const partiallySelected = isCategoryPartiallySelected(category);
						const selectedInGroup = groupSelectedCount(category);
						const totalInGroup = perms.length;
						const categoryLabel = formatCategoryLabel(category);

						return (
							<AccordionItem
								key={category}
								value={category}
								className="group rounded-lg border border-white/35 bg-white/15 px-1 backdrop-blur-sm"
							>
								{/* Header row: name stays left; Select All, checkbox, and the
								   chevron sit on the right. The chevron is a second trigger
								   so Select All is never nested inside a button. */}
								<div className="flex items-center justify-between gap-3 pr-1 group-data-[state=open]:border-b group-data-[state=open]:border-slate-200">
									<div className="min-w-0 flex-1">
										<AccordionTrigger className="w-full px-3 py-3 text-left hover:no-underline [&>svg]:hidden">
											<div className="flex min-w-0 items-center gap-2 sm:gap-3">
												<span className="truncate text-sm font-semibold text-slate-700">
													{categoryLabel}
												</span>
												<span
													className={cn(
														"caalm-pill border-slate-200 bg-white/50 text-slate-600",
														partiallySelected && "ring-1 ring-blueInk/30",
													)}
												>
													{selectedInGroup}/{totalInGroup}
												</span>
											</div>
										</AccordionTrigger>
									</div>
									<div className="flex shrink-0 items-center gap-2">
										{readOnly ? (
											<span className="inline-flex items-center gap-1 text-sm text-slate-600">
												<Lock className="h-4 w-4" aria-hidden />
												Locked
											</span>
										) : (
											<>
												<button
													type="button"
													className="text-xs font-medium text-navy-blue hover:underline"
													disabled={disabled}
													onClick={() =>
														handleCategoryToggle(category, !allSelected)
													}
												>
													{allSelected ? "Deselect All" : "Select All"}
												</button>
												<Checkbox
													checked={
														allSelected
															? true
															: partiallySelected
																? "indeterminate"
																: false
													}
													disabled={disabled || totalInGroup === 0}
													onCheckedChange={(checked) =>
														handleCategoryToggle(category, checked === true)
													}
													aria-label={
														allSelected
															? `Clear all ${totalInGroup} ${categoryLabel} permissions`
															: `Select all ${totalInGroup} ${categoryLabel} permissions`
													}
												/>
											</>
										)}
										<AccordionTrigger
											className="px-2 py-3 hover:no-underline"
											aria-label={`Expand or collapse ${categoryLabel} permissions`}
										/>
									</div>
								</div>
								<AccordionContent className="px-3 pb-2 pt-3">
									<div className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white/10">
										{perms.map((perm) => {
											const rowId = `perm-${perm.$id}`;
											const on = selectedPermissions.has(perm.key);
											const sensitive = sensitiveSet.has(perm.key);
											return (
												<div
													key={perm.$id}
													className={cn(PERMISSION_ROW_GRID, "p-3")}
												>
													<div className="flex min-w-0 items-center gap-2">
														{readOnly ? (
															<p className="text-sm font-medium text-slate-700">
																{perm.name}
															</p>
														) : (
															<Label
																htmlFor={rowId}
																className="cursor-pointer text-sm font-medium text-slate-700"
															>
																{perm.name}
															</Label>
														)}
														{sensitive ? <SensitivePill /> : null}
													</div>
													<p className="min-w-0 text-left text-xs text-slate-600">
														{perm.description || "—"}
													</p>
													<p className="min-w-0 pl-4 text-left text-[10px] text-slate-500">
														{perm.key}
													</p>
													<div className="flex justify-end">
														{readOnly ? (
															<GrantPill granted={on} />
														) : (
															<Checkbox
																id={rowId}
																checked={on}
																disabled={disabled}
																onCheckedChange={() => handleToggle(perm.key)}
																aria-label={`${on ? "Revoke" : "Grant"} ${perm.name}`}
															/>
														)}
													</div>
												</div>
											);
										})}
									</div>
								</AccordionContent>
							</AccordionItem>
						);
					})}
				</Accordion>
			)}
		</div>
	);
};

export default PermissionSelector;
