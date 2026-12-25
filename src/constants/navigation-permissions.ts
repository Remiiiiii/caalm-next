/**
 * Navigation Permission Mappings
 * Maps navigation items to required permissions (permission keys only — no role-name denylists).
 */

import { permissionSatisfied } from "@/lib/rbac/permission-implications";
import type { PermissionKey } from "./permissions";
import { PERMISSIONS } from "./permissions";

export interface NavigationItem {
	name: string;
	icon: string;
	url: string;
	permissions: PermissionKey[]; // Array of permissions (user needs ANY of these)
	requireAll?: boolean; // If true, user needs ALL permissions
	requiresElevated?: boolean; // If true, shows lock icon when permission is missing
	viewerReadOnly?: boolean; // If true, Viewer role sees this as read-only
	viewerFullAccess?: boolean; // If true, Viewer gets full read access (for audits)
	/** Optional Settings flyout group label (You, Organization, Billing, Platform). */
	group?: string;
}

export interface NavigationSection {
	header: string;
	items: NavigationItem[];
}

/**
 * Navigation configuration with permission-based access control.
 * Visibility is driven only by catalog keys (plus implications).
 *
 * Default-role smoke expectations (from seed packs):
 * - Viewer: calendar, own contracts/licenses, audits, docs (read), my settings, my access
 * - Dept Manager: department-scoped contracts/licenses, approvals, team view — not org-wide "All" lists
 * - Org Admin: org settings/billing/security; not System Settings (platform.system_settings)
 * - Super Admin: System Settings via platform.system_settings
 */
