import { type NextRequest, NextResponse } from "next/server";
import { PERMISSIONS } from "@/constants/permissions";
import { getEnvelope } from "@/lib/esign/envelope-service";
import { verifySealedDocument } from "@/lib/esign/pdf";
import { requirePermission } from "@/lib/rbac/middleware";

export async function GET(
	request: NextRequest,
	context: { params: Promise<{ id: string }> },
) {
	const denied = await requirePermission(request, {
		permission: [PERMISSIONS.CONTRACTS.VIEW, PERMISSIONS.LICENSES.VIEW],
	});
	if (denied) return denied;

	const { id } = await context.params;
	const envelope = await getEnvelope(id);
	if (!envelope) {
		return NextResponse.json({ error: "Envelope not found" }, { status: 404 });
	}

	const result = await verifySealedDocument(envelope);
	return NextResponse.json(result);
}
