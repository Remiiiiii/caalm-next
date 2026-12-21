"use client";

import {
	AlertTriangle,
	ExternalLink,
	Loader2,
	ShieldCheck,
} from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import { fetchStepUpStatus } from "@/lib/auth/step-up-client";
import { orderSummaryRows, type StepUpPrompt } from "@/lib/auth/step-up-prompt";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { SSO_STEP_UP_MESSAGE_TYPE } from "@/lib/sso/step-up";
import { cn } from "@/lib/utils";

const START_FAILED = "We couldn't open your company sign-in. Please try again.";
const POPUP_BLOCKED =
	"Your browser blocked the sign-in window. Allow pop-ups for CAALM, then try again.";
const NOT_CONFIRMED =
	"We couldn't confirm it was you. Sign in with your own company account, then try again.";

interface SsoStepUpDialogProps {
	open: boolean;
	prompt?: StepUpPrompt;
	icon?: ReactNode;
	onVerified: () => void;
	onCancel: () => void;
}

/**
 * Step-up for SSO accounts: confirm a sensitive action through the company
 * sign-in in a popup. No CAALM code is sent.
 */
export function SsoStepUpDialog({
	open,
	prompt,
	icon,
	onVerified,
	onCancel,
}: SsoStepUpDialogProps) {
	const [waiting, setWaiting] = useState(false);
	const [error, setError] = useState("");
	const popupRef = useRef<Window | null>(null);
	const pollRef = useRef<number | null>(null);
	const settledRef = useRef(false);
	const isDanger = prompt?.tone === "danger";
	const summaryRows = orderSummaryRows(prompt?.summaryRows ?? []);

	const stopWatching = useCallback(() => {
		if (pollRef.current !== null) window.clearInterval(pollRef.current);
		pollRef.current = null;
	}, []);

	const finish = useCallback(async () => {
		if (settledRef.current) return;
		settledRef.current = true;
		stopWatching();
		const status = await fetchStepUpStatus();
		setWaiting(false);
		if (status.verified) {
			onVerified();
			return;
		}
		settledRef.current = false;
		setError(NOT_CONFIRMED);
	}, [onVerified, stopWatching]);

	useEffect(() => {
		if (!open) {
			stopWatching();
			popupRef.current = null;
			settledRef.current = false;
			setWaiting(false);
			setError("");
			return;
		}
		const onMessage = (event: MessageEvent) => {
			if (event.origin !== window.location.origin) return;
			if (event.data?.type !== SSO_STEP_UP_MESSAGE_TYPE) return;
			void finish();
		};
		window.addEventListener("message", onMessage);
		return () => {
			window.removeEventListener("message", onMessage);
			stopWatching();
		};
	}, [open, finish, stopWatching]);

	const start = async () => {
		setError("");
		// Open the window inside the click so pop-up blockers allow it
		const popup = window.open(
			"",
			"caalm-sso-step-up",
			"popup,width=520,height=680",
		);
		if (!popup) {
			setError(POPUP_BLOCKED);
			return;
		}
		popupRef.current = popup;
		setWaiting(true);
		try {
			const res = await fetch("/api/auth/step-up/sso", { method: "POST" });
			const data = (await res.json().catch(() => ({}))) as {
				redirectUrl?: unknown;
				error?: unknown;
			};
			if (!res.ok || typeof data.redirectUrl !== "string") {
				popup.close();
				setWaiting(false);
				setError(
					toUserFacingErrorMessage(
						typeof data.error === "string" ? data.error : START_FAILED,
						START_FAILED,
					),
				);
				return;
			}
			popup.location.href = data.redirectUrl;
			// If the window is closed without the confirmation message, check once
			pollRef.current = window.setInterval(() => {
				if (popupRef.current?.closed) void finish();
			}, 800);
		} catch {
			popup.close();
			setWaiting(false);
			setError(START_FAILED);
		}
	};

	const cancel = () => {
		popupRef.current?.close();
		onCancel();
	};

	return (
		<AppDialog
			open={open}
			onOpenChange={(next) => {
				if (!next) cancel();
			}}
			size="form"
			variant={isDanger ? "destructive" : "default"}
			icon={icon ?? <ShieldCheck className="h-5 w-5" aria-hidden />}
			title="Confirm with your company sign-in"
			description="Your company uses single sign-on, so CAALM checks it's you through your company's sign-in page. It opens in a new window."
			footerClassName="justify-end gap-3 border-t border-slate-200 bg-slate-50"
			footer={
				<div className="flex shrink-0 items-center gap-2.5">
					<Button
						type="button"
						variant="ghost"
						className="rounded-full px-3 py-1.5 h-[1.65rem] justify-center text-slate-400 hover:text-slate-600 hover:bg-black/[.04]"
						onClick={cancel}
					>
						Cancel
					</Button>
					<Button
						type="button"
						className={isDanger ? "delete-btn" : "btn-primary"}
						disabled={waiting}
						aria-busy={waiting}
						onClick={() => void start()}
					>
						{waiting ? (
							<Loader2 className="h-4 w-4 animate-spin" aria-hidden />
						) : (
							<ExternalLink className="h-4 w-4" aria-hidden />
						)}
						{waiting ? "Waiting for sign-in" : "Continue to company sign-in"}
					</Button>
				</div>
			}
		>
			<div className="flex flex-col gap-4 py-4">
				{summaryRows.length > 0 ? (
					<dl className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
						{summaryRows.map((row) => (
							<div
								key={`${row.label}-${row.value}`}
								className={cn(
									"grid grid-cols-[5.5rem_1fr] items-center gap-3 px-4 py-2.5 text-xs",
									row.lead && "bg-slate-100",
								)}
							>
								<dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
									{row.label}
								</dt>
								<dd
									className={cn(
										"truncate text-right",
										row.lead
											? "font-semibold text-slate-700"
											: "text-slate-600",
									)}
								>
									{row.value}
								</dd>
							</div>
						))}
					</dl>
				) : null}
				{error ? (
					<p role="alert" className="flex items-start gap-1.5 text-xs text-red">
						<AlertTriangle
							className="mt-0.5 h-3.5 w-3.5 shrink-0"
							aria-hidden
						/>
						{error}
					</p>
				) : null}
			</div>
		</AppDialog>
	);
}
