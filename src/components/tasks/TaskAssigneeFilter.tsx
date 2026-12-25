"use client";

import { Check, ChevronDown, Search, Users } from "lucide-react";
import Image from "next/image";
import { useMemo, useState } from "react";
import Avatar from "@/components/ui/avatar";
import { DropdownScrollArea } from "@/components/ui/DropdownScrollArea";
import {
	DROPDOWN_ITEM_LABEL_CLASS,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
	CONTRACT_DEPARTMENTS,
	DIVISION_TO_DEPARTMENT,
	formatDivisionName,
	USER_DIVISIONS,
	type UserDivision,
} from "../../../constants";
import {
	TASK_DOCK_TRIGGER,
	TASK_FILTER_PILL_TRIGGER,
} from "./task-filter-pill";
import type { TaskPerson } from "./task-ui";

/** Matches department `SelectTrigger` / `glass-form-control` field shape. */
const FIELD_TRIGGER =
	"glass-form-control flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-md border-[0.25px] border-slate-300 bg-white px-3 py-2 text-left text-sm font-normal text-slate-700 hover:border-blue-300 focus-visible:outline-none focus-visible:border-[#078FAB] focus-visible:ring-1 focus-visible:ring-[#078FAB] disabled:cursor-not-allowed disabled:opacity-50";

function parseCsvIds(value: string): string[] {
	return value
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);
}

type DeptNode = {
	name: string;
	direct: TaskPerson[];
	divisions: Array<{ name: string; people: TaskPerson[] }>;
};

function normalizeLabel(value: string | null | undefined): string {
	return (value || "").trim().toLowerCase();
}

function isUnscopedDepartment(value: string | null | undefined): boolean {
	const key = normalizeLabel(value);
	return !key || key === "other";
}

/** Full org department list with nested divisions (never an "Other" bucket). */
function buildOrgDepartmentCatalog(): Array<{
	name: string;
	divisions: string[];
}> {
	return CONTRACT_DEPARTMENTS.map((name) => ({
		name,
		divisions: USER_DIVISIONS.filter(
			(code) => DIVISION_TO_DEPARTMENT[code] === name,
		).map((code) => formatDivisionName(code)),
	}));
}

function divisionMatchKeys(displayName: string): Set<string> {
	const keys = new Set<string>([normalizeLabel(displayName)]);
	for (const code of USER_DIVISIONS) {
		const formatted = formatDivisionName(code as UserDivision);
		if (normalizeLabel(formatted) !== normalizeLabel(displayName)) continue;
		keys.add(code.toLowerCase());
		keys.add(normalizeLabel(formatted));
	}
	return keys;
}

function buildDepartmentTree(people: TaskPerson[]): DeptNode[] {
	const catalog = buildOrgDepartmentCatalog();
	const placed = new Set<string>();

	const nodes: DeptNode[] = catalog.map((dept) => {
		const deptKey = normalizeLabel(dept.name);
		const members = people.filter(
			(person) =>
				!isUnscopedDepartment(person.department) &&
				normalizeLabel(person.department) === deptKey,
		);

		const divisions = dept.divisions.map((divName) => {
			const aliases = divisionMatchKeys(divName);
			const divPeople = members.filter((person) => {
				const raw = person.division?.trim();
				if (!raw) return false;
				return (
					aliases.has(normalizeLabel(raw)) || aliases.has(raw.toLowerCase())
				);
			});
			for (const person of divPeople) placed.add(person.id);
			return {
				name: divName,
				people: [...divPeople].sort((a, b) => a.name.localeCompare(b.name)),
			};
		});

		const direct = members
			.filter((person) => !placed.has(person.id))
			.sort((a, b) => a.name.localeCompare(b.name));
		for (const person of direct) placed.add(person.id);

		return { name: dept.name, direct, divisions };
	});

	// Keep non-catalog departments visible (still never invent an "Other" group).
	const knownDepts = new Set(catalog.map((dept) => normalizeLabel(dept.name)));
	const extras = new Map<string, TaskPerson[]>();
	for (const person of people) {
		if (placed.has(person.id)) continue;
		if (isUnscopedDepartment(person.department)) continue;
		const name = person.department!.trim();
		if (knownDepts.has(normalizeLabel(name))) continue;
		const list = extras.get(name) || [];
		list.push(person);
		extras.set(name, list);
	}

	for (const [name, members] of Array.from(extras.entries()).sort(([a], [b]) =>
		a.localeCompare(b),
	)) {
		const byDivision = new Map<string, TaskPerson[]>();
		const direct: TaskPerson[] = [];
		for (const person of members) {
			const div = person.division?.trim();
			if (!div) {
				direct.push(person);
				continue;
			}
			const list = byDivision.get(div) || [];
			list.push(person);
			byDivision.set(div, list);
		}
		nodes.push({
			name,
			direct: direct.sort((a, b) => a.name.localeCompare(b.name)),
			divisions: Array.from(byDivision.entries())
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([divName, divPeople]) => ({
					name: divName,
					people: divPeople.sort((a, b) => a.name.localeCompare(b.name)),
				})),
		});
	}

	return nodes;
}

