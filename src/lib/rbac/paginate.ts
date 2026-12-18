/**
 * Cursor pagination for Appwrite TablesDB list calls used by RBAC.
 * Never stops at a hardcoded page size, so roles and users with many rows
 * (more than 200 permissions, for example) are read in full.
 */

import { Query } from "node-appwrite";

export const RBAC_PAGE_SIZE = 100;

type RowLike = { $id: string };

export type ListRowsFn = (args: {
	databaseId: string;
	tableId: string;
	queries: string[];
}) => Promise<{ rows: unknown[] }>;

export async function listAllRows<T extends RowLike = RowLike>(
	tablesDB: { listRows: ListRowsFn },
	args: { databaseId: string; tableId: string; queries: string[] },
	pageSize = RBAC_PAGE_SIZE,
): Promise<T[]> {
	const all: T[] = [];
	let cursor: string | undefined;

	for (;;) {
		const queries = [...args.queries, Query.limit(pageSize)];
		if (cursor) queries.push(Query.cursorAfter(cursor));

		const page = await tablesDB.listRows({
			databaseId: args.databaseId,
			tableId: args.tableId,
			queries,
		});
		const rows = page.rows as T[];
		all.push(...rows);
		if (rows.length < pageSize) break;
		cursor = rows[rows.length - 1]?.$id;
		if (!cursor) break;
	}

	return all;
}
