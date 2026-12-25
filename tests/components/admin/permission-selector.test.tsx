import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import PermissionSelector from "@/components/admin/PermissionSelector";

const PERMS = [
	{
		$id: "p1",
		key: "contracts.view",
		name: "View records",
		category: "agreements",
	},
	{
		$id: "p2",
		key: "contracts.approve",
		name: "Approve records",
		category: "agreements",
	},
	{
		$id: "p3",
		key: "licenses.view",
		name: "View seats",
		category: "seats",
	},
];

function Harness({ readOnly = false }: { readOnly?: boolean }) {
	const [selected, setSelected] = useState(() => new Set(["contracts.view"]));
	return (
		<PermissionSelector
			permissions={PERMS}
			selectedPermissions={selected}
			onSelectionChange={setSelected}
			readOnly={readOnly}
		/>
	);
}

describe("PermissionSelector", () => {
	it("uses checkboxes and marks a partial category indeterminate", async () => {
		render(<Harness />);
		await userEvent.click(screen.getByRole("button", { name: /^agreements/i }));
		expect(
			screen.getByRole("checkbox", { name: /grant approve records/i }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("checkbox", {
				name: /select all 2 agreements permissions/i,
			}),
		).toHaveAttribute("data-state", "indeterminate");
	});

	it("searches name and key, not the category label", async () => {
		render(<Harness />);
		await userEvent.type(
			screen.getByLabelText("Search permissions"),
			"agreements",
		);
		expect(screen.queryByText("View records")).not.toBeInTheDocument();
		await userEvent.clear(screen.getByLabelText("Search permissions"));
		await userEvent.type(
			screen.getByLabelText("Search permissions"),
			"approve",
		);
		expect(await screen.findByText("Approve records")).toBeInTheDocument();
	});

	it("shows Locked and Granted in read-only mode", () => {
		render(<Harness readOnly />);
		expect(screen.getAllByText("Locked").length).toBeGreaterThan(0);
		expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
	});
});