function PersonRow({
	person,
	selected,
	onSelect,
}: {
	person: TaskPerson;
	selected: boolean;
	onSelect: () => void;
}) {
	return (
		<DropdownMenuItem
			className="cursor-pointer gap-2"
			onSelect={(e) => {
				e.preventDefault();
				onSelect();
			}}
		>
			<Avatar
				name={person.name}
				userId={person.id}
				size="sm"
				imageUrl={person.imageUrl}
			/>
			<span
				className={cn("min-w-0 flex-1 truncate", DROPDOWN_ITEM_LABEL_CLASS)}
			>
				{person.name}
			</span>
			{selected ? (
				<Check className="h-4 w-4 shrink-0 text-navy-blue" aria-hidden />
			) : null}
		</DropdownMenuItem>
	);
}

function DepartmentIcon() {
	return (
		<Image
			src="/assets/icons/department.svg"
			alt=""
			width={16}
			height={16}
			className="shrink-0"
			aria-hidden
		/>
	);
}

/**
 * Nested assignee picker (department → division → people).
 * `mode="filter"` includes All / Unassigned; `mode="assign"` is for bulk assign;
 * `mode="pick"` is add-only (mail recipients) with no All / Unassigned rows;
 * `mode="single"` is one-person pick with no Unassigned row.
 */
