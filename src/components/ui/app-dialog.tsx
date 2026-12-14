"use client";

import { ChevronLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { DIALOG_BACK_BTN_CLASS } from "@/components/ui/dialog-back";
import { cn } from "@/lib/utils";

export type AppDialogSize = "confirm" | "form";

export function AppDialog({
	open,
	onOpenChange,
	icon,
	title,
	description,
	descriptionId,
	variant = "default",
	size = "confirm",
	pending = false,
	headerBorder = true,
	onBack,
	backLabel = "Back",
	children,
	footer,
	footerClassName,
	className,
	titleClassName,
	descriptionClassName,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	icon: ReactNode;
	title: string;
	description?: ReactNode;
	descriptionId?: string;
	variant?: "default" | "destructive";
	size?: AppDialogSize;
	pending?: boolean;
	/** When false, skips the rule under the header (summary blocks supply their own edge). */
	headerBorder?: boolean;
	/** When set, shows ChevronLeft + Back above the icon/title row (never in the footer). */
	onBack?: () => void;
	backLabel?: string;
	children?: ReactNode;
	footer?: ReactNode;
	footerClassName?: string;
	className?: string;
	/** Replaces the default title classes when a dialog needs its own heading size. */
	titleClassName?: string;
	/** Replaces the default description classes. */
	descriptionClassName?: string;
}) {
	const isDestructive = variant === "destructive";
	const maxWidth = size === "form" ? "max-w-[520px]" : "max-w-[460px]";

	const handleOpenChange = (next: boolean) => {
		if (pending && !next) return;
		onOpenChange(next);
	};

	const resolvedDescriptionClassName =
		descriptionClassName ??
		"mt-1 pl-11 text-[13px] leading-[1.55] text-slate-500";
	const resolvedTitleClassName =
		titleClassName ??
		(isDestructive
			? "text-[15.5px] font-bold leading-tight tracking-tight text-red"
			: "text-[15.5px] font-bold leading-tight tracking-tight text-[#0f5384]");

	const closeButton = (
		<button
			type="button"
			className={cn(
				"flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-500 transition-colors duration-200",
				"hover:bg-black/[.05] hover:text-slate-700",
				"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f5384]/40",
				"disabled:pointer-events-none disabled:opacity-50",
			)}
			aria-label="Close"
			disabled={pending}
			onClick={() => handleOpenChange(false)}
		>
			<X className="h-4 w-4" />
		</button>
	);

	const header = (
		<div
			className={cn(
				"flex shrink-0 flex-col px-6 pb-4",
				onBack ? "pt-1" : "pt-[22px] pr-12",
				headerBorder && "border-b border-slate-200",
			)}
		>
			{onBack ? (
				<div className="mb-2 flex h-8 items-center justify-between gap-3">
					<button
						type="button"
						onClick={onBack}
						disabled={pending}
						className={DIALOG_BACK_BTN_CLASS}
					>
						<ChevronLeft className="h-[15px] w-[15px]" aria-hidden />
						{backLabel}
					</button>
					{closeButton}
				</div>
			) : null}
			<div className="flex items-center gap-2.5">
				<div
					className={cn(
						"flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] border bg-white",
						isDestructive
							? "border-red/20 text-red"
							: "border-[#0f5384]/15 text-[#0f5384]",
					)}
					aria-hidden="true"
				>
					{icon}
				</div>
				{isDestructive ? (
					<AlertDialogTitle className={resolvedTitleClassName}>
						{title}
					</AlertDialogTitle>
				) : (
					<DialogTitle className={resolvedTitleClassName}>{title}</DialogTitle>
				)}
			</div>
			{description ? (
				isDestructive ? (
					<AlertDialogDescription
						id={descriptionId}
						className={resolvedDescriptionClassName}
						asChild={typeof description !== "string"}
					>
						{typeof description === "string" ? (
							description
						) : (
							<div>{description}</div>
						)}
					</AlertDialogDescription>
				) : (
					<DialogDescription
						id={descriptionId}
						className={resolvedDescriptionClassName}
						asChild={typeof description !== "string"}
					>
						{typeof description === "string" ? (
							description
						) : (
							<div>{description}</div>
						)}
					</DialogDescription>
				)
			) : isDestructive ? (
				<AlertDialogDescription className="sr-only">
					{title}
				</AlertDialogDescription>
			) : (
				<DialogDescription className="sr-only">{title}</DialogDescription>
			)}
		</div>
	);

	const panel = (
		<>
			{onBack ? null : (
				<div className="absolute right-4 top-5 z-20">{closeButton}</div>
			)}
			{header}
			{children ? (
				<div
					className={cn(
						"min-h-0 flex-1 overflow-y-auto px-6",
						// Match header `pb-4` so space above/below the divider stays even.
						headerBorder && "pt-4",
					)}
				>
					{children}
				</div>
			) : null}
			{footer ? (
				<div
					className={cn(
						"flex shrink-0 items-center justify-end gap-2.5 p-6",
						footerClassName,
					)}
				>
					{footer}
				</div>
			) : null}
		</>
	);

	const contentClass = cn(
		"fixed left-[50%] top-[50%] z-50 flex max-h-[calc(100dvh-2rem)] w-full translate-x-[-50%] translate-y-[-50%] flex-col gap-0 overflow-hidden p-0",
		maxWidth,
		className,
	);

	if (isDestructive) {
		return (
			<AlertDialog open={open} onOpenChange={handleOpenChange}>
				<AlertDialogContent
					className={contentClass}
					aria-busy={pending || undefined}
					onEscapeKeyDown={(event) => {
						if (pending) event.preventDefault();
					}}
				>
					{panel}
				</AlertDialogContent>
			</AlertDialog>
		);
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				className={contentClass}
				showCloseButton={false}
				dismissOnOverlay={!pending}
				aria-busy={pending || undefined}
				onEscapeKeyDown={(event) => {
					if (pending) event.preventDefault();
				}}
			>
				{panel}
			</DialogContent>
		</Dialog>
	);
}
