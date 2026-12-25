/**
 * Settings RBAC dashboard: renders roles, members and permissions, and saves
 * through the existing role PUT route after step-up.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RbacDashboard from "@/components/settings/RbacDashboard";

const mockEnsureStepUp = vi.fn();
const mockToast = vi.fn();

vi.mock("@/contexts/OrganizationContext", () => ({
	useOrganization: () => ({ orgId: "org-1" }),
}));

vi.mock("@/contexts/StepUpContext", () => ({
	useStepUp: () => ({ ensureStepUp: mockEnsureStepUp }),
	useOptionalStepUp: () => ({ ensureStepUp: mockEnsureStepUp }),
}));

vi.mock("@/hooks/use-toast", () => ({
	useToast: () => ({ toast: mockToast }),
}));

vi.mock("@/hooks/usePermissions", () => ({
	usePermissions: () => ({ permissions: ["roles.manage"], loading: false }),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("next/link", () => ({
	default: ({
		children,
		href,
		className,
	}: {
		children: React.ReactNode;
		href: string;
		className?: string;
	}) => (
		<a href={href} className={className}>
			{children}
		</a>
	),
}));

const ROLES = [
	{
		$id: "r_custom",
		name: "Grant Writer",
		description: "Writes grants",
		isSystemRole: false,
		memberCount: 1,
		permissionKeys: ["contracts.view"],
		members: [{ userId: "u1", name: "Elena Vance" }],
	},
	{
		$id: "r_admin",
		name: "Org Admin",
		isSystemRole: true,
		memberCount: 0,
		permissionKeys: [],
		members: [],
	},
];

const CATALOG = [
	{
		$id: "p1",
		key: "contracts.view",
		name: "View contracts",
		category: "contracts",
	},
	{
		$id: "p2",
		key: "contracts.edit",
		name: "Edit contracts",
		category: "contracts",
	},
];

const fetchMock = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	mockEnsureStepUp.mockResolvedValue(true);
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		if (init?.method === "PUT") {
			return new Response(JSON.stringify({ success: true, data: {} }));
		}
		if (url.startsWith("/api/admin/roles")) {
			return new Response(JSON.stringify({ success: true, data: ROLES }));
		}
		return new Response(
			JSON.stringify({ success: true, data: { all: CATALOG } }),
		);
	});
	vi.stubGlobal("fetch", fetchMock);
});

describe("RbacDashboard", () => {
	it("lists default roles first and shows the selected role's members", async () => {
		render(<RbacDashboard />);

		await screen.findAllByText("Grant Writer");
		expect(screen.getByRole("link", { name: "compare roles" })).toHaveAttribute(
			"href",
			"/dashboard/admin/roles/compare",
		);
		expect(
			screen.getByRole("heading", { name: "Custom Roles" }),
		).toBeInTheDocument();
		const rows = screen.getAllByRole("row");
		// header + 2 roles, default (system) role first
		expect(within(rows[1]!).getByText("Org Admin")).toBeInTheDocument();
		expect(within(rows[2]!).getByText("Grant Writer")).toBeInTheDocument();
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/admin/roles?include=details&orgId=org-1",
		);

		await userEvent.click(within(rows[2]!).getByText("Grant Writer"));
		expect(await screen.findByText("Members (1)")).toBeInTheDocument();
		expect(screen.getAllByText("Elena Vance").length).toBeGreaterThan(0);
	});

	it("saves a permission change through PUT /api/admin/roles/[id] after step-up", async () => {
		render(<RbacDashboard />);
		await screen.findAllByText("Grant Writer");
		const rows = screen.getAllByRole("row");
		await userEvent.click(within(rows[2]!).getByText("Grant Writer"));

		const save = await screen.findByRole("button", {
			name: /save permissions/i,
		});
		expect(save).toBeDisabled();

		await userEvent.click(screen.getByRole("button", { name: /^contracts/i }));
		await userEvent.click(await screen.findByLabelText(/edit contracts/i));
		expect(save).toBeEnabled();

		await userEvent.click(save);
		await waitFor(() => expect(mockEnsureStepUp).toHaveBeenCalled());

		const put = fetchMock.mock.calls.find(
			([, init]) => (init as RequestInit | undefined)?.method === "PUT",
		);
		expect(put?.[0]).toBe("/api/admin/roles/r_custom");
		expect(JSON.parse(String((put?.[1] as RequestInit).body))).toEqual({
			name: "Grant Writer",
			description: "Writes grants",
			permissionKeys: ["contracts.edit", "contracts.view"],
		});
	});

	it("does not save when step-up is cancelled", async () => {
		mockEnsureStepUp.mockResolvedValue(false);
		render(<RbacDashboard />);
		await screen.findAllByText("Grant Writer");
		const rows = screen.getAllByRole("row");
		await userEvent.click(within(rows[2]!).getByText("Grant Writer"));
		await userEvent.click(screen.getByRole("button", { name: /^contracts/i }));
		await userEvent.click(await screen.findByLabelText(/edit contracts/i));
		await userEvent.click(
			screen.getByRole("button", { name: /save permissions/i }),
		);

		await waitFor(() => expect(mockEnsureStepUp).toHaveBeenCalled());
		expect(
			fetchMock.mock.calls.some(
				([, init]) => (init as RequestInit | undefined)?.method === "PUT",
			),
		).toBe(false);
	});
});
