"use client";

import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

const COLLAPSED_BG = "#0F5384";

type MailSheetSideDrawerProps = {
	expanded: boolean;
	onExpandedChange: (expanded: boolean) => void;
	onOpenSettings: () => void;
};

/**
 * Left rail on the mail sheet: collapsed navy strip, expanded settings panel.
 */
export function MailSheetSideDrawer({
	expanded,
	onExpandedChange,
	onOpenSettings,
}: MailSheetSideDrawerProps) {
	return (
		<div
			className={cn(
				"relative z-20 flex h-full shrink-0 flex-col transition-[width] duration-200 ease-out",
				expanded ? "w-[8.625rem]" : "w-8",
			)}
		>
			{expanded ? (
				<div className="flex h-full w-full flex-col rounded-l-2xl border-r border-slate-200/80 bg-white/95 shadow-sm backdrop-blur-sm">
					<div className="flex items-center justify-between gap-1 border-b border-slate-200/80 px-2 py-2">
						<span className="truncate px-1 text-xs font-semibold text-slate-700">
							Menu
						</span>
						<button
							type="button"
							className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
							aria-label="Hide mail menu"
							onClick={() => onExpandedChange(false)}
						>
							<ChevronLeft className="h-4 w-4" />
						</button>
					</div>
					<nav className="flex flex-1 flex-col gap-0.5 p-2">
						<button
							type="button"
							className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100"
							onClick={() => {
								onOpenSettings();
							}}
						>
							<Settings className="h-4 w-4 shrink-0 text-[#0F5384]" />
							<span>Settings</span>
						</button>
					</nav>
				</div>
			) : (
				<div
					className="flex h-full w-full flex-col items-center gap-2 rounded-l-2xl py-2"
					style={{ backgroundColor: COLLAPSED_BG }}
				>
					<button
						type="button"
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-white hover:bg-white/15"
						aria-label="Open mail menu"
						onClick={() => onExpandedChange(true)}
					>
						<ChevronRight className="h-4 w-4" />
					</button>
					<button
						type="button"
						className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-white hover:bg-white/15"
						aria-label="Mail settings"
						title="Settings"
						onClick={() => {
							onExpandedChange(true);
							onOpenSettings();
						}}
					>
						<Settings className="h-4 w-4" />
					</button>
				</div>
			)}
		</div>
	);
}
