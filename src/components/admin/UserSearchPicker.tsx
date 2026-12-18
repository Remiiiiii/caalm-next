"use client";

import { Check, Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import Avatar from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface PickableUser {
	$id: string;
	fullName: string;
	email: string;
}

/**
 * Debounced org-member search + pick list, matching the inline search pattern
 * used across calendar sharing dialogs (GET /api/users/search).
 */
export function UserSearchPicker({
	selected,
	onSelect,
	excludeUserIds = [],
	placeholder = "Search by name or email…",
}: {
	selected: PickableUser | null;
	onSelect: (user: PickableUser | null) => void;
	excludeUserIds?: string[];
	placeholder?: string;
}) {
	const [query, setQuery] = useState("");
	const [results, setResults] = useState<PickableUser[]>([]);
	const [searching, setSearching] = useState(false);

	useEffect(() => {
		if (!query.trim() || query.trim().length < 2) {
			setResults([]);
			return;
		}
		let cancelled = false;
		setSearching(true);
		const timer = setTimeout(async () => {
			try {
				const res = await fetch(
					`/api/users/search?q=${encodeURIComponent(query.trim())}`,
				);
				const users = res.ok ? await res.json() : [];
				if (!cancelled) {
					setResults(
						(Array.isArray(users) ? users : []).filter(
							(u: PickableUser) => !excludeUserIds.includes(u.$id),
						),
					);
				}
			} catch {
				if (!cancelled) setResults([]);
			} finally {
				if (!cancelled) setSearching(false);
			}
		}, 300);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [query, excludeUserIds]);

	if (selected) {
		return (
			<div className="flex items-center justify-between rounded-lg border border-white/40 bg-white/40 px-3 py-2">
				<div className="flex items-center gap-2">
					<Avatar name={selected.fullName} userId={selected.$id} size="sm" />
					<div>
						<p className="text-sm font-medium text-slate-700">
							{selected.fullName}
						</p>
						<p className="text-xs text-slate-500">{selected.email}</p>
					</div>
				</div>
				<button
					type="button"
					onClick={() => onSelect(null)}
					className="text-xs font-medium text-slate-500 hover:text-slate-700"
				>
					Change
				</button>
			</div>
		);
	}

	return (
		<div className="relative">
			<div className="relative">
				<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
				<Input
					value={query}
					onChange={(e) => setQuery(e.target.value)}
					placeholder={placeholder}
					className="border-white/40 bg-white/40 pl-9"
				/>
				{searching ? (
					<Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />
				) : null}
			</div>
			{results.length > 0 ? (
				<div className="absolute z-10 mt-1 w-full rounded-lg border border-white/40 bg-white shadow-lg">
					{results.map((user) => (
						<button
							type="button"
							key={user.$id}
							onClick={() => {
								onSelect(user);
								setQuery("");
								setResults([]);
							}}
							className={cn(
								"flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50",
							)}
						>
							<Avatar name={user.fullName} userId={user.$id} size="sm" />
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-medium text-slate-700">
									{user.fullName}
								</p>
								<p className="truncate text-xs text-slate-500">{user.email}</p>
							</div>
							<Check className="h-4 w-4 shrink-0 text-transparent" />
						</button>
					))}
				</div>
			) : null}
		</div>
	);
}

export default UserSearchPicker;
