/**
 * Phase 2 role admin screens: read-only default roles, impact preview,
 * Members tab, and the role comparison matrix.
 */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RoleDetail from "@/app/(root)/dashboard/admin/roles/[roleId]/RoleDetail";
import RoleCompare from "@/app/(root)/dashboard/admin/roles/compare/RoleCompare";
import CreateRole from "@/app/(root)/dashboard/admin/roles/new/CreateRole";

const mockPush = vi.fn();
const mockToast = vi.fn();
let heldPermissions: string[] = ["roles.manage", "users.assign_roles"];

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: mockPush, prefetch: vi.fn() }),
}));
vi.mock("@/contexts/OrganizationContext", () => ({
	useOrganization: () => ({ orgId: "org-1" }),
}));
vi.mock("@/contexts/StepUpContext", () => ({
	useOptionalStepUp: () => ({ ensureStepUp: async () => true }),
	useStepUp: () => ({ ensureStepUp: async () => true }),
}));
vi.mock("@/hooks/use-toast", () => ({
	useToast: () => ({ toast: mockToast }),
}));
vi.mock("@/hooks/usePermissions", () => ({
	usePermissions: () => ({
		permissions: heldPermissions,
		loading: false,
		hasPermission: async (key: string) => heldPermissions.includes(key),
		hasAnyPermission: async (keys: string[]) =>
			keys.some((key) => heldPermissions.includes(key)),
		hasAllPermissions: async (keys: string[]) =>
			keys.every((key) => heldPermissions.includes(key)),
	}),
}));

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

function roleResponse(isSystemRole: boolean) {
	return {
		success: true,
		data: {
			role: { $id: "r1", name: "Grant Writer", isSystemRole, orgId: "org-1" },
			permissions: ["contracts.view"],
			members: [{ userId: "u1", name: "Elena Vance" }],
			memberCount: 1,
		},
	};
}

const fetchMock = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	heldPermissions = ["roles.manage", "roles.view", "users.assign_roles"];
	vi.stubGlobal("fetch", fetchMock);
});

function mockRole(isSystemRole: boolean) {
	fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
		if (init?.method === "PUT") {
			return new Response(JSON.stringify({ success: true }));
		}
		if (url.startsWith("/api/admin/permissions")) {
			return new Response(
				JSON.stringify({ success: true, data: { all: CATALOG } }),
			);
		}
		return new Response(JSON.stringify(roleResponse(isSystemRole)));
	});
}

describe("RoleDetail", () => {
	it("shows default roles read-only with a Clone action", async () => {
		mockRole(true);
		render(<RoleDetail roleId="r1" />);
		expect(
			await screen.findByText(/Default roles are read-only/),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /save changes/i })).toBeNull();
		await userEvent.click(screen.getByRole("button", { name: /clone role/i }));
		expect(mockPush).toHaveBeenCalledWith(
			"/dashboard/admin/roles/new?cloneFrom=r1",
		);
	});

	it("hides Clone and Save for someone who can only view roles", async () => {
		heldPermissions = ["roles.view"];
		mockRole(false);
		render(<RoleDetail roleId="r1" />);
		await screen.findByText(/Editing roles needs the Manage Roles permission/);
		expect(screen.queryByRole("button", { name: /clone role/i })).toBeNull();
		expect(screen.queryByRole("button", { name: /save changes/i })).toBeNull();
	});

	it("previews the impact before saving a permission change", async () => {
		mockRole(false);
		render(<RoleDetail roleId="r1" />);
		await screen.findByText("Edit role");
		await userEvent.click(screen.getByRole("button", { name: /^contracts/i }));
		await userEvent.click(await screen.findByLabelText(/edit contracts/i));
		await userEvent.click(
			screen.getByRole("button", { name: /save changes/i }),
		);
		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByText("Review role changes")).toBeInTheDocument();
		expect(within(dialog).getByText(/1 person/)).toBeInTheDocument();
		expect(fetchMock).not.toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ method: "PUT" }),
		);
	});

	it("lists members on the Members tab", async () => {
		mockRole(false);
		render(<RoleDetail roleId="r1" />);
		await screen.findByText("Edit role");
		await userEvent.click(screen.getByRole("tab", { name: /members/i }));
		expect(await screen.findByText("Elena Vance")).toBeInTheDocument();
		await userEvent.click(
			screen.getByRole("button", { name: /actions for elena vance/i }),
		);
		expect(
			await screen.findByRole("menuitem", { name: /remove member/i }),
		).toBeInTheDocument();
	});
});