export const PERMISSION_BASED_NAV: NavigationSection[] = [
	{
		header: "Dashboard",
		items: [
			// Dashboard items are dynamically generated based on user roles
			// See Sidebar.tsx for role-based dashboard generation
		],
	},
	{
		header: "Calendar",
		items: [
			{
				name: "Calendar View",
				icon: "/assets/icons/calendar.svg",
				url: "/calendar",
				permissions: [
					PERMISSIONS.CALENDAR.VIEW_OWN,
					PERMISSIONS.CALENDAR.VIEW_TEAM,
					PERMISSIONS.CALENDAR.VIEW_ALL,
				],
				viewerReadOnly: true,
			},
			{
				name: "Event Check-in",
				icon: "/assets/icons/user-check-in.svg",
				url: "/events/check-in",
				permissions: [PERMISSIONS.EVENTS.INVITE],
				viewerReadOnly: true,
			},
		],
	},
	{
		header: "Contracts",
		items: [
			{
				name: "All Contracts",
				icon: "/assets/icons/documents.svg",
				url: "/contracts",
				// Org-wide list: VIEW_ALL only (Dept Manager has VIEW_DEPARTMENT, not VIEW_ALL)
				permissions: [PERMISSIONS.CONTRACTS.VIEW_ALL],
				viewerReadOnly: true,
			},
			{
				name: "Import",
				icon: "/assets/icons/import.svg",
				url: "/contracts/import",
				permissions: [PERMISSIONS.CONTRACTS.EDIT],
			},
			{
				name: "My Contracts",
				icon: "/assets/icons/my-contracts.svg",
				url: "/my-contracts",
				permissions: [
					PERMISSIONS.CONTRACTS.VIEW,
					PERMISSIONS.CONTRACTS.VIEW_OWN,
					PERMISSIONS.CONTRACTS.VIEW_DEPARTMENT,
					PERMISSIONS.CONTRACTS.VIEW_ALL,
				],
				viewerReadOnly: true,
			},
			{
				name: "Proposals & Approvals",
				icon: "/assets/icons/edit.svg",
				url: "/contracts/approvals",
				permissions: [
					PERMISSIONS.CONTRACTS.APPROVE,
					PERMISSIONS.CONTRACTS.REVIEW,
				],
				requiresElevated: true,
				viewerReadOnly: true,
			},
			{
				name: "Government Contracts",
				icon: "/assets/icons/search.svg",
				url: "/contracts/government-contracts",
				// Create/edit — not on Viewer or Dept Manager packs
				permissions: [PERMISSIONS.CONTRACTS.CREATE, PERMISSIONS.CONTRACTS.EDIT],
			},
			{
				name: "Create Contract",
				icon: "/assets/icons/create-contract.png",
				url: "/contracts/create",
				permissions: [PERMISSIONS.CONTRACTS.CREATE],
			},
			{
				name: "Clause Library",
				icon: "/assets/icons/documents.svg",
				url: "/contracts/library",
				permissions: [PERMISSIONS.CLAUSES.VIEW],
			},
			{
				name: "Contract Templates",
				icon: "/assets/icons/documents.svg",
				url: "/contracts/templates",
				permissions: [PERMISSIONS.CONTRACT_TEMPLATES.VIEW],
			},
			{
				name: "RFP Proposals",
				icon: "/assets/icons/proposal-approval.svg",
				url: "/contracts/proposals",
				permissions: [PERMISSIONS.PROPOSALS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Funding & Retention",
				icon: "/assets/icons/dollar-circle.svg",
				url: "/contracts/funding-retention",
				permissions: [PERMISSIONS.FUNDING.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Import obligations",
				icon: "/assets/icons/import-obligations.svg",
				url: "/funding/obligations/import",
				permissions: [PERMISSIONS.FUNDING.MANAGE],
			},
			{
				name: "Funds",
				icon: "/assets/icons/dollar-circle.svg",
				url: "/settings/funds",
				permissions: [PERMISSIONS.FUNDING.MANAGE],
			},
			{
				name: "990 worksheet mapping",
				icon: "/assets/icons/dollar-circle.svg",
				url: "/settings/form-990",
				permissions: [PERMISSIONS.FUNDING.MANAGE],
			},
		],
	},
	{
		header: "Licenses",
		items: [
			{
				name: "All Licenses",
				icon: "/assets/icons/license.svg",
				url: "/licenses",
				// Org-wide list: VIEW_ALL only
				permissions: [PERMISSIONS.LICENSES.VIEW_ALL],
				viewerReadOnly: true,
			},
			{
				name: "Import",
				icon: "/assets/icons/import.svg",
				url: "/licenses/import",
				permissions: [PERMISSIONS.LICENSES.CREATE],
			},
			{
				name: "Department Licenses",
				icon: "/assets/icons/department.svg",
				url: "/licenses/department",
				permissions: [
					PERMISSIONS.LICENSES.VIEW,
					PERMISSIONS.LICENSES.VIEW_DEPARTMENT,
					PERMISSIONS.LICENSES.VIEW_ALL,
				],
				viewerReadOnly: true,
			},
			{
				name: "Proposals & Approvals",
				icon: "/assets/icons/edit.svg",
				url: "/licenses/approvals",
				permissions: [
					PERMISSIONS.LICENSES.EDIT,
					PERMISSIONS.LICENSES.RENEW,
					PERMISSIONS.LICENSES.APPROVE,
				],
				requiresElevated: true,
				viewerReadOnly: true,
			},
		],
	},
	{
		header: "Constituents",
		items: [
			{
				name: "All Constituents",
				icon: "/assets/icons/constituents.svg",
				url: "/constituents",
				permissions: [PERMISSIONS.CONSTITUENTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Import",
				icon: "/assets/icons/import.svg",
				url: "/constituents/import",
				permissions: [PERMISSIONS.CONSTITUENTS.MANAGE],
			},
			{
				name: "Stewardship Queue",
				icon: "/assets/icons/constituents.svg",
				url: "/constituents/stewardship",
				permissions: [PERMISSIONS.CONSTITUENTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Development",
				icon: "/assets/icons/dollar-circle.svg",
				url: "/dashboard/development",
				permissions: [PERMISSIONS.CONSTITUENTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Gifts",
				icon: "/assets/icons/gift.svg",
				url: "/gifts",
				permissions: [PERMISSIONS.GIFTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Import gifts",
				icon: "/assets/icons/import-gifts.svg",
				url: "/gifts/import",
				permissions: [PERMISSIONS.GIFTS.CREATE],
			},
			{
				name: "Campaigns",
				icon: "/assets/icons/megaphone.svg",
				url: "/campaigns",
				permissions: [PERMISSIONS.GIFTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Import campaigns",
				icon: "/assets/icons/import-campaign.svg",
				url: "/campaigns/import",
				permissions: [PERMISSIONS.GIFTS.CREATE],
			},
			{
				name: "Donation page",
				icon: "/assets/icons/dollar-circle.svg",
				url: "/settings/donation-page",
				permissions: [
					PERMISSIONS.DONATIONS.CONFIG_VIEW,
					PERMISSIONS.DONATIONS.CONFIG_EDIT,
				],
				viewerReadOnly: true,
			},
		],
	},
	{
		header: "Volunteers",
		items: [
			{
				name: "Volunteer Shifts",
				icon: "/assets/icons/calendar.svg",
				url: "/volunteers/shifts",
				permissions: [PERMISSIONS.VOLUNTEERS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Import shifts",
				icon: "/assets/icons/import.svg",
				url: "/volunteers/shifts/import",
				permissions: [PERMISSIONS.VOLUNTEERS.MANAGE],
			},
		],
	},
	{
		header: "Audits",
		items: [
			{
				name: "Audit Readiness",
				icon: "/assets/icons/open-book-check.svg",
				url: "/audits/readiness",
				permissions: [PERMISSIONS.AUDIT.VIEW],
				viewerReadOnly: true,
				viewerFullAccess: true,
			},
			{
				name: "Compliance Status",
				icon: "/assets/icons/compliance-status.svg",
				url: "/audits/status",
				permissions: [PERMISSIONS.AUDIT.VIEW],
				viewerReadOnly: true,
				viewerFullAccess: true,
			},
			{
				name: "Audit Logs",
				icon: "/assets/icons/audit-logs.svg",
				url: "/audits/audit",
				permissions: [PERMISSIONS.AUDIT.VIEW],
				viewerReadOnly: true,
				viewerFullAccess: true,
			},
			{
				name: "Uploaded Audits",
				icon: "/assets/icons/open-book-check.svg",
				url: "/audits/uploads",
				permissions: [
					PERMISSIONS.AUDIT.DOCUMENTS_VIEW,
					PERMISSIONS.AUDIT.UPLOAD,
					PERMISSIONS.AUDIT.MANAGE_FINDINGS,
					PERMISSIONS.AUDIT.MANAGE_CAPS,
					PERMISSIONS.AUDIT.DELETE,
				],
				viewerReadOnly: true,
				viewerFullAccess: true,
			},
			{
				name: "Audit Lab",
				icon: "/assets/icons/calendar2.svg",
				url: "/audit-lab",
				permissions: [PERMISSIONS.AUDIT_LAB.VIEW],
			},
		],
	},
	{
		header: "Files",
		items: [
			{
				name: "Uploads",
				icon: "/assets/icons/uploads.svg",
				url: "/uploads",
				// Create — Viewer pack has VIEW only
				permissions: [PERMISSIONS.CONTRACTS.CREATE],
			},
			{
				name: "Documents",
				icon: "/assets/icons/documents.svg",
				url: "/documents",
				permissions: [PERMISSIONS.CONTRACTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Images",
				icon: "/assets/icons/images.svg",
				url: "/images",
				permissions: [PERMISSIONS.CONTRACTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Media",
				icon: "/assets/icons/media.svg",
				url: "/media",
				permissions: [PERMISSIONS.CONTRACTS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Others",
				icon: "/assets/icons/others.svg",
				url: "/others",
				permissions: [PERMISSIONS.CONTRACTS.VIEW],
				viewerReadOnly: true,
			},
		],
	},
	{
		header: "Team",
		items: [
			{
				name: "User Management",
				icon: "/assets/icons/user-management.svg",
				url: "/dashboard/user-management",
				permissions: [PERMISSIONS.USERS.VIEW],
				viewerReadOnly: true,
			},
			{
				name: "Import users",
				icon: "/assets/icons/import-user.svg",
				url: "/dashboard/user-management/import",
				permissions: [PERMISSIONS.USERS.INVITE],
			},
			{
				name: "Assign Tasks",
				icon: "/assets/icons/task.svg",
				url: "/team/tasks",
				permissions: [PERMISSIONS.EVENTS.CREATE, PERMISSIONS.EVENTS.INVITE],
			},
		],
	},
	{
		header: "Reports & Analytics",
		items: [
			{
				name: "Overview",
				icon: "/assets/icons/department.svg",
				url: "/analytics",
				permissions: [
					PERMISSIONS.CONTRACTS.VIEW,
					PERMISSIONS.CALENDAR.VIEW_ALL,
					PERMISSIONS.CALENDAR.VIEW_TEAM,
				],
				viewerReadOnly: true,
			},
			{
				name: "Quick View",
				icon: "/assets/icons/analytics.svg",
				url: "/analytics/quick-view",
				permissions: [
					PERMISSIONS.CONTRACTS.VIEW,
					PERMISSIONS.CALENDAR.VIEW_ALL,
					PERMISSIONS.CALENDAR.VIEW_TEAM,
				],
				viewerReadOnly: true,
			},
			{
				name: "C Suite",
				icon: "/assets/icons/department.svg",
				url: "/analytics/c-suite",
				permissions: [PERMISSIONS.CALENDAR.VIEW_ALL, PERMISSIONS.SETTINGS.VIEW],
				requiresElevated: true,
				viewerReadOnly: true,
			},
		],
	},
	{
		header: "Settings",
		items: [
			{
				name: "My Settings",
				icon: "/assets/icons/settings.svg",
				url: "/settings",
				permissions: [], // Every signed-in user can open their own profile
				group: "You",
			},
			{
				name: "View My Access",
				icon: "/assets/icons/users.svg",
				url: "/settings/permissions",
				permissions: [], // Everyone can view their own permissions
				group: "You",
			},
			{
				name: "Organization Settings",
				icon: "/assets/icons/settings.svg",
				url: "/settings/organization",
				permissions: [PERMISSIONS.SETTINGS.VIEW, PERMISSIONS.SETTINGS.EDIT],
				viewerReadOnly: true,
				group: "Organization",
			},
			{
				name: "Roles & Permissions",
				icon: "/assets/icons/settings.svg",
				url: "/settings/roles",
				permissions: [PERMISSIONS.ROLES.VIEW],
				requiresElevated: true,
				group: "Organization",
			},
			{
				name: "Security",
				icon: "/assets/icons/settings.svg",
				url: "/settings/security",
				permissions: [
					PERMISSIONS.SETTINGS.EDIT,
					PERMISSIONS.SSO.MANAGE,
					PERMISSIONS.ACCESS_REVIEWS.MANAGE,
				],
				requiresElevated: true,
				group: "Organization",
			},
			{
				name: "Billing",
				icon: "/assets/icons/settings.svg",
				url: "/settings/billing",
				permissions: [PERMISSIONS.SETTINGS.BILLING],
				requiresElevated: true,
				group: "Billing",
			},
			{
				name: "Integrations",
				icon: "/assets/icons/settings.svg",
				url: "/settings/billing?tab=integrations",
				permissions: [PERMISSIONS.SETTINGS.INTEGRATIONS],
				requiresElevated: true,
				group: "Billing",
			},
			{
				name: "System Settings",
				icon: "/assets/icons/settings.svg",
				url: "/settings/system",
				// Platform break-glass only (Super Admin); Org Admin pack excludes PLATFORM keys
				permissions: [PERMISSIONS.PLATFORM.SYSTEM_SETTINGS],
				requiresElevated: true,
				group: "Platform",
			},
		],
	},
];

/**
 * Helper function to check if user has permission for navigation item.
 * Uses permission implications (e.g. VIEW_ALL satisfies VIEW_OWN).
 */
export function hasNavigationPermission(
	userPermissions: PermissionKey[],
	item: NavigationItem,
): boolean {
	if (item.permissions.length === 0) return true; // No permission required

	if (item.requireAll) {
		return item.permissions.every((perm) =>
			permissionSatisfied(userPermissions, perm),
		);
	}

	return item.permissions.some((perm) =>
		permissionSatisfied(userPermissions, perm),
	);
}
