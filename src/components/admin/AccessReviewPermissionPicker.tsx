"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { SENSITIVE_PERMISSIONS } from "@/constants/permissions";
import { cn } from "@/lib/utils";

export type AccessReviewPermission = {
	$id: string;
	key: string;
	name: string;
	category: string;
	description?: string;
};

const sensitiveSet = new Set(SENSITIVE_PERMISSIONS);

function formatCategoryLabel(category: string): string {
	if (category.toLowerCase() === "it") return "IT";
	return category.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function matchesQuery(perm: AccessReviewPermission, query: string): boolean {
	const hay = `${perm.name} ${perm.key} ${perm.category}`.toLowerCase();
	return hay.includes(query);
}

export function AccessReviewPermissionPicker({
	permissions,
	selectedKeys,
	onSelectionChange,
	query,
	onQueryChange,
	activeCategory,
	onActiveCategoryChange,
	holderCounts,
	loading,
	catalogError,
	onRetry,
}: {
	permissions: AccessReviewPermission[];
	selectedKeys: Set<string>;
	onSelectionChange: (next: Set<string>) => void;
	query: string;
	onQueryChange: (value: string) => void;
	activeCategory: string | null;
	onActiveCategoryChange: (category: string) => void;
	holderCounts: Record<string, number> | null;
	loading: boolean;
	catalogError: boolean;
	onRetry: () => void;
}) {
	const railRef = useRef<HTMLDivElement>(null);
	const q = query.trim().toLowerCase();
	const searching = q.length > 0;
	// Null means the search pane shows every category. Clicking a rail row
	// narrows to that category. Clearing the query drops the narrowing.
	const [searchScope, setSearchScope] = useState<string | null>(null);

	useEffect(() => {
		if (!searching) setSearchScope(null);
	}, [searching]);

	const byCategory = useMemo(() => {
		const map = new Map<string, AccessReviewPermission[]>();
		for (const perm of permissions) {
			const category = perm.category || "other";
			const list = map.get(category) ?? [];
			list.push(perm);
			map.set(category, list);
		}
		for (const list of map.values()) {
			list.sort((a, b) => a.name.localeCompare(b.name));
		}
		return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
	}, [permissions]);

	const categories = byCategory.map(([category]) => category);
	const resolvedCategory =
		activeCategory && categories.includes(activeCategory)
			? activeCategory
			: (categories[0] ?? null);

	const matchCount = (category: string) => {
		const list = byCategory.find(([c]) => c === category)?.[1] ?? [];
		if (!searching) return list.length;
		return list.filter((p) => matchesQuery(p, q)).length;
	};

	const visiblePerms = useMemo(() => {
		if (!searching) {
			return byCategory.find(([c]) => c === resolvedCategory)?.[1] ?? [];
		}
		const matches = permissions.filter((p) => matchesQuery(p, q));
		if (searchScope) {
			return matches.filter((p) => (p.category || "other") === searchScope);
		}
		return matches;
	}, [permissions, byCategory, searching, q, resolvedCategory, searchScope]);

	const groupedVisible = useMemo(() => {
		if (!searching || searchScope) return null;
		const map = new Map<string, AccessReviewPermission[]>();
		for (const perm of visiblePerms) {
			const category = perm.category || "other";
			const list = map.get(category) ?? [];
			list.push(perm);
			map.set(category, list);
		}
		return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
	}, [visiblePerms, searching, searchScope]);

	const toggleKey = (key: string, on: boolean) => {
		const next = new Set(selectedKeys);
		if (on) next.add(key);
		else next.delete(key);
		onSelectionChange(next);
	};

	const setCategory = (category: string, on: boolean) => {
		const next = new Set(selectedKeys);
		for (const perm of byCategory.find(([c]) => c === category)?.[1] ?? []) {
			if (on) next.add(perm.key);
			else next.delete(perm.key);
		}
		onSelectionChange(next);
	};

	const setVisible = (on: boolean) => {
		const next = new Set(selectedKeys);
		for (const perm of visiblePerms) {
			if (on) next.add(perm.key);
			else next.delete(perm.key);
		}
		onSelectionChange(next);
	};

	const chooseCategory = (category: string) => {
		onActiveCategoryChange(category);
		if (searching) setSearchScope(category);
	};

	const moveRail = (from: string, delta: number) => {
		const index = categories.indexOf(from);
		if (index < 0) return;
		const next = categories[index + delta];
		if (!next) return;
		chooseCategory(next);
		const buttons = railRef.current?.querySelectorAll<HTMLButtonElement>(
			"[data-category-row]",
		);
		buttons?.[index + delta]?.focus();
	};

	const selectedSensitive = [...selectedKeys].filter((k) =>
		sensitiveSet.has(k),
	).length;

	if (catalogError) {
		return (
			<div className="flex flex-col items-start gap-2 rounded-lg border border-white/40 bg-white/30 p-3 text-sm text-slate-700">
				<p>
					We couldn&apos;t load the list of permissions to review. Start stays
					off until it loads.
				</p>
				<button
					type="button"
					className="text-sm font-medium text-navy-blue hover:underline"
					onClick={onRetry}
				>
					Try again
				</button>
			</div>
		);
	}

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-end justify-between gap-2">
				<p className="text-sm font-medium text-slate-700">
					Permissions to review
				</p>
				<p className="text-sm text-slate-600">
					{loading
						? "Loading permissions"
						: `${selectedKeys.size} of ${permissions.length} selected${
								permissions.length > 0
									? ` · ${selectedSensitive} sensitive`
									: ""
							}`}
				</p>
			</div>
			<SearchField
				value={query}
				onChange={(e) => onQueryChange(e.target.value)}
				placeholder={
					permissions.length
						? `Search all ${permissions.length} permissions by name, key, or category`
						: "Search permissions by name, key, or category"
				}
				aria-label="Search permissions to review"
				containerClassName="md:max-w-none"
			/>

			{loading ? (
				<div
					className="grid h-[348px] overflow-hidden rounded-lg border border-slate-300 min-[900px]:grid-cols-[260px_1fr]"
					role="status"
					aria-label="Loading permissions"
				>
					<div className="space-y-2 bg-slate-200/40 p-3 min-[900px]:border-r min-[900px]:border-slate-300">
						{Array.from({ length: 6 }).map((_, i) => (
							<Skeleton key={`rail-sk-${i}`} className="h-8 w-full" />
						))}
					</div>
					<div className="space-y-2 p-3">
						{Array.from({ length: 5 }).map((_, i) => (
							<Skeleton key={`pane-sk-${i}`} className="h-12 w-full" />
						))}
					</div>
				</div>
			) : (
				<div className="grid h-[348px] overflow-hidden rounded-lg border border-slate-300 min-[900px]:grid-cols-[260px_1fr]">
					<div
						ref={railRef}
						className="flex gap-2 overflow-x-auto bg-slate-200/40 p-2 min-[900px]:flex min-[900px]:h-full min-[900px]:flex-col min-[900px]:overflow-hidden min-[900px]:border-r min-[900px]:border-slate-300 min-[900px]:p-0"
						role="listbox"
						aria-label="Permission categories"
					>
						<p className="hidden w-full shrink-0 border-b border-slate-300 bg-slate-200 px-3 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 min-[900px]:block">
							Category
						</p>
						<div className="contents min-[900px]:block min-[900px]:min-h-0 min-[900px]:w-full min-[900px]:flex-1 min-[900px]:space-y-0.5 min-[900px]:overflow-y-auto min-[900px]:px-2 min-[900px]:py-2">
							{byCategory.map(([category, list]) => {
								const selectedIn = list.filter((p) =>
									selectedKeys.has(p.key),
								).length;
								const allOn = selectedIn === list.length && list.length > 0;
								const someOn = selectedIn > 0 && selectedIn < list.length;
								const matches = matchCount(category);
								const active = searching
									? searchScope === category
									: resolvedCategory === category;
								const dimmed = searching && matches === 0;
								return (
									<div
										key={category}
										className={cn(
											"flex w-full shrink-0 items-center gap-1.5 rounded-sm px-2 py-1.5 text-xs font-medium transition-all duration-200",
											active
												? "bg-white text-navy-blue shadow-sm"
												: "text-slate-600 hover:bg-white hover:text-slate-700 hover:shadow-sm",
											dimmed && "opacity-50",
										)}
									>
										<Checkbox
											checked={allOn ? true : someOn ? "indeterminate" : false}
											onCheckedChange={(value) =>
												setCategory(category, value === true)
											}
											aria-label={`Select all ${list.length} ${formatCategoryLabel(category)} permissions`}
										/>
										<button
											type="button"
											data-category-row
											role="option"
											aria-selected={active}
											aria-label={`Show ${formatCategoryLabel(category)} permissions`}
											className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blueInk/40"
											onClick={() => chooseCategory(category)}
											onKeyDown={(e) => {
												if (e.key === "ArrowDown" || e.key === "ArrowRight") {
													e.preventDefault();
													moveRail(category, 1);
												} else if (
													e.key === "ArrowUp" ||
													e.key === "ArrowLeft"
												) {
													e.preventDefault();
													moveRail(category, -1);
												}
											}}
										>
											<span className="min-w-0 flex-1 truncate">
												{formatCategoryLabel(category)}
											</span>
											<span className="shrink-0 tabular-nums text-[11px] font-normal text-slate-400">
												{searching ? matches : `${selectedIn}/${list.length}`}
											</span>
										</button>
									</div>
								);
							})}
						</div>
					</div>

					<div className="flex min-h-0 flex-col">
						<div className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-slate-300 bg-slate-200 px-3 py-2">
							<p className="truncate text-xs font-semibold uppercase tracking-wide text-slate-600">
								{searching
									? searchScope
										? `${formatCategoryLabel(searchScope)} matches`
										: "All matches"
									: `${formatCategoryLabel(resolvedCategory || "permissions")} · ${
											visiblePerms.length
										} permissions`}
							</p>
							<div className="flex shrink-0 items-center">
								<button
									type="button"
									className="text-xs font-medium text-navy-blue hover:underline"
									onClick={() => setVisible(true)}
								>
									{searching
										? `Select all ${visiblePerms.length} matches`
										: "Select all"}
								</button>
								<span className="mx-2 h-3 w-px bg-slate-300" aria-hidden />
								<button
									type="button"
									className="text-xs font-medium text-navy-blue hover:underline"
									onClick={() => setVisible(false)}
								>
									Clear
								</button>
							</div>
						</div>
						<div className="min-h-0 flex-1 overflow-y-auto">
							{visiblePerms.length === 0 ? (
								<div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
									<p className="text-sm text-slate-600">
										{searching
											? "No permissions match your search."
											: "No permissions in this category."}
									</p>
									{searching ? (
										<button
											type="button"
											className="text-sm font-medium text-navy-blue hover:underline"
											onClick={() => onQueryChange("")}
										>
											Clear search
										</button>
									) : null}
								</div>
							) : groupedVisible ? (
								groupedVisible.map(([category, list]) => (
									<div key={category}>
										<p className="sticky top-0 z-10 border-b border-slate-300 bg-slate-200 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
											{formatCategoryLabel(category)}
										</p>
										{list.map((perm) => (
											<PermissionRow
												key={perm.$id}
												perm={perm}
												checked={selectedKeys.has(perm.key)}
												holderCount={holderCounts?.[perm.key]}
												onCheckedChange={(on) => toggleKey(perm.key, on)}
											/>
										))}
									</div>
								))
							) : (
								visiblePerms.map((perm) => (
									<PermissionRow
										key={perm.$id}
										perm={perm}
										checked={selectedKeys.has(perm.key)}
										holderCount={holderCounts?.[perm.key]}
										onCheckedChange={(on) => toggleKey(perm.key, on)}
									/>
								))
							)}
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

function PermissionRow({
	perm,
	checked,
	holderCount,
	onCheckedChange,
}: {
	perm: AccessReviewPermission;
	checked: boolean;
	holderCount?: number;
	onCheckedChange: (on: boolean) => void;
}) {
	const sensitive = sensitiveSet.has(perm.key);
	return (
		<label className="flex cursor-pointer items-start gap-3 border-b border-slate-300/60 px-3 py-2.5 last:border-b-0">
			<Checkbox
				checked={checked}
				onCheckedChange={(value) => onCheckedChange(value === true)}
				aria-label={perm.name}
				className="mt-0.5"
			/>
			<span className="min-w-0 flex-1">
				<span className="block text-sm font-medium text-slate-700">
					{perm.name}
				</span>
				<span className="mt-0.5 block font-mono text-[10px] text-slate-500">
					{perm.key}
				</span>
			</span>
			{typeof holderCount === "number" ? (
				<span className="shrink-0 text-xs tabular-nums text-slate-500">
					{holderCount} {holderCount === 1 ? "holder" : "holders"}
				</span>
			) : null}
			{sensitive ? (
				<span className="caalm-pill shrink-0 border-red/30 bg-red/10 text-redInk">
					Sensitive
				</span>
			) : null}
		</label>
	);
}
