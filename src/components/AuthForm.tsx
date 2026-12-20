"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type MouseEvent, memo, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import RequestAccessDialog from "@/components/auth/RequestAccessDialog";
import CountUp from "@/components/CountUp";
import { TRUSTED_BRAND_LOGOS } from "@/components/landing/landingContent";
import OTPModal from "@/components/OTPModal";
import TwoFactorModal from "@/components/TwoFactorModal";
import TwoFactorVerificationModal from "@/components/TwoFactorVerificationModal";
import { Button } from "@/components/ui/button";
import {
	Form,
	FormControl,
	FormField,
	FormItem,
	FormLabel,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
	createAccount,
	finalizeAccountAfterEmailVerification,
	getUserByEmail,
	signInUser,
} from "@/lib/actions/user.actions";
import { getLogoutMessage } from "@/lib/auth-utils";
import {
	createUniqueDemoEmail,
	getStoredDemoSandboxEmail,
	getStoredDemoSandboxFullName,
	saveDemoSandboxEmail,
	saveDemoSandboxFullName,
} from "@/lib/demo/sandbox-email";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	requestSsoRedirect,
	SSO_START_FAILED,
} from "@/lib/sso/start-sso-client";
import { getDashboardUrlForUser } from "@/lib/utils/dashboard-redirect";

type FormType = "sign-in" | "sign-up";

const isClientDemoMode = () => process.env.NEXT_PUBLIC_APP_MODE === "demo";

const DEMO_OTP_HINT = process.env.NEXT_PUBLIC_DEMO_OTP_HINT || "123456";

async function completeDemoSession(email: string): Promise<void> {
	const res = await fetch("/api/demo/session", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email }),
	});
	if (!res.ok) {
		throw new Error("Failed to create demo session");
	}
}

const authFormSchema = (formType: FormType) => {
	return z.object({
		email: z.string().email(),
		fullName:
			formType === "sign-up"
				? z.string().min(2).max(50)
				: z.string().optional(),
		password: z.string().optional(),
	});
};

// Memoized TwoFactorModal component to prevent excessive re-renders
const MemoizedTwoFactorModal = memo(
	({
		email,
		userId,
		show2FASetup,
		onClose,
		onSuccess,
	}: {
		email: string;
		userId: string | null;
		show2FASetup: boolean;
		onClose: () => void;
		onSuccess: () => void;
	}) => {
		const shouldShowModal = show2FASetup && !!userId;

		return (
			<TwoFactorModal
				email={email}
				userId={userId || ""}
				isOpen={shouldShowModal}
				onClose={onClose}
				onSuccess={onSuccess}
			/>
		);
	},
);

// Memoized TwoFactorVerificationModal component to prevent excessive re-renders
const MemoizedTwoFactorVerificationModal = memo(
	({
		email,
		userId,
		show2FAVerification,
		onClose,
		onSuccess,
	}: {
		email: string;
		userId: string | null;
		show2FAVerification: boolean;
		onClose: () => void;
		onSuccess: () => void;
	}) => {
		const shouldShowModal = show2FAVerification && !!userId;

		return (
			<TwoFactorVerificationModal
				userId={userId || ""}
				email={email}
				onSuccess={onSuccess}
				onClose={onClose}
			/>
		);
	},
);

