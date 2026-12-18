/**
 * In-memory stand-in for Appwrite TablesDB, enough for RBAC route tests:
 * equal, notEqual, or, and, contains, isNull, isNotNull, lessThanEqual,
 * limit, cursorAfter (select and ordering are ignored).
 */

type Row = Record<string, unknown> & { $id: string };
type Q = { method: string; attribute?: string; values?: unknown[] };

function matches(row: Row, q: Q): boolean {
	const value = q.attribute ? row[q.attribute] : undefined;
	const values = q.values ?? [];
	switch (q.method) {
		case "equal":
			return Array.isArray(value)
				? values.some((v) => (value as unknown[]).includes(v))
				: values.includes(value);
		case "notEqual":
			return !values.includes(value);
		case "contains":
			return Array.isArray(value)
				? values.some((v) => (value as unknown[]).includes(v))
				: values.some((v) => String(value ?? "").includes(String(v)));
		case "isNull":
			return value === null || value === undefined;
		case "isNotNull":
			return value !== null && value !== undefined;
		case "lessThanEqual":
			return (
				value !== null &&
				value !== undefined &&
				String(value) <= String(values[0])
			);
		case "or":
			return (values as Q[]).some((sub) => matches(row, sub));
		case "and":
			return (values as Q[]).every((sub) => matches(row, sub));
		default:
			return true;
	}
}

export function createFakeTablesDB(seed: Record<string, Row[]> = {}) {
	const tables = new Map<string, Row[]>(
		Object.entries(seed).map(([k, rows]) => [k, rows.map((r) => ({ ...r }))]),
	);
	let counter = 0;
	const table = (id: string) => {
		if (!tables.has(id)) tables.set(id, []);
		return tables.get(id) as Row[];
	};

	return {
		tables,
		rows: (id: string) => table(id),
		listRows: async ({
			tableId,
			queries = [],
		}: {
			tableId: string;
			queries?: string[];
		}) => {
			const parsed = queries.map((q) => JSON.parse(q) as Q);
			let rows = table(tableId).filter((row) =>
				parsed.every((q) =>
					[
						"limit",
						"offset",
						"cursorAfter",
						"select",
						"orderAsc",
						"orderDesc",
					].includes(q.method)
						? true
						: matches(row, q),
				),
			);
			const cursor = parsed.find((q) => q.method === "cursorAfter")
				?.values?.[0];
			if (cursor) {
				const index = rows.findIndex((r) => r.$id === cursor);
				rows = rows.slice(index + 1);
			}
			const limit = parsed.find((q) => q.method === "limit")?.values?.[0];
			if (typeof limit === "number") rows = rows.slice(0, limit);
			return { rows: rows.map((r) => ({ ...r })), total: rows.length };
		},
		getRow: async ({ tableId, rowId }: { tableId: string; rowId: string }) => {
			const row = table(tableId).find((r) => r.$id === rowId);
			if (!row) throw new Error("Row not found");
			return { ...row };
		},
		createRow: async ({
			tableId,
			rowId,
			data,
		}: {
			tableId: string;
			rowId: string;
			data: Record<string, unknown>;
		}) => {
			const id = rowId && rowId !== "unique()" ? rowId : `row${++counter}`;
			const row = { ...data, $id: id, $createdAt: new Date().toISOString() };
			table(tableId).push(row);
			return { ...row };
		},
		updateRow: async ({
			tableId,
			rowId,
			data,
		}: {
			tableId: string;
			rowId: string;
			data: Record<string, unknown>;
		}) => {
			const row = table(tableId).find((r) => r.$id === rowId);
			if (!row) throw new Error("Row not found");
			Object.assign(row, data);
			return { ...row };
		},
		deleteRow: async ({
			tableId,
			rowId,
		}: {
			tableId: string;
			rowId: string;
		}) => {
			const rows = table(tableId);
			const index = rows.findIndex((r) => r.$id === rowId);
			if (index >= 0) rows.splice(index, 1);
		},
	};
}
