import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SsoStepUpDialog } from "@/components/auth/SsoStepUpDialog";
import { SSO_STEP_UP_MESSAGE_TYPE } from "@/lib/sso/step-up";

function mockFetch(verified: boolean) {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const url = String(input);
		if (url.includes("/api/auth/step-up/sso")) {
			return new Response(
				JSON.stringify({ success: true, redirectUrl: "https://idp.test/x" }),
			);
		}
		return new Response(JSON.stringify({ verified, method: "sso" }));
	});
}

describe("SsoStepUpDialog", () => {
	beforeEach(() => vi.restoreAllMocks());

	it("sends nothing by email and confirms through the company sign-in popup", async () => {
		const fetchMock = mockFetch(true);
		const popup = { location: { href: "" }, closed: false, close: vi.fn() };
		vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
		const onVerified = vi.fn();

		render(<SsoStepUpDialog open onVerified={onVerified} onCancel={vi.fn()} />);
		expect(screen.queryByText(/6-digit/i)).toBeNull();
		await userEvent.click(
			screen.getByRole("button", { name: /continue to company sign-in/i }),
		);
		await waitFor(() => expect(popup.location.href).toBe("https://idp.test/x"));
		expect(
			fetchMock.mock.calls.some(([u]) => String(u).includes("step-up/request")),
		).toBe(false);

		act(() => {
			window.dispatchEvent(
				new MessageEvent("message", {
					origin: window.location.origin,
					data: { type: SSO_STEP_UP_MESSAGE_TYPE, ok: true },
				}),
			);
		});
		await waitFor(() => expect(onVerified).toHaveBeenCalled());
	});

	it("ignores messages from other origins", async () => {
		mockFetch(true);
		const popup = { location: { href: "" }, closed: false, close: vi.fn() };
		vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
		const onVerified = vi.fn();
		render(<SsoStepUpDialog open onVerified={onVerified} onCancel={vi.fn()} />);
		await userEvent.click(
			screen.getByRole("button", { name: /continue to company sign-in/i }),
		);
		act(() => {
			window.dispatchEvent(
				new MessageEvent("message", {
					origin: "https://evil.test",
					data: { type: SSO_STEP_UP_MESSAGE_TYPE, ok: true },
				}),
			);
		});
		await new Promise((r) => setTimeout(r, 50));
		expect(onVerified).not.toHaveBeenCalled();
	});

	it("explains a blocked popup", async () => {
		vi.spyOn(window, "open").mockReturnValue(null);
		render(<SsoStepUpDialog open onVerified={vi.fn()} onCancel={vi.fn()} />);
		await userEvent.click(
			screen.getByRole("button", { name: /continue to company sign-in/i }),
		);
		expect((await screen.findByRole("alert")).textContent).toMatch(
			/allow pop-ups/i,
		);
	});

	it("says so when the sign-in didn't confirm it was you", async () => {
		mockFetch(false);
		const popup = { location: { href: "" }, closed: false, close: vi.fn() };
		vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
		const onVerified = vi.fn();
		render(<SsoStepUpDialog open onVerified={onVerified} onCancel={vi.fn()} />);
		await userEvent.click(
			screen.getByRole("button", { name: /continue to company sign-in/i }),
		);
		await waitFor(() => expect(popup.location.href).toBe("https://idp.test/x"));
		popup.closed = true;
		expect((await screen.findByRole("alert")).textContent).toMatch(
			/couldn't confirm/i,
		);
		expect(onVerified).not.toHaveBeenCalled();
	});
});