describe("RoleCompare", () => {
	it("shows only differing permissions by default", async () => {
		fetchMock.mockImplementation(async (url: string) => {
			if (String(url).startsWith("/api/admin/permissions")) {
				return new Response(
					JSON.stringify({
						success: true,
						data: {
							all: [
								{
									key: "contracts.view",
									name: "View contracts",
									category: "contracts",
								},
								{
									key: "contracts.edit",
									name: "Edit contracts",
									category: "contracts",
								},
								{
									key: "contracts.sign",
									name: "Sign contracts",
									category: "contracts",
								},
							],
						},
					}),
				);
			}
			return new Response(
				JSON.stringify({
					success: true,
					data: [
						{
							$id: "a",
							name: "Alpha",
							isSystemRole: false,
							permissionKeys: ["contracts.view", "contracts.edit"],
							memberCount: 2,
						},
						{
							$id: "b",
							name: "Beta",
							isSystemRole: false,
							permissionKeys: ["contracts.view"],
							memberCount: 1,
						},
					],
				}),
			);
		});
		render(<RoleCompare />);
		await screen.findAllByText("Alpha");
		expect(screen.getByText("Edit contracts")).toBeInTheDocument();
		expect(screen.queryByText("Sign contracts")).toBeNull();
		expect(screen.getAllByText("Granted").length).toBeGreaterThan(0);
		expect(screen.getAllByText("Not granted").length).toBeGreaterThan(0);
		expect(screen.getByRole("tab", { name: "Export PDF" })).toBeInTheDocument();
		expect(
			screen.getByRole("tab", { name: "Export Excel" }),
		).toBeInTheDocument();
	});

	it("shows a permission none of the selected roles grant when All is on", async () => {
		fetchMock.mockImplementation(async (url: string) => {
			if (String(url).startsWith("/api/admin/permissions")) {
				return new Response(
					JSON.stringify({
						success: true,
						data: {
							all: [
								{
									key: "contracts.view",
									name: "View contracts",
									category: "contracts",
								},
								{
									key: "contracts.sign",
									name: "Sign contracts",
									category: "contracts",
								},
							],
						},
					}),
				);
			}
			return new Response(
				JSON.stringify({
					success: true,
					data: [
						{
							$id: "a",
							name: "Alpha",
							isSystemRole: false,
							permissionKeys: ["contracts.view"],
						},
						{
							$id: "b",
							name: "Beta",
							isSystemRole: false,
							permissionKeys: ["contracts.view"],
						},
					],
				}),
			);
		});
		render(<RoleCompare />);
		await screen.findAllByText("Alpha");
		await userEvent.click(
			screen.getByRole("tab", { name: /all permissions/i }),
		);
		expect(await screen.findByText("Sign contracts")).toBeInTheDocument();
		expect(screen.getByText("None grant this")).toBeInTheDocument();
	});
});

describe("CreateRole", () => {
	it("shows a retry when the permission catalog fails to load", async () => {
		let fail = true;
		fetchMock.mockImplementation(async () => {
			if (fail) {
				return new Response(
					JSON.stringify({ success: false, error: "catalog down" }),
					{ status: 500 },
				);
			}
			return new Response(
				JSON.stringify({ success: true, data: { all: CATALOG } }),
			);
		});
		render(<CreateRole />);
		expect(
			await screen.findByText("We couldn't load the permission catalog"),
		).toBeInTheDocument();
		fail = false;
		await userEvent.click(screen.getByRole("button", { name: /try again/i }));
		expect(await screen.findByLabelText("Name *")).toBeInTheDocument();
	});

	it("uses permission checkboxes and shows role details inside the card", async () => {
		fetchMock.mockImplementation(async (url: string) => {
			if (String(url).startsWith("/api/admin/roles/drafts")) {
				return new Response(JSON.stringify({ success: true, data: [] }));
			}
			return new Response(
				JSON.stringify({ success: true, data: { all: CATALOG } }),
			);
		});
		render(<CreateRole />);
		expect(await screen.findByLabelText("Name *")).toBeInTheDocument();
		expect(screen.getByText("Role details")).toBeInTheDocument();
		expect(screen.getByText("Start from a template")).toBeInTheDocument();
		expect(screen.getByText("Permissions")).toBeInTheDocument();
		expect(screen.getByText("Save and resume later")).toBeInTheDocument();
		expect(screen.getByText(/Selected:/)).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /create role/i }),
		).toBeInTheDocument();
		expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
	});
});
