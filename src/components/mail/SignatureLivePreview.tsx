"use client";

import { Globe, Mail, MapPin, Phone } from "lucide-react";
import type { MailboxSignatureFields } from "@/lib/email/mailbox-signature-builder";

function SignaturePersonBlock({
	fields,
	lines,
}: {
	fields: MailboxSignatureFields;
	lines: Array<{ key: string; icon: typeof Phone; text: string }>;
}) {
	return (
		<div className="min-w-0">
			{fields.name.trim() ? (
				<p className="mb-0.5 text-[14px] font-semibold leading-snug text-slate-800">
					{fields.name}
				</p>
			) : (
				<p className="mb-0.5 text-[12px] text-slate-400">Enter a name…</p>
			)}
			{fields.position.trim() ? (
				<p className="mb-2.5 text-[11.5px] text-slate-600">{fields.position}</p>
			) : (
				<div className="mb-2.5 h-2" />
			)}
			{lines.length > 0 ? (
				<ul className="space-y-[3px]">
					{lines.map((line) => (
						<li
							key={line.key}
							className="flex items-center gap-1.5 text-[11px] text-slate-600"
						>
							<line.icon
								className="h-[11px] w-[11px] shrink-0 text-slate-400"
								aria-hidden
							/>
							<span className="min-w-0 break-words">{line.text}</span>
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}

export function SignatureLivePreview({
	fields,
	orgLogoUrl,
	orgName,
}: {
	fields: MailboxSignatureFields;
	orgLogoUrl: string | null;
	orgName: string;
}) {
	const showBrand = Boolean(fields.includeOrgLogo && orgLogoUrl);
	const horizontal = showBrand && fields.logoLayout === "horizontal";
	const lines = [
		fields.phone ? { key: "phone", icon: Phone, text: fields.phone } : null,
		fields.email ? { key: "email", icon: Mail, text: fields.email } : null,
		fields.website
			? { key: "website", icon: Globe, text: fields.website }
			: null,
		fields.address
			? { key: "address", icon: MapPin, text: fields.address }
			: null,
	].filter(Boolean) as Array<{
		key: string;
		icon: typeof Phone;
		text: string;
	}>;

	const quote = fields.quote.trim() ? (
		<p className="mt-2.5 text-start text-[10.5px] italic text-slate-400">
			“{fields.quote.trim()}”
		</p>
	) : null;

	return (
		<div>
			{horizontal ? (
				<>
					<div className="flex items-stretch gap-3.5">
						<div className="flex shrink-0 flex-col items-center text-center">
							{/* eslint-disable-next-line @next/next/no-img-element -- remote org logo URL */}
							<img
								src={orgLogoUrl!}
								alt={orgName || "Organization logo"}
								className="h-8 max-w-[120px] shrink-0 object-contain"
							/>
							{orgName ? (
								<p className="mt-1.5 max-w-[120px] text-[11.5px] font-bold leading-snug text-[#0f5384]">
									{orgName}
								</p>
							) : null}
						</div>
						<div className="w-0.5 shrink-0 self-stretch bg-[#0f5384]" />
						<SignaturePersonBlock fields={fields} lines={lines} />
					</div>
					{quote}
				</>
			) : (
				<>
					{showBrand ? (
						<div className="mb-3 flex flex-col items-start gap-1.5 border-b border-slate-200 pb-3">
							{/* eslint-disable-next-line @next/next/no-img-element -- remote org logo URL */}
							<img
								src={orgLogoUrl!}
								alt={orgName || "Organization logo"}
								className="h-8 max-w-[120px] shrink-0 object-contain object-left"
							/>
							{orgName ? (
								<p className="text-[11.5px] font-bold leading-snug text-[#0f5384]">
									{orgName}
								</p>
							) : null}
						</div>
					) : null}
					<SignaturePersonBlock fields={fields} lines={lines} />
					{quote}
				</>
			)}
		</div>
	);
}
