import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import {
	AccessReviewPermissionPicker,
	type AccessReviewPermission,
} from "@/components/admin/AccessReviewPermissionPicker";

const PERMS: AccessReviewPermission[] = [
	{
		$id: "p1",
		key: "contracts.approve",
		name: "Approve contracts",
		category: "contracts",
	},
	{
		$id: "p2",
		key: "contracts.sign",
		name: "Sign contracts",
		category: "contracts",
	},
	{
		$id: "p3",
		key: "licenses.approve",
		name: "Approve licenses",
		category: "licenses",
	},
];

function Harness() {
	const [selected, setSelected] = useState(
		() => new Set(PERMS.map((p) => p.key)),
	);
	const [query, setQuery] = useState("");
	const [category, setCategory] = useState<string | null>("contracts");
	return (
		<AccessReviewPermissionPicker
			permissions={PERMS}
			selectedKeys={selected}
			onSelectionChange={setSelected}
			query={query}
			onQueryChange={setQuery}
			activeCategory={category}
			onActiveCategoryChange={setCategory}
			holderCounts={{ "contracts.approve": 2 }}
			loading={false}
			catalogError={false}
			onRetry={() => undefined}
		/>
	);
}

describe("AccessReviewPermissionPicker", () => {
	it("finds a key that lives outside the active category", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(
			screen.getByLabelText("Search permissions to review"),
			"licenses.approve",
		);
		expect(screen.getByText("Approve licenses")).toBeTruthy();
		expect(screen.getByText("All matches")).toBeTruthy();
	});

	it("keeps a category selection after switching away and back", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.click(
			screen.getByRole("checkbox", { name: "Approve contracts" }),
		);
		await user.click(
			screen.getByRole("option", { name: "Show Licenses permissions" }),
		);
		await user.click(
			screen.getByRole("option", { name: "Show Contracts permissions" }),
		);
		expect(
			screen.getByRole("checkbox", { name: "Approve contracts" }),
		).not.toBeChecked();
		expect(
			screen.getByRole("checkbox", { name: "Sign contracts" }),
		).toBeChecked();
	});

	it("marks a partly selected category as indeterminate", async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.click(
			screen.getByRole("checkbox", { name: "Approve contracts" }),
		);
		expect(
			screen.getByRole("checkbox", {
				name: "Select all 2 Contracts permissions",
			}),
		).toHaveAttribute("data-state", "indeterminate");
	});
});
