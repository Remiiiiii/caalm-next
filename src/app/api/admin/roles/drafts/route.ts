import { type NextRequest, NextResponse } from "next/server";
import { ID, Query } from "node-appwrite";
import { PERMISSIONS } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { requirePermissionWithContext } from "@/lib/rbac/middleware";

type RoleDraftRow = {
	$id: string;
	orgId: string;
	ownerId: string;
	accountId: string;
	name?: string;
	description?: string;
	permissionKeys?: string;
	templateId?: string;
	cloneFromRoleId?: string;
	lastSavedAt: string;
	isCompleted?: boolean;
};

function tableId() {
	return appwriteConfig.roleDraftsCollectionId;
}

function parsePermissionKeys(raw: unknown): string[] {
	if (Array.isArray(raw)) {
		return [...new Set(raw.map((k) => String(k).trim()).filter(Boolean))];
	}
	if (typeof raw === "string" && raw.trim()) {
		try {
			const parsed = JSON.parse(raw) as unknown;
			if (Array.isArray(parsed)) {
				return [...new Set(parsed.map((k) => String(k).trim()).filter(Boolean))];
			}
		} catch {
			return [];
		}
	}
	return [];
}

function serializeDraft(row: RoleDraftRow) {
	return {
		$id: row.$id,
		name: row.name || "",
		description: row.description || "",
		permissionKeys: parsePermissionKeys(row.permissionKeys),
		templateId: row.templateId || "",
		cloneFromRoleId: row.cloneFromRoleId || "",
		lastSavedAt: row.lastSavedAt,
	};
}

async function requireDraftAccess(request: NextRequest) {
	const { denied, context } = await requirePermissionWithContext(request, {
		permission: PERMISSIONS.ROLES.MANAGE,
	});
	if (denied) return { denied, context: undefined };
	const orgId = context.orgId?.trim();
	if (!orgId) {
		return {
			denied: NextResponse.json(
				{ success: false, error: "Organization context required" },
				{ status: 400 },
			),
			context: undefined,
		};
	}
	if (!appwriteConfig.databaseId || !tableId()) {
		return {
			denied: NextResponse.json(
				{ success: false, error: "Role drafts are not configured." },
				{ status: 500 },
			),
			context: undefined,
		};
	}
	return { denied: null, context: { ...context, orgId } };
}

async function getOwnedDraft(
	draftId: string,
	ownerId: string,
	orgId: string,
): Promise<RoleDraftRow | null> {
	const { tablesDB } = await createAdminClient();
	try {
		const row = (await tablesDB.getRow({
			databaseId: appwriteConfig.databaseId as string,
			tableId: tableId() as string,
			rowId: draftId,
		})) as RoleDraftRow;
		if (row.ownerId !== ownerId || row.orgId !== orgId) return null;
		return row;
	} catch {
		return null;
	}
}

export async function GET(request: NextRequest) {
	try {
		const { denied, context } = await requireDraftAccess(request);
		if (denied || !context) return denied;

		const draftId = new URL(request.url).searchParams.get("draftId")?.trim();
		if (draftId) {
			const row = await getOwnedDraft(draftId, context.userId, context.orgId);
			if (!row || row.isCompleted) {
				return NextResponse.json(
					{ success: false, error: "That draft could not be found." },
					{ status: 404 },
				);
			}
			return NextResponse.json({ success: true, data: serializeDraft(row) });
		}

		const { tablesDB } = await createAdminClient();
		const result = await tablesDB.listRows({
			databaseId: appwriteConfig.databaseId as string,
			tableId: tableId() as string,
			queries: [
				Query.equal("ownerId", context.userId),
				Query.equal("orgId", context.orgId),
				Query.equal("isCompleted", false),
				Query.orderDesc("lastSavedAt"),
				Query.limit(50),
			],
		});

		return NextResponse.json({
			success: true,
			data: (result.rows as RoleDraftRow[]).map(serializeDraft),
		});
	} catch (error) {
		console.error("[SERVER] GET /api/admin/roles/drafts:", error);
		return NextResponse.json(
			{
				success: false,
				error: toUserFacingErrorMessage(
					error,
					"Could not load role drafts. Please try again.",
				),
			},
			{ status: 500 },
		);
	}
}

export async function POST(request: NextRequest) {
	try {
		const { denied, context } = await requireDraftAccess(request);
		if (denied || !context) return denied;

		const body = (await request.json()) as {
			draftId?: string;
			name?: string;
			description?: string;
			permissionKeys?: string[];
			templateId?: string | null;
			cloneFromRoleId?: string | null;
			isCompleted?: boolean;
		};

		const payload = {
			orgId: context.orgId,
			ownerId: context.userId,
			accountId: context.accountId || context.userId,
			name: String(body.name || "").slice(0, 255),
			description: String(body.description || "").slice(0, 1024),
			permissionKeys: JSON.stringify(parsePermissionKeys(body.permissionKeys)),
			templateId: String(body.templateId || "").slice(0, 64),
			cloneFromRoleId: String(body.cloneFromRoleId || "").slice(0, 64),
			lastSavedAt: new Date().toISOString(),
			isCompleted: Boolean(body.isCompleted),
		};

		const { tablesDB } = await createAdminClient();
		const existingId = body.draftId?.trim();
		if (existingId) {
			const existing = await getOwnedDraft(
				existingId,
				context.userId,
				context.orgId,
			);
			if (!existing) {
				return NextResponse.json(
					{ success: false, error: "That draft could not be found." },
					{ status: 404 },
				);
			}
			const updated = (await tablesDB.updateRow({
				databaseId: appwriteConfig.databaseId as string,
				tableId: tableId() as string,
				rowId: existingId,
				data: payload,
			})) as RoleDraftRow;
			return NextResponse.json({
				success: true,
				data: serializeDraft(updated),
			});
		}

		const created = (await tablesDB.createRow({
			databaseId: appwriteConfig.databaseId as string,
			tableId: tableId() as string,
			rowId: ID.unique(),
			data: payload,
		})) as RoleDraftRow;

		return NextResponse.json({ success: true, data: serializeDraft(created) });
	} catch (error) {
		console.error("[SERVER] POST /api/admin/roles/drafts:", error);
		return NextResponse.json(
			{
				success: false,
				error: toUserFacingErrorMessage(
					error,
					"Could not save this role draft. Please try again.",
				),
			},
			{ status: 500 },
		);
	}
}

export async function DELETE(request: NextRequest) {
	try {
		const { denied, context } = await requireDraftAccess(request);
		if (denied || !context) return denied;

		const draftId = new URL(request.url).searchParams.get("draftId")?.trim();
		if (!draftId) {
			return NextResponse.json(
				{ success: false, error: "Draft id is required." },
				{ status: 400 },
			);
		}

		const existing = await getOwnedDraft(
			draftId,
			context.userId,
			context.orgId,
		);
		if (!existing) {
			return NextResponse.json(
				{ success: false, error: "That draft could not be found." },
				{ status: 404 },
			);
		}

		const { tablesDB } = await createAdminClient();
		await tablesDB.deleteRow({
			databaseId: appwriteConfig.databaseId as string,
			tableId: tableId() as string,
			rowId: draftId,
		});

		return NextResponse.json({ success: true });
	} catch (error) {
		console.error("[SERVER] DELETE /api/admin/roles/drafts:", error);
		return NextResponse.json(
			{
				success: false,
				error: toUserFacingErrorMessage(
					error,
					"Could not delete this role draft. Please try again.",
				),
			},
			{ status: 500 },
		);
	}
}
