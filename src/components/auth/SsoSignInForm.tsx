"use client";

import { AlertTriangle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { ssoSignInErrorMessage } from "@/lib/sso/sign-in-errors";

const START_FAILED = "We couldn't start single sign-on. Please try again.";

/** Work-email step for single sign-on; also shows why a previous SSO attempt failed. */
export default function SsoSignInForm() {
	const searchParams = useSearchParams();
	const [email, setEmail] = useState("");
	const [isLoading, setIsLoading] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(() =>
		ssoSignInErrorMessage(searchParams?.get("error")),
	);

	const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const trimmed = email.trim();
		if (!trimmed) {
			setErrorMessage("Enter your work email address.");
			return;
		}
		setIsLoading(true);
		setErrorMessage(null);
		try {
			const res = await fetch("/api/auth/sso/start", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					email: trimmed,
					returnTo: searchParams?.get("returnTo") ?? undefined,
				}),
			});
			const data = (await res.json().catch(() => ({}))) as {
				redirectUrl?: unknown;
				error?: unknown;
			};
			if (res.ok && typeof data.redirectUrl === "string") {
				window.location.assign(data.redirectUrl);
				return;
			}
			setErrorMessage(
				toUserFacingErrorMessage(
					typeof data.error === "string" ? data.error : START_FAILED,
					START_FAILED,
				),
			);
		} catch {
			setErrorMessage(START_FAILED);
		}
		setIsLoading(false);
	};

	return (
		<form onSubmit={onSubmit} className="auth-form" noValidate>
			<h1 className="form-title sidebar-gradient-text">Sign in with SSO</h1>
			<p className="text-sm text-slate-600 mb-4 -mt-2">
				Enter your work email and we&apos;ll send you to your company&apos;s
				sign-in page.
			</p>
			<div className="shad-form-item">
				<label htmlFor="sso-email" className="shad-form-label">
					Work email
				</label>
				<Input
					id="sso-email"
					type="email"
					autoComplete="email"
					placeholder="you@company.com"
					value={email}
					onChange={(e) => setEmail(e.target.value)}
					className="shad-input"
				/>
			</div>
			<Button
				type="submit"
				className="form-submit-button relative overflow-hidden group primary-btn py-5! px-3 sm:px-4"
				disabled={isLoading}
			>
				<div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 bg-linear-to-r from-transparent via-white/20 to-transparent" />
				<span className="relative z-10 flex items-center justify-center">
					Continue with SSO
					{isLoading && (
						<Image
							src="/assets/icons/loader.svg"
							alt="loader"
							width={20}
							height={20}
							className="ml-2 animate-spin"
						/>
					)}
				</span>
			</Button>
			{errorMessage && (
				<div
					role="alert"
					className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg mb-4"
				>
					<AlertTriangle className="h-6 w-6 text-yellow-500 fill-yellow-500 stroke-black stroke-1 mt-0.5 shrink-0" />
					<p className="text-sm text-red-700">{errorMessage}</p>
				</div>
			)}
			<div className="body-2 flex justify-center">
				<p className="text-light-100">Don&apos;t use SSO?</p>
				<Link
					href="/sign-in"
					className="ml-1 font-medium sidebar-gradient-text"
				>
					Sign in with email
				</Link>
			</div>
		</form>
	);
}
