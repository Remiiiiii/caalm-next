import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signInUser } = vi.hoisted(() => ({ signInUser: vi.fn() }));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
	useSearchParams: () => new URLSearchParams("returnTo=/dashboard/contracts"),
}));
vi.mock("@/lib/actions/user.actions", () => ({
	signInUser,
	createAccount: vi.fn(),
	finalizeAccountAfterEmailVerification: vi.fn(),
	getUserByEmail: vi.fn(),
}));
vi.mock("@/components/OTPModal", () => ({ default: () => null }));
vi.mock("@/components/TwoFactorModal", () => ({ default: () => null }));
vi.mock("@/components/TwoFactorVerificationModal", () => ({
	default: () => null,
}));
vi.mock("@/components/auth/RequestAccessDialog", () => ({
	default: () => null,
}));

import AuthForm from "@/components/AuthForm";

describe("AuthForm sign-in when the org requires SSO", () => {
	beforeEach(() => {
		signInUser.mockReset();
		vi.restoreAllMocks();
	});

	it("has no manual SSO link; SSO is detected from the email", () => {
		render(<AuthForm type="sign-in" />);
		expect(
			screen.queryByRole("link", { name: /sign in with sso/i }),
		).toBeNull();
	});

	it("skips the email code and sends the person to their identity provider", async () => {
		signInUser.mockResolvedValue({ accountId: null, ssoRequired: true });
		const fetchMock = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(
				new Response(
					JSON.stringify({ success: true, redirectUrl: "https://idp.test/x" }),
					{ status: 200 },
				),
			);
		const assign = vi.fn();
		vi.spyOn(window, "location", "get").mockReturnValue({
			...window.location,
			assign,
		});

		render(<AuthForm type="sign-in" />);
		await userEvent.type(screen.getByRole("textbox"), "jo@acme.com");
		await userEvent.click(
			screen.getByRole("button", { name: /continue|sign in|send/i }),
		);

		await waitFor(() =>
			expect(assign).toHaveBeenCalledWith("https://idp.test/x"),
		);
		const [, init] = fetchMock.mock.calls[0];
		expect(JSON.parse(String(init?.body))).toEqual({
			email: "jo@acme.com",
			returnTo: "/dashboard/contracts",
		});
		expect(screen.queryByText(/check your email/i)).toBeNull();
	});

	it("shows a friendly error if SSO can't start", async () => {
		signInUser.mockResolvedValue({ accountId: null, ssoRequired: true });
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response(JSON.stringify({ success: false }), { status: 503 }),
		);

		render(<AuthForm type="sign-in" />);
		await userEvent.type(screen.getByRole("textbox"), "jo@acme.com");
		await userEvent.click(
			screen.getByRole("button", { name: /continue|sign in|send/i }),
		);

		expect(
			await screen.findByText(/couldn't start single sign-on/i),
		).toBeTruthy();
	});
});