export function TaskAssigneeFilter({
	value,
	people,
	onChange,
	mode = "filter",
	triggerLabel,
	ariaLabel = "Filter by assignee",
	variant = "filter",
	open: openProp,
	onOpenChange,
	disabled,
	id,
}: {
	/** "" = all, "unassigned", or user id (filter). Assign mode uses user id or "" for unassigned. Multi / pick use csv ids. */
	value: string;
	people: TaskPerson[];
	onChange: (assigneeId: string) => void;
	mode?: "filter" | "assign" | "multi" | "pick" | "single";
	triggerLabel?: string;
	ariaLabel?: string;
	variant?: "filter" | "dock" | "field" | "icon";
	/** Controlled open (e.g. bulk bar — only one menu at a time) */
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	disabled?: boolean;
	id?: string;
}) {
	const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
	const controlled = openProp !== undefined;
	const open = controlled ? openProp : uncontrolledOpen;
	const setOpen = (next: boolean) => {
		if (!controlled) setUncontrolledOpen(next);
		onOpenChange?.(next);
	};
	const [query, setQuery] = useState("");

	const selectedIds = useMemo(
		() => (mode === "multi" || mode === "pick" ? parseCsvIds(value) : []),
		[mode, value],
	);

	const selectedLabel = useMemo(() => {
		if (triggerLabel) return triggerLabel;
		if (mode === "multi" || mode === "pick") {
			if (selectedIds.length === 0) return "Select people";
			if (selectedIds.length === 1) {
				return people.find((p) => p.id === selectedIds[0])?.name || "1 person";
			}
			return `${selectedIds.length} people`;
		}
		if (mode === "assign") {
			if (!value) return "Assign to";
			return people.find((p) => p.id === value)?.name || "Assign to";
		}
		if (mode === "single") {
			if (!value) return "Select a person";
			return people.find((p) => p.id === value)?.name || "Select a person";
		}
		if (!value || value === "all") return "All assignees";
		if (value === "unassigned") return "Unassigned";
		return people.find((p) => p.id === value)?.name || "Assignee";
	}, [value, people, mode, triggerLabel, selectedIds]);

	const tree = useMemo(() => buildDepartmentTree(people), [people]);

	const searchHits = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return null;
		return people.filter(
			(p) =>
				p.name.toLowerCase().includes(q) ||
				(p.email || "").toLowerCase().includes(q) ||
				(p.department || "").toLowerCase().includes(q) ||
				(p.division || "").toLowerCase().includes(q),
		);
	}, [people, query]);

	const isSelected = (personId: string) =>
		mode === "multi" || mode === "pick"
			? selectedIds.includes(personId)
			: value === personId;

	const select = (next: string) => {
		if (mode === "multi") {
			const nextIds = selectedIds.includes(next)
				? selectedIds.filter((id) => id !== next)
				: [...selectedIds, next];
			onChange(nextIds.join(","));
			return;
		}
		if (mode === "pick") {
			// Parent toggles the recipient list; keep menu open for more picks.
			onChange(next);
			return;
		}
		if (mode === "filter") {
			onChange(next === "all" ? "" : next);
		} else {
			onChange(next);
		}
		setOpen(false);
		setQuery("");
	};

	const isAll = mode === "filter" && (!value || value === "all");
	const isDock = variant === "dock";
	const isField = variant === "field";
	const isIcon = variant === "icon";
	const menuWidth = isField
		? "w-[var(--radix-dropdown-menu-trigger-width)] min-w-[16rem]"
		: "w-72";
	const subWidth = isField ? "w-56" : "w-56";

	return (
		<DropdownMenu
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) setQuery("");
			}}
		>
			<DropdownMenuTrigger asChild>
				{isIcon ? (
					<button
						id={id}
						type="button"
						disabled={disabled}
						aria-label={ariaLabel}
						className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<ChevronDown
							className={cn(
								"h-3.5 w-3.5 transition-transform duration-200",
								open && "rotate-180",
							)}
							aria-hidden
						/>
					</button>
				) : (
					<button
						id={id}
						type="button"
						disabled={disabled}
						aria-label={ariaLabel}
						className={
							isField
								? FIELD_TRIGGER
								: isDock
									? TASK_DOCK_TRIGGER
									: TASK_FILTER_PILL_TRIGGER
						}
					>
						<Users className="h-4 w-4 shrink-0 text-slate-600" aria-hidden />
						<span
							className={cn(
								"truncate",
								isField ? "min-w-0 flex-1 text-left" : "max-w-[9rem]",
								isField &&
									(mode === "multi" || mode === "pick"
										? selectedIds.length === 0
										: !value) &&
									"font-normal text-slate-400",
							)}
						>
							{selectedLabel}
						</span>
						<ChevronDown
							className={cn(
								"h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200",
								open && "rotate-180",
							)}
							aria-hidden
						/>
					</button>
				)}
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className={cn("overflow-x-hidden p-0 shadow-none", menuWidth)}
			>
				<div className="border-b border-slate-200/80 p-2">
					<label className="flex h-9 items-center gap-2 rounded-md border-[0.25px] border-slate-300 bg-white px-2.5">
						<Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
						<input
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Search people…"
							className="h-full w-full border-0 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
							aria-label="Search people"
							onKeyDown={(e) => e.stopPropagation()}
						/>
					</label>
				</div>
				<DropdownScrollArea className="px-1 py-1">
					{searchHits ? (
						searchHits.length === 0 ? (
							<p className="px-3 py-4 text-center text-xs text-slate-500">
								No people match that search.
							</p>
						) : (
							searchHits.map((p) => (
								<PersonRow
									key={p.id}
									person={p}
									selected={isSelected(p.id)}
									onSelect={() => select(p.id)}
								/>
							))
						)
					) : (
						<>
							{mode === "filter" ? (
								<>
									<DropdownMenuItem
										className="cursor-pointer gap-2"
										onSelect={(e) => {
											e.preventDefault();
											select("all");
										}}
									>
										<span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-700">
											<Users className="h-3.5 w-3.5" aria-hidden />
										</span>
										<span className={cn("flex-1", DROPDOWN_ITEM_LABEL_CLASS)}>
											All assignees
										</span>
										{isAll ? (
											<Check className="h-4 w-4 text-navy-blue" aria-hidden />
										) : null}
									</DropdownMenuItem>
									<DropdownMenuItem
										className="cursor-pointer gap-2"
										onSelect={(e) => {
											e.preventDefault();
											select("unassigned");
										}}
									>
										<span className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-slate-300" />
										<span className={cn("flex-1", DROPDOWN_ITEM_LABEL_CLASS)}>
											Unassigned
										</span>
										{value === "unassigned" ? (
											<Check className="h-4 w-4 text-navy-blue" aria-hidden />
										) : null}
									</DropdownMenuItem>
									<DropdownMenuSeparator />
								</>
							) : mode === "assign" ? (
								<>
									<DropdownMenuItem
										className="cursor-pointer gap-2"
										onSelect={(e) => {
											e.preventDefault();
											select("");
										}}
									>
										<span className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-slate-300" />
										<span className={cn("flex-1", DROPDOWN_ITEM_LABEL_CLASS)}>
											Unassigned
										</span>
									</DropdownMenuItem>
									<DropdownMenuSeparator />
								</>
							) : null}
							{tree.map((dept) => {
								const hasDivisions = dept.divisions.length > 0;
								const peopleCount =
									dept.direct.length +
									dept.divisions.reduce(
										(total, div) => total + div.people.length,
										0,
									);

								if (!hasDivisions) {
									return (
										<DropdownMenuSub key={dept.name}>
											<DropdownMenuSubTrigger className="cursor-pointer gap-2">
												<DepartmentIcon />
												<span
													className={cn(
														"min-w-0 flex-1 truncate",
														DROPDOWN_ITEM_LABEL_CLASS,
													)}
												>
													{dept.name}
												</span>
												<span className="shrink-0 text-xs tabular-nums text-slate-500">
													{peopleCount}
												</span>
											</DropdownMenuSubTrigger>
											<DropdownMenuSubContent
												className={cn("overflow-hidden p-1 shadow-none", subWidth)}
											>
												<DropdownScrollArea maxHeightClassName="max-h-64">
													{dept.direct.length === 0 ? (
														<p className="px-3 py-2 text-xs text-slate-500">
															No people in this department.
														</p>
													) : (
														dept.direct.map((p) => (
															<PersonRow
																key={p.id}
																person={p}
																selected={isSelected(p.id)}
																onSelect={() => select(p.id)}
															/>
														))
													)}
												</DropdownScrollArea>
											</DropdownMenuSubContent>
										</DropdownMenuSub>
									);
								}

								return (
									<DropdownMenuSub key={dept.name}>
										<DropdownMenuSubTrigger className="cursor-pointer gap-2">
											<DepartmentIcon />
											<span
												className={cn(
													"min-w-0 flex-1 truncate",
													DROPDOWN_ITEM_LABEL_CLASS,
												)}
											>
												{dept.name}
											</span>
											<span className="shrink-0 text-xs tabular-nums text-slate-500">
												{peopleCount}
											</span>
										</DropdownMenuSubTrigger>
										<DropdownMenuSubContent
											className={cn("overflow-hidden p-1 shadow-none", subWidth)}
										>
											<DropdownScrollArea maxHeightClassName="max-h-72">
												{dept.direct.map((p) => (
													<PersonRow
														key={p.id}
														person={p}
														selected={isSelected(p.id)}
														onSelect={() => select(p.id)}
													/>
												))}
												{dept.direct.length > 0 ? (
													<DropdownMenuSeparator />
												) : null}
												{dept.divisions.map((div) => (
													<DropdownMenuSub key={`${dept.name}:${div.name}`}>
														<DropdownMenuSubTrigger className="cursor-pointer gap-2">
															<DepartmentIcon />
															<span
																className={cn(
																	"min-w-0 flex-1 truncate",
																	DROPDOWN_ITEM_LABEL_CLASS,
																)}
															>
																{div.name}
															</span>
															<span className="shrink-0 text-xs tabular-nums text-slate-500">
																{div.people.length}
															</span>
														</DropdownMenuSubTrigger>
														<DropdownMenuSubContent
															className={cn("overflow-hidden p-1 shadow-none", subWidth)}
														>
															<DropdownScrollArea maxHeightClassName="max-h-64">
																{div.people.length === 0 ? (
																	<p className="px-3 py-2 text-xs text-slate-500">
																		No people in this division.
																	</p>
																) : (
																	div.people.map((p) => (
																		<PersonRow
																			key={p.id}
																			person={p}
																			selected={isSelected(p.id)}
																			onSelect={() => select(p.id)}
																		/>
																	))
																)}
															</DropdownScrollArea>
														</DropdownMenuSubContent>
													</DropdownMenuSub>
												))}
											</DropdownScrollArea>
										</DropdownMenuSubContent>
									</DropdownMenuSub>
								);
							})}
						</>
					)}
				</DropdownScrollArea>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
