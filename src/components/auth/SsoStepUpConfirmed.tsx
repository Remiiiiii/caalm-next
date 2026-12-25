"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { SSO_STEP_UP_MESSAGE_TYPE } from "@/lib/sso/step-up";

/** Tells the CAALM tab that opened this popup how the confirmation went, then closes. */
export default function SsoStepUpConfirmed() {
	const searchParams = useSearchParams();
	const ok = searchParams?.get("status") === "ok";

	useEffect(() => {
		if (window.opener && window.opener !== window) {
			window.opener.postMessage(
				{ type: SSO_STEP_UP_MESSAGE_TYPE, ok },
				window.location.origin,
			);
			window.close();
		}
	}, [ok]);

	return (
		<div className="auth-form">
			<h1 className="form-title sidebar-gradient-text">
				{ok ? "Confirmed" : "Couldn't confirm"}
			</h1>
			<p className="text-sm text-slate-600">
				{ok
					? "You can close this window and go back to CAALM."
					: "You signed in as a different person than the one using CAALM. Close this window and try again with your own account."}
			</p>
		</div>
	);
}
