import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/actions/user.actions";
import { readStepUpGrant } from "@/lib/auth/step-up";
import { resolveSsoRequirement } from "@/lib/sso/enforcement";

export async function GET(_request: NextRequest) {
	try {
		const user = await getCurrentUser();
		if (!user) {
			return NextResponse.json(
				{ error: "Authentication required" },
				{ status: 401 },
			);
		}

		const grant = readStepUpGrant(_request, user.$id);
		// SSO-required accounts confirm through their identity provider, not a code
		const email = (user as { email?: string }).email;
		const sso = email
			? await resolveSsoRequirement(email)
			: { required: false };
		return NextResponse.json({
			success: true,
			verified: grant.verified,
			expiresAt: grant.expiresAt,
			method: sso.required ? "sso" : "email",
		});
	} catch (error) {
		console.error("[SERVER] auth/step-up/status GET:", error);
		return NextResponse.json(
			{ error: "Failed to read step-up status" },
			{ status: 500 },
		);
	}
}
