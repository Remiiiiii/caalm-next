"use client";

import { ChevronDown, User, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { contractApprovalsHref } from "@/lib/dashboard/daily-brief/display";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";

type DirectoryUser = {
	$id: string;
	fullName: string;
	email: string;
};

export function AssignOwnerDropdown({
	contractId,
	onNavigate,
}: {
	contractId: string;
	onNavigate: () => void;
}) {
	const [users, setUsers] = useState<DirectoryUser[]>([]);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void fetch("/api/users/directory")
			.then(async (res) => {
				const data = await res.json();
				if (!res.ok) {
					throw new Error(
						typeof data?.error === "string"
							? data.error
							: "Could not load people.",
					);
				}
				if (!cancelled && Array.isArray(data)) {
					setUsers(
						data.slice(0, 12).map((row: DirectoryUser) => ({
							$id: row.$id,
							fullName: row.fullName,
							email: row.email,
						})),
					);
				}
			})
			.catch((e) => {
				if (!cancelled) {
					setError(
						toUserFacingErrorMessage(
							e,
							"Could not load people for assignment.",
						),
					);
				}
			});
		return () => {
			cancelled = true;
		};
	}, []);

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				type="button"
				className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50"
			>
				<UserPlus className="h-3.5 w-3.5" />
				Assign owner
				<ChevronDown className="h-3 w-3 opacity-60" />
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className="w-56 border border-white/40 bg-white/75 shadow-lg backdrop-blur-md"
			>
				{error ? (
					<p className="px-3 py-2 text-xs text-red">{error}</p>
				) : users.length === 0 ? (
					<p className="px-3 py-2 text-xs text-slate-500">Loading people…</p>
				) : (
					users.map((user) => (
						<DropdownMenuItem key={user.$id} asChild>
							<Link
								href={`${contractApprovalsHref(contractId, "assign")}&assignUserId=${encodeURIComponent(user.$id)}`}
								onClick={onNavigate}
								className="flex items-center gap-2"
							>
								<User className="h-3.5 w-3.5 shrink-0 text-slate-500" />
								<span className="truncate">{user.fullName}</span>
							</Link>
						</DropdownMenuItem>
					))
				)}
				<DropdownMenuSeparator />
				<DropdownMenuItem asChild>
					<Link
						href={contractApprovalsHref(contractId, "assign")}
						onClick={onNavigate}
					>
						Open approvals to assign
					</Link>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
