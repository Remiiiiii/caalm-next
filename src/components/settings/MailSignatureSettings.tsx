"use client";

import { PenLine } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	MailboxSignatureManager,
	type MailboxSignatureManagerHandle,
} from "@/components/mail/MailboxSignatureManager";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/contexts/OrganizationContext";

type MailSignatureSettingsProps = {
	signatureUrl: string;
	mailboxEmail?: string | null;
	/** Shown on the button that opens the signature editor. */
	buttonLabel?: string;
};

/**
 * Settings → Integrations: open the same mailbox signature manager used in the mail sheet.
 */
export default function MailSignatureSettings({
	signatureUrl,
	mailboxEmail,
	buttonLabel = "Manage signatures",
}: MailSignatureSettingsProps) {
	const signatureManagerRef = useRef<MailboxSignatureManagerHandle | null>(
		null,
	);
	const { orgId } = useOrganization();
	const [orgLogoUrl, setOrgLogoUrl] = useState<string | null>(null);
	const [orgLogoAlt, setOrgLogoAlt] = useState("Organization logo");
	const [orgName, setOrgName] = useState<string | null>(null);

	useEffect(() => {
		if (!orgId) {
			setOrgLogoUrl(null);
			setOrgName(null);
			return;
		}
		let cancelled = false;
		void fetch("/api/organization/default")
			.then(async (res) => {
				const data = await res.json().catch(() => ({}));
				if (!res.ok || cancelled) return;
				const url =
					typeof data.logoUrl === "string" && data.logoUrl.trim()
						? data.logoUrl.trim()
						: null;
				setOrgLogoUrl(url);
				const name =
					typeof data.orgName === "string" && data.orgName.trim()
						? data.orgName.trim()
						: null;
				setOrgName(name);
				if (name) setOrgLogoAlt(`${name} logo`);
			})
			.catch(() => {
				if (!cancelled) {
					setOrgLogoUrl(null);
					setOrgName(null);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [orgId]);

	const onActiveSignatureChange = useCallback(() => {
		/* Settings card does not compose mail; manager persists via API. */
	}, []);

	if (!mailboxEmail?.trim()) {
		return null;
	}

	return (
		<>
			<Button
				type="button"
				className="btn-primary w-full cursor-pointer px-3 sm:px-4"
				onClick={() => signatureManagerRef.current?.openManage()}
			>
				<PenLine className="h-4 w-4" aria-hidden />
				{buttonLabel}
			</Button>
			<MailboxSignatureManager
				ref={signatureManagerRef}
				signatureUrl={signatureUrl}
				orgLogoUrl={orgLogoUrl}
				orgLogoAlt={orgLogoAlt}
				orgName={orgName}
				mailboxEmail={mailboxEmail}
				showSetupBanner
				onActiveSignatureChange={onActiveSignatureChange}
			/>
		</>
	);
}