const AuthForm = ({ type }: { type: FormType }) => {
	const [isLoading, setIsLoading] = useState(false);
	const [errorMessage, setErrorMessage] = useState("");
	const [logoutMessage, setLogoutMessage] = useState("");
	const [accountId, setAccountId] = useState<string | null>(null); // Only used for sign-in OTP
	const [showOTPModal, setShowOTPModal] = useState(false); // Control OTP modal visibility
	// Bumped every time a fresh OTP is actually dispatched, so OTPModal can
	// tell "new code just sent" apart from "same modal still open" and reset
	// its expired-code banner/timer even when the user retriggers sign-in
	// without the page ever reloading.
	const [otpRequestToken, setOtpRequestToken] = useState(0);
	const [userId, setUserId] = useState<string | null>(null); // For 2FA verification
	const [success, setSuccess] = useState(false);
	const [ssoRedirecting, setSsoRedirecting] = useState(false);
	const [pendingSignup, setPendingSignup] = useState<{
		email: string;
		fullName: string;
	} | null>(null);
	const [show2FASetup, setShow2FASetup] = useState(false);
	const [show2FAVerification, setShow2FAVerification] = useState(false);
	const [invitationMessage, setInvitationMessage] = useState("");
	const [returningSandboxName, setReturningSandboxName] = useState<
		string | null
	>(null);
	const [showAccessDialog, setShowAccessDialog] = useState(false);

	const formSchema = authFormSchema(type);
	const searchParams = useSearchParams();
	const router = useRouter();

	// Check for logout reason in URL params
	useEffect(() => {
		const reason = searchParams?.get("reason");
		if (reason) {
			setLogoutMessage(getLogoutMessage(reason));
		}
	}, [searchParams]);

	// Clear 2FA cookies when on sign-in page to prevent interference
	useEffect(() => {
		if (type === "sign-in") {
			// Clear 2FA cookies to prevent them from interfering with sign-in flow
			document.cookie =
				"2fa_completed=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
			document.cookie =
				"2fa_user_id=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
		}
	}, [type]);

	// 1. Define your form.
	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		defaultValues: {
			fullName: "",
			email: "",
			password: "",
		},
	});

	// Demo: unique sandbox email per visitor; sign-in reuses localStorage
	useEffect(() => {
		if (!isClientDemoMode()) return;
		if (searchParams?.get("invitation") === "accepted") return;

		if (type === "sign-up") {
			const email = createUniqueDemoEmail();
			form.setValue("email", email);
			return;
		}

		const stored = getStoredDemoSandboxEmail();
		if (!stored) return;

		form.setValue("email", stored);

		const storedName = getStoredDemoSandboxFullName();
		if (storedName) {
			setReturningSandboxName(storedName);
			return;
		}

		let cancelled = false;
		getUserByEmail(stored)
			.then((user) => {
				if (cancelled || !user?.fullName) return;
				saveDemoSandboxFullName(user.fullName);
				setReturningSandboxName(user.fullName);
			})
			.catch(() => {
				// Returning name is optional UI context
			});

		return () => {
			cancelled = true;
		};
	}, [type, searchParams, form]);

	// Check for logout reason and invitation acceptance in URL params
	useEffect(() => {
		const reason = searchParams?.get("reason");
		const invitation = searchParams?.get("invitation");

		if (reason) {
			setLogoutMessage(getLogoutMessage(reason));
		}

		if (invitation === "accepted") {
			// Check if we have invitation data in sessionStorage
			const invitationData = sessionStorage.getItem("invitationAccepted");
			if (invitationData) {
				try {
					const data = JSON.parse(invitationData);
					setInvitationMessage(
						`Welcome! Your invitation has been accepted. Please sign in with ${data.email} to complete your account setup.`,
					);

					// Pre-fill the email field
					form.setValue("email", data.email);

					// Clear the sessionStorage data
					sessionStorage.removeItem("invitationAccepted");
				} catch (error) {
					console.error("Error parsing invitation data:", error);
				}
			}
		}
	}, [searchParams, form]);

	// 2. Define a submit handler.
	const onSubmit = async (values: z.infer<typeof formSchema>) => {
		setIsLoading(true);
		setErrorMessage("");
		setLogoutMessage(""); // Clear logout message on new submission
		setSuccess(false);

		if (type === "sign-in") {
			try {
				const res = await signInUser({ email: values.email });
				if (res && "ssoRequired" in res && res.ssoRequired) {
					// This email's org requires SSO: skip the email code entirely
					setSsoRedirecting(true);
					const sso = await requestSsoRedirect(
						values.email,
						searchParams?.get("returnTo"),
					);
					if ("redirectUrl" in sso) {
						window.location.assign(sso.redirectUrl);
						return;
					}
					setSsoRedirecting(false);
					setErrorMessage(
						toUserFacingErrorMessage(sso.error, SSO_START_FAILED),
					);
				} else if (res?.accountId) {
					setSuccess(true);
					setAccountId(res.accountId);
					if (isClientDemoMode()) {
						saveDemoSandboxEmail(values.email);
						getUserByEmail(values.email)
							.then((user) => {
								if (user?.fullName) {
									saveDemoSandboxFullName(user.fullName);
									setReturningSandboxName(user.fullName);
								}
							})
							.catch(() => {});
					}

					// Always require OTP so an Appwrite session can be established
					// (including invitees who just accepted an invitation).
					setShowOTPModal(true);
					setOtpRequestToken((token) => token + 1);
				} else {
					setErrorMessage(res?.error || "Failed to sign in. Please try again.");
				}
			} catch (error) {
				console.error("Sign-in catch block error:", error);
				setErrorMessage("Failed to sign in. Please try again.");
			} finally {
				setIsLoading(false);
			}
		} else {
			try {
				await createAccount({ email: values.email });
				if (isClientDemoMode()) {
					saveDemoSandboxEmail(values.email);
					if (values.fullName) {
						saveDemoSandboxFullName(values.fullName);
					}
				}
				setPendingSignup({
					email: values.email,
					fullName: values.fullName || "",
				});
				setOtpRequestToken((token) => token + 1);
			} catch {
				setErrorMessage("Failed to create an account. Please try again.");
			} finally {
				setIsLoading(false);
			}
		}
	};

	// Invite links point at /invite/accept?token=..., which consumes the
	// token and redirects here with ?invitation=accepted. A raw token on
	// this page (a link pointed here directly) is forwarded to that same
	// accept route; an already-accepted invite needs no further navigation.
	const handleRequestAccess = (event: MouseEvent) => {
		const token = searchParams?.get("token");
		const alreadyAccepted = searchParams?.get("invitation") === "accepted";

		if (token || alreadyAccepted) {
			if (token) {
				router.push(`/invite/accept?token=${token}`);
			}
			return;
		}

		event.preventDefault();
		setShowAccessDialog(true);
	};

	const checkTwoFactorStatus = async (userId: string) => {
		try {
			// Use cached API endpoint for faster response
			const response = await fetch("/api/2fa/status", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ userId }),
				cache: "force-cache", // Use browser cache when available
			});

			const data = await response.json();

			// #region agent log
			fetch(
				"http://127.0.0.1:7246/ingest/851d37c7-2223-45c1-89c0-a79ca1139a1d",
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"X-Debug-Session-Id": "da7416",
					},
					body: JSON.stringify({
						sessionId: "da7416",
						runId: "post-fix",
						hypothesisId: "H3",
						location: "AuthForm.tsx:checkTwoFactorStatus",
						message: "2FA status after OTP",
						data: {
							status: response.status,
							success: Boolean(data?.success),
							has2FA: Boolean(data?.has2FA),
							error:
								typeof data?.error === "string"
									? data.error.slice(0, 80)
									: null,
							willOpenSetup: !data?.success || !data?.has2FA,
						},
						timestamp: Date.now(),
					}),
				},
			).catch(() => {});
			// #endregion

			if (data.success) {
				if (data.has2FA) {
					// User has 2FA enabled - show TOTP verification only
					setShow2FAVerification(true);
				} else {
					// User doesn't have 2FA - show setup
					setShow2FASetup(true);
				}
			} else {
				// If check fails, assume no 2FA and show setup
				setShow2FASetup(true);
			}
		} catch (error) {
			if (process.env.NODE_ENV === "development") {
				console.error("Error checking 2FA status:", error);
			}
			// If check fails, assume no 2FA and show setup
			setShow2FASetup(true);
		}
	};

	return (
		<Form {...form}>
			<form onSubmit={form.handleSubmit(onSubmit)} className="auth-form">
				<h1 className="form-title sidebar-gradient-text">
					{type === "sign-in"
						? "Welcome back"
						: isClientDemoMode()
							? "Start free sandbox"
							: "Sign Up"}
				</h1>
				{type === "sign-in" && (
					<p className="text-sm text-slate-600 mb-4 -mt-2">
						Sign in to your workspace.
					</p>
				)}
				{isClientDemoMode() && (
					<p className="text-sm text-slate-600 mb-4 -mt-2">
						Demo OTP:{" "}
						<span className="font-semibold text-[#0f5384]">
							{DEMO_OTP_HINT}
						</span>{" "}
						(no email is sent).
						{type === "sign-in" && returningSandboxName ? (
							<>
								{" "}
								Returning as{" "}
								<span className="font-semibold text-[#0f5384]">
									{returningSandboxName}
								</span>
								.
							</>
						) : (
							<> A unique sandbox address is assigned automatically.</>
						)}
					</p>
				)}
				{type === "sign-up" && (
					<FormField
						control={form.control}
						name="fullName"
						render={({ field }) => (
							<FormItem>
								<div className="shad-form-item">
									<FormLabel className="shad-form-label">Full Name</FormLabel>
									<FormControl>
										<Input
											placeholder={
												isClientDemoMode()
													? "Demo User"
													: "Enter your full name"
											}
											{...field}
											value={
												field.value ? ` ${field.value.replace(/^ /, "")}` : ""
											}
											onChange={(e) => {
												const value = e.target.value.replace(/^ /, "");
												field.onChange(value);
											}}
											className="shad-input"
										/>
									</FormControl>
								</div>
								<FormMessage className="shad-form-message" />
							</FormItem>
						)}
					/>
				)}
				<FormField
					control={form.control}
					name="email"
					render={({ field }) =>
						isClientDemoMode() ? (
							<FormItem>
								<div className="shad-form-item min-h-[88px] h-auto! min-w-0 py-3">
									<p className="flex w-full min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1 text-left text-[14px] leading-5">
										<span className="shrink-0 font-medium text-slate-700">
											Sandbox ID:
										</span>
										<span className="min-w-0 break-all text-slate-700 sm:break-words">
											{field.value?.trim() || "Assigning…"}
										</span>
									</p>
								</div>
								<input type="hidden" {...field} value={field.value || ""} />
								<FormMessage className="shad-form-message" />
							</FormItem>
						) : (
							<FormItem>
								<div className="shad-form-item">
									<FormLabel className="shad-form-label">
										{type === "sign-in" ? "Work email" : "Email"}
									</FormLabel>
									<FormControl>
										<Input
											placeholder={
												type === "sign-in"
													? " you@company.com"
													: " Enter your email"
											}
											{...field}
											value={
												field.value ? ` ${field.value.replace(/^ /, "")}` : ""
											}
											onChange={(e) => {
												const value = e.target.value.replace(/^ /, "");
												field.onChange(value);
											}}
											className="shad-input"
										/>
									</FormControl>
								</div>
								<FormMessage className="shad-form-message" />
							</FormItem>
						)
					}
				/>
				<Button
					type="submit"
					className="form-submit-button relative overflow-hidden group primary-btn py-5! px-3 sm:px-4"
					disabled={isLoading || ssoRedirecting}
				>
					{/* Shimmer Effect */}
					<div className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 bg-linear-to-r from-transparent via-white/20 to-transparent"></div>

					{/* Button Content */}
					<span className="relative z-10 flex items-center justify-center">
						{type === "sign-in" ? "Continue with email" : "Sign Up"}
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

				{invitationMessage && (
					<div className="flex items-start gap-2 p-3 bg-green-50 border border-green-200 rounded-lg mb-4">
						<div className="h-6 w-6 text-green mt-0.5 shrink-0">
							<svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
								<path
									fillRule="evenodd"
									d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
									clipRule="evenodd"
								/>
							</svg>
						</div>
						<div>
							<p className="text-sm font-medium text-slate-700">
								Invitation Accepted
							</p>
							<p className="text-sm text-slate-700">{invitationMessage}</p>
						</div>
					</div>
				)}

				{logoutMessage && (
					<div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg mb-4">
						<AlertTriangle className="h-6 w-6 text-yellow-500 fill-yellow-500 stroke-black stroke-1 mt-0.5 shrink-0" />
						<div>
							<p className="text-sm font-medium text-red-800">
								Session Expired
							</p>
							<p className="text-sm text-red-700">{logoutMessage}</p>
						</div>
					</div>
				)}
				{errorMessage && (
					<div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg mb-4">
						<AlertTriangle className="h-6 w-6 text-yellow-500 fill-yellow-500 stroke-black stroke-1 mt-0.5 shrink-0" />
						<div>
							<p className="text-sm sidebar-gradient-text">{errorMessage}</p>
						</div>
					</div>
				)}
				{ssoRedirecting && (
					<p className="text-navy text-center" role="status">
						Your company uses single sign-on. Taking you to its sign-in page.
					</p>
				)}
				{success && (
					<p className="text-navy text-center">
						{isClientDemoMode()
							? `Enter the demo OTP (${DEMO_OTP_HINT}). No email is sent.`
							: "Check your email for a login link or OTP."}
					</p>
				)}

				{type === "sign-in" ? (
					<>
						<div
							className="my-6 flex items-center gap-3 text-xs text-slate-500"
							aria-hidden={false}
						>
							<div className="h-px flex-1 bg-slate-200" />
							<span className="whitespace-nowrap">
								We&apos;ll send you a sign-in link
							</span>
							<div className="h-px flex-1 bg-slate-200" />
						</div>
						<div className="body-2 mb-2 flex justify-center">
							<p className="text-light-100">Company uses single sign-on?</p>
							<Link
								href="/sign-in/sso"
								className="ml-1 font-medium sidebar-gradient-text"
							>
								Sign in with SSO
							</Link>
						</div>
						<div className="body-2 flex justify-center">
							<p className="text-light-100">New to CAALM?</p>
							<button
								type="button"
								onClick={handleRequestAccess}
								className="ml-1 cursor-pointer font-medium sidebar-gradient-text"
							>
								Request access
							</button>
						</div>
					</>
				) : (
					<div className="body-2 flex justify-center">
						<p className="text-light-100">Already have an account?</p>
						<Link
							href="sign-in"
							className="ml-1 font-medium sidebar-gradient-text"
						>
							Sign In
						</Link>
					</div>
				)}

				{/* Brand logos + social proof under account CTA */}
				<div className="mt-8 w-full">
					<div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 pb-4 opacity-70">
						{TRUSTED_BRAND_LOGOS.map((logo) => (
							<div key={logo.alt} className="flex shrink-0 items-center">
								<Image
									src={logo.src}
									alt={logo.alt}
									width={120}
									height={28}
									className="h-6 w-auto"
								/>
							</div>
						))}
					</div>
					<div className="flex items-center justify-center gap-3 border-t border-slate-200/70 pt-4">
						<div className="flex -space-x-2">
							<Image
								src="/assets/images/1.png"
								alt="avatar"
								width={32}
								height={32}
								className="h-auto w-8 rounded-full border-2 border-white shadow-lg"
							/>
							<Image
								src="/assets/images/2.png"
								alt="avatar"
								width={32}
								height={32}
								className="h-auto w-8 rounded-full border-2 border-white shadow-lg"
							/>
							<Image
								src="/assets/images/3.png"
								alt="avatar"
								width={32}
								height={32}
								className="h-auto w-8 rounded-full border-2 border-white shadow-lg"
							/>
							<Image
								src="/assets/images/5.png"
								alt="avatar"
								width={32}
								height={32}
								className="h-auto w-8 rounded-full border-2 border-white shadow-lg"
							/>
						</div>
						<span className="text-sm text-slate-600">
							Trusted by <CountUp />+ innovators worldwide
						</span>
					</div>
				</div>
			</form>
			{type === "sign-in" && (
				<RequestAccessDialog
					open={showAccessDialog}
					onOpenChange={setShowAccessDialog}
				/>
			)}
			{type === "sign-in" && (
				<OTPModal
					email={form.getValues("email")}
					accountId={accountId || ""}
					isOpen={showOTPModal && !!accountId}
					requestToken={otpRequestToken}
					onClose={() => {
						setShowOTPModal(false);
					}}
					onError={(error) => {
						setErrorMessage(error);
					}}
					onSuccess={async () => {
						// Close the OTP modal first
						setShowOTPModal(false);

						try {
							const email = form.getValues("email");

							if (isClientDemoMode()) {
								await completeDemoSession(email);
								const orgRes = await fetch("/api/organization/default");
								if (orgRes.ok) {
									const orgData = await orgRes.json();
									if (orgData.orgId) {
										localStorage.setItem("caalm_org_id", orgData.orgId);
									}
								}
								const user = await getUserByEmail(email);
								if (user?.$id) {
									const orgId =
										localStorage.getItem("caalm_org_id") || undefined;
									const url = await getDashboardUrlForUser(user.$id, orgId);
									window.location.href = url;
									return;
								}
								window.location.href = "/dashboard/organizationadmin";
								return;
							}

							// Reuse the accountId resolved during sign-in to avoid a second user
							// lookup round-trip. Only fall back to a fetch if it's missing.
							let resolvedAccountId = accountId;
							if (!resolvedAccountId) {
								const user = await getUserByEmail(email);
								resolvedAccountId = user?.accountId ?? null;
							}

							if (resolvedAccountId) {
								setUserId(resolvedAccountId);
								await checkTwoFactorStatus(resolvedAccountId);
							} else {
								// If no user found, redirect to dashboard
								router.push("/dashboard");
							}
						} catch (error) {
							if (process.env.NODE_ENV === "development") {
								console.error(
									"Error getting user info after OTP verification:",
									error,
								);
							}
							router.push("/dashboard");
						}
					}}
				/>
			)}

			{type === "sign-in" && show2FASetup && userId && (
				<MemoizedTwoFactorModal
					email={form.getValues("email")}
					userId={userId}
					show2FASetup={show2FASetup}
					onClose={() => setShow2FASetup(false)}
					onSuccess={async () => {
						// After successful 2FA setup, ensure session is established and redirect by role
						try {
							const user = await getUserByEmail(form.getValues("email"));

							if (!user) {
								window.location.href = "/dashboard";
								return;
							}

							// Force a page reload to ensure session is properly established
							// This helps with middleware and authentication state
							// Fetch user's role from database and redirect to appropriate dashboard
							try {
								const dashboardUrl = await getDashboardUrlForUser(
									user.$id,
									"default_organization",
								);
								window.location.href = dashboardUrl;
							} catch (error) {
								if (process.env.NODE_ENV === "development") {
									console.error("Error fetching dashboard URL:", error);
								}
								window.location.href = "/dashboard";
							}
						} catch (error) {
							if (process.env.NODE_ENV === "development") {
								console.error(
									"Error during 2FA setup success callback:",
									error,
								);
							}
							// Fallback navigation with page reload
							window.location.href = "/dashboard";
						}
					}}
				/>
			)}

			{type === "sign-in" && show2FAVerification && userId && (
				<MemoizedTwoFactorVerificationModal
					email={form.getValues("email")}
					userId={userId}
					show2FAVerification={show2FAVerification}
					onClose={() => setShow2FAVerification(false)}
					onSuccess={async () => {
						// After successful TOTP verification, redirect by role
						// Optimize: Get user and dashboard URL in parallel
						try {
							const [user, _dashboardUrl] = await Promise.allSettled([
								getUserByEmail(form.getValues("email")),
								// Pre-fetch dashboard URL while getting user (optimistic)
								Promise.resolve("/dashboard"), // Fallback
							]);

							const userData = user.status === "fulfilled" ? user.value : null;

							if (userData) {
								// Fetch dashboard URL (now cached server-side)
								const url = await getDashboardUrlForUser(
									userData.$id,
									"default_organization",
								);
								window.location.href = url;
							} else {
								window.location.href = "/dashboard";
							}
						} catch (error) {
							if (process.env.NODE_ENV === "development") {
								console.error("Error getting user info for redirect:", error);
							}
							window.location.href = "/dashboard";
						}
					}}
				/>
			)}

			{type === "sign-up" && pendingSignup && (
				<OTPModal
					email={pendingSignup.email}
					isOpen={!!pendingSignup}
					requestToken={otpRequestToken}
					onClose={() => {
						setPendingSignup(null);
					}}
					onSuccess={async () => {
						const signup = pendingSignup;
						if (!signup) return;

						// Close OTP modal before redirect so the spinner cannot stick
						setPendingSignup(null);

						if (isClientDemoMode()) {
							try {
								const result = await finalizeAccountAfterEmailVerification({
									fullName: signup.fullName,
									email: signup.email,
								});
								await completeDemoSession(signup.email);
								saveDemoSandboxEmail(signup.email);
								saveDemoSandboxFullName(signup.fullName);
								if (result?.orgId) {
									localStorage.setItem("caalm_org_id", result.orgId);
								}
								window.location.href =
									result?.dashboardPath || "/dashboard/organizationadmin";
							} catch (error) {
								console.error("Demo signup finalization error:", error);
								setErrorMessage(
									"Could not create your sandbox. Please try again.",
								);
							}
							return;
						}

						// Await finalize so admin notifications are not aborted by navigation
						try {
							await finalizeAccountAfterEmailVerification({
								fullName: signup.fullName,
								email: signup.email,
							});
						} catch (error) {
							console.error("Signup finalization error:", error);
							setErrorMessage(
								"Your code was verified, but account setup hit a problem. Try signing in or contact support.",
							);
							return;
						}

						window.location.href = "/?signup=success";
					}}
				/>
			)}
		</Form>
	);
};

export default AuthForm;
