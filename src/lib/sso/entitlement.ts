/**
 * SSO and SCIM are part of the Enterprise plan only.
 */

import { normalizePricingTier } from "@/lib/billing/entitlements";

export const SSO_UPGRADE_MESSAGE =
	"Single sign-on and directory sync are part of the Enterprise plan. Upgrade in Settings, Billing.";

export function canUseEnterpriseSso(tier: string | null | undefined): boolean {
	return normalizePricingTier(tier) === "enterprise";
}
