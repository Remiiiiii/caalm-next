import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ssoSignInErrorMessage } from "@/lib/sso/sign-in-errors";

let params = new URLSearchParams();
vi.mock("next/navigation", () => ({
	useSearchParams: () => params,
}));

import SsoSignInForm from "@/components/auth/SsoSignInForm";

const REASONS = [
	"missing_code",
	"no_email",
	"not_enabled",
	"wrong_domain",
	"no_account",
	"inactive",
	"failed",
];

describe("ssoSignInErrorMessage", () => {
	it("returns null without a reason", () => {
		expect(ssoSignInErrorMessage(null)).toBeNull();
		expect(ssoSignInErrorMessage("")).toBeNull();
	});

	it("has a plain-language message for every callback reason", () => {
		for (const reason of REASONS) {
			const message = ssoSignInErrorMessage(reason);
			expect(message).toBeTruthy();
			expect(message).not.toContain(reason);
		}
	});

	it("falls back to the generic message for unknown reasons", () => {
		expect(ssoSignInErrorMessage("<script>")).toBe(
			ssoSignInErrorMessage("failed"),
		);
	});
});

describe("SsoSignInForm", () => {
	beforeEach(() => {
		params = new URLSearchParams();
		vi.restoreAllMocks();
	});

	it("shows the callback error without the raw code", () => {
		params = new URLSearchParams("error=no_account");
		render(<SsoSignInForm />);
		const alert = screen.getByRole("alert");
		expect(alert.textContent).toContain("invite you");
		expect(alert.textContent).not.toContain("no_account");
	});

	it("posts the email and returnTo, then redirects", async () => {
		params = new URLSearchParams("returnTo=/dashboard/contracts");
		const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response(
				JSON.stringify({
					success: true,
					redirectUrl: "https://idp.example/x",
				}),
				{ status: 200 },
			),
		);
		const assign = vi.fn();
		Object.defineProperty(window, "location", {
			configurable: true,
			value: { ...window.location, assign },
		});
		render(<SsoSignInForm />);
		await userEvent.type(screen.getByLabelText("Work email"), "a@acme.com");
		await userEvent.click(
			screen.getByRole("button", { name: /continue with sso/i }),
		);
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/auth/sso/start",
			expect.objectContaining({ method: "POST" }),
		);
		const body = JSON.parse(
			(fetchMock.mock.calls[0][1] as RequestInit).body as string,
		);
		expect(body).toEqual({
			email: "a@acme.com",
			returnTo: "/dashboard/contracts",
		});
		expect(assign).toHaveBeenCalledWith("https://idp.example/x");
	});

	it("shows the server's plain message when SSO isn't set up", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response(
				JSON.stringify({
					success: false,
					error:
						"Single sign-on isn't set up for that email address. Sign in with your email instead.",
				}),
				{ status: 404 },
			),
		);
		render(<SsoSignInForm />);
		await userEvent.type(screen.getByLabelText("Work email"), "a@nope.com");
		await userEvent.click(
			screen.getByRole("button", { name: /continue with sso/i }),
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"isn't set up for that email",
		);
	});
});
