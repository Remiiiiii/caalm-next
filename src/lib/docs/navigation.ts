import type { DocsNavGroup } from "./types";

/**
 * Canonical docs IA — modeled after react.dev (Learn + Reference + Guides),
 * adapted to CAALM’s compliance / ops product surface.
 */
export const DOCS_NAV: DocsNavGroup[] = [
	{
		id: "learn",
		title: "Learn",
		description: "Start here. Get oriented, then get productive.",
		items: [
			{
				title: "Welcome to CAALM Docs",
				slug: "learn/welcome",
				path: "learn/welcome",
				summary: "What this documentation is for and how to use it.",
			},
			{
				title: "What is CAALM?",
				slug: "learn/what-is-caalm",
				path: "learn/what-is-caalm",
				summary: "The job CAALM does for your organization.",
			},
			{
				title: "Quick start",
				slug: "learn/quick-start",
				path: "learn/quick-start",
				summary: "From invite or demo to your first useful action.",
			},
			{
				title: "Your first week",
				slug: "learn/first-week",
				path: "learn/first-week",
				summary: "A practical checklist by role.",
			},
			{
				title: "Try the demo sandbox",
				slug: "learn/demo-sandbox",
				path: "learn/demo-sandbox",
				summary: "Explore safely without affecting production data.",
			},
		],
	},
	{
		id: "concepts",
		title: "Concepts",
		description:
			"How CAALM thinks — the mental models that unlock everything else.",
		items: [
			{
				title: "Mental model",
				slug: "concepts/mental-model",
				path: "concepts/mental-model",
				summary: "Documents, deadlines, ownership, and proof.",
			},
			{
				title: "Roles and home dashboards",
				slug: "concepts/roles-and-dashboards",
				path: "concepts/roles-and-dashboards",
				summary: "What each role sees first, and why.",
			},
			{
				title: "Permissions (not role shortcuts)",
				slug: "concepts/permissions",
				path: "concepts/permissions",
				summary: "How access really works in CAALM.",
			},
			{
				title: "Organizations, departments, and divisions",
				slug: "concepts/org-structure",
				path: "concepts/org-structure",
				summary: "How work is scoped across the org.",
			},
			{
				title: "Lifecycle of a record",
				slug: "concepts/lifecycle",
				path: "concepts/lifecycle",
				summary: "Upload → review → approve → monitor → renew.",
			},
			{
				title: "Notifications and deadlines",
				slug: "concepts/notifications-deadlines",
				path: "concepts/notifications-deadlines",
				summary: "How CAALM keeps renewals from becoming surprises.",
			},
			{
				title: "Desktop, tablet, and phone",
				slug: "concepts/desktop-and-mobile",
				path: "concepts/desktop-and-mobile",
				summary: "What works on a laptop versus a phone.",
			},
			{
				title: "Security and 2FA",
				slug: "concepts/security-2fa",
				path: "concepts/security-2fa",
				summary: "Sessions, two-factor auth, and safe defaults.",
			},
		],
	},
	{
		id: "guides",
		title: "Guides by role",
		description:
			"Step-by-step playbooks for the people who use CAALM every day.",
		items: [
			{
				title: "Super Admin",
				slug: "guides/super-admin",
				path: "guides/super-admin",
				summary:
					"Platform operators and break-glass access — keep this role rare.",
			},
			{
				title: "Organization Admin",
				slug: "guides/organization-admin",
				path: "guides/organization-admin",
				summary:
					"Run the company in CAALM: invites, roles, settings, and day-to-day ops.",
			},
			{
				title: "Department Manager",
				slug: "guides/department-manager",
				path: "guides/department-manager",
				summary: "Own your division’s contracts and licenses.",
			},
			{
				title: "Viewer",
				slug: "guides/viewer",
				path: "guides/viewer",
				summary: "Read, monitor, and escalate without editing.",
			},
			{
				title: "Content Creator",
				slug: "guides/content-creator",
				path: "guides/content-creator",
				summary: "Articles, review queue, connected feeds, and news analytics.",
			},
			{
				title: "IT staff",
				slug: "guides/it-staff",
				path: "guides/it-staff",
				summary: "Operate the IT portal and support the platform.",
			},
		],
	},
	{
		id: "reference",
		title: "Feature reference",
		description: "Deep pages for every major area of the product.",
		items: [
			{
				title: "Dashboards",
				slug: "reference/dashboards",
				path: "reference/dashboards",
				summary: "Home screens, widgets, and what to act on first.",
			},
			{
				title: "Contracts",
				slug: "reference/contracts",
				path: "reference/contracts",
				summary: "Browse, upload, assign, review, and renew contracts.",
			},
			{
				title: "Negotiate contracts",
				slug: "reference/negotiate",
				path: "reference/negotiate",
				summary:
					"Comment, redline, invite counterparties, and send drafts for review.",
			},
			{
				title: "Clause Library",
				slug: "reference/clause-library",
				path: "reference/clause-library",
				summary: "Store and version standard contract wording.",
			},
			{
				title: "Contract templates",
				slug: "reference/contract-templates",
				path: "reference/contract-templates",
				summary: "Assemble published clauses into a reusable recipe.",
			},
			{
				title: "Funding and retention",
				slug: "reference/funding-retention",
				path: "reference/funding-retention",
				summary: "Protect live dollars and track new funding pursuits.",
			},
			{
				title: "Licenses",
				slug: "reference/licenses",
				path: "reference/licenses",
				summary: "Track credentials and renewals that keep you legal.",
			},
			{
				title: "Approvals and proposals",
				slug: "reference/approvals",
				path: "reference/approvals",
				summary: "Queues, decision flows, and separation of duties.",
			},
			{
				title: "E-signature (CAALM Execute)",
				slug: "reference/e-signature",
				path: "reference/e-signature",
				summary:
					"Send approved contracts and licenses for electronic signature and activate when complete.",
			},
			{
				title: "Calendar",
				slug: "reference/calendar",
				path: "reference/calendar",
				summary:
					"Events, shared calendars, pinned Quick Notes, and deadline visibility.",
			},
			{
				title: "Quick Notes",
				slug: "reference/quick-notes",
				path: "reference/quick-notes",
				summary:
					"Dashboard sticky notes and optional pins on the calendar month view.",
			},
			{
				title: "Mail (Gmail and Outlook)",
				slug: "reference/mail",
				path: "reference/mail",
				summary:
					"Connect Gmail or Microsoft 365 Mail and use the header envelope panel.",
			},
			{
				title: "Files library",
				slug: "reference/files",
				path: "reference/files",
				summary: "Uploads, documents, images, media, and sharing.",
			},
			{
				title: "Audits and compliance",
				slug: "reference/audits",
				path: "reference/audits",
				summary: "Compliance status, KRIs, and audit logs.",
			},
			{
				title: "Audit readiness",
				slug: "reference/audit-readiness",
				path: "reference/audit-readiness",
				summary:
					"Scores, snapshots, AI prep, packet preview, and PDF export for review readiness.",
			},
			{
				title: "Analytics and reports",
				slug: "reference/analytics",
				path: "reference/analytics",
				summary:
					"Overview, quick view, C-suite, division views, and Risk averted.",
			},
			{
				title: "Company news",
				slug: "reference/company-news",
				path: "reference/company-news",
				summary:
					"Reader feed, acknowledgments, feeds, and the Content Creator workspace.",
			},
			{
				title: "Notifications",
				slug: "reference/notifications",
				path: "reference/notifications",
				summary: "In-app center, email/SMS, and preference controls.",
			},
			{
				title: "Search",
				slug: "reference/search",
				path: "reference/search",
				summary: "Find records across the protected app.",
			},
			{
				title: "CAALM Assistant",
				slug: "reference/assistant",
				path: "reference/assistant",
				summary:
					"Ask CAALM — search, explain, and propose actions under your permissions.",
			},
			{
				title: "Team and user management",
				slug: "reference/team",
				path: "reference/team",
				summary:
					"Invite users, reporting graph, assignment graph, and assign tasks.",
			},
			{
				title: "Settings and profile",
				slug: "reference/settings",
				path: "reference/settings",
				summary: "Personal settings, 2FA, and View My Access.",
			},
			{
				title: "Organization settings",
				slug: "reference/organization-settings",
				path: "reference/organization-settings",
				summary:
					"Profile, limits, org structure, and cost centers at /settings/organization.",
			},
			{
				title: "Billing and integrations",
				slug: "reference/billing-integrations",
				path: "reference/billing-integrations",
				summary: "Plans, usage, Gmail, Microsoft 365, and API keys.",
			},
			{
				title: "SAM.gov government contracts",
				slug: "reference/sam-gov",
				path: "reference/sam-gov",
				summary: "Search federal opportunities from CAALM.",
			},
			{
				title: "RFP proposals",
				slug: "reference/rfp-proposals",
				path: "reference/rfp-proposals",
				summary:
					"Shred a solicitation, certify the matrix, draft, and export a bid package.",
			},
			{
				title: "IT portal",
				slug: "reference/it-portal",
				path: "reference/it-portal",
				summary:
					"Monitoring, security, CI/CD, load incidents, and platform operations.",
			},
			{
				title: "Permissions catalog",
				slug: "reference/permissions-catalog",
				path: "reference/permissions-catalog",
				summary: "Every permission key, in plain language.",
			},
		],
	},
	{
		id: "nonprofit",
		title: "Nonprofit & fundraising",
		description:
			"Donor CRM, gifts, public donation page, volunteers, fund/990 settings, and nonprofit-focused overviews.",
		items: [
			{
				title: "CAALM for nonprofits",
				slug: "reference/caalm-for-nonprofits",
				path: "reference/caalm-for-nonprofits",
				summary:
					"Brochure-style overview: AI, compliance, contract capture, and fundraising on one platform.",
			},
			{
				title: "Constituents (donor CRM)",
				slug: "reference/constituents",
				path: "reference/constituents",
				summary:
					"People file, import, stewardship, consent, and Intelligence scores.",
			},
			{
				title: "Gifts and campaigns",
				slug: "reference/gifts-and-campaigns",
				path: "reference/gifts-and-campaigns",
				summary: "Gift register, campaigns, and the development dashboard.",
			},
			{
				title: "Public donation page",
				slug: "reference/donation-page",
				path: "reference/donation-page",
				summary:
					"Configure /give, publish amounts, share with attribution, Stripe → gifts.",
			},
			{
				title: "Volunteers",
				slug: "reference/volunteers",
				path: "reference/volunteers",
				summary: "Shifts and hour logging on constituent profiles.",
			},
			{
				title: "Nonprofit finance settings",
				slug: "reference/nonprofit-finance-settings",
				path: "reference/nonprofit-finance-settings",
				summary:
					"Restricted funds and 990 worksheet mapping — not payroll or e-file.",
			},
		],
	},
	{
		id: "admin",
		title: "Admin playbooks",
		description: "Setup and governance tasks for people who run CAALM.",
		items: [
			{
				title: "Stand up a new organization",
				slug: "admin/standup",
				path: "admin/standup",
				summary: "The first 10 things after you get keys to the kingdom.",
			},
			{
				title: "Invite and onboard users",
				slug: "admin/invite-onboard",
				path: "admin/invite-onboard",
				summary: "Invites, roles, divisions, and first-login success.",
			},
			{
				title: "Design a permission model",
				slug: "admin/permission-model",
				path: "admin/permission-model",
				summary: "Assign permissions without painting yourself into a corner.",
			},
			{
				title: "Require and recover 2FA",
				slug: "admin/require-2fa",
				path: "admin/require-2fa",
				summary: "Org policy, setup, and unlock paths.",
			},
			{
				title: "Configure billing and plans",
				slug: "admin/billing",
				path: "admin/billing",
				summary: "Tiers, invoices, and usage meters.",
			},
			{
				title: "Connect Outlook and integrations",
				slug: "admin/integrations",
				path: "admin/integrations",
				summary: "Gmail, Microsoft 365 Mail/Calendar, and org API keys.",
			},
			{
				title: "HubSpot and Salesforce CRM origin",
				slug: "admin/crm-integrations",
				path: "admin/crm-integrations",
				summary:
					"Connect HubSpot, request Salesforce, pipeline stages, and CRM troubleshooting.",
			},
		],
	},
	{
		id: "runbooks",
		title: "Runbooks",
		description:
			"How operational runbooks work in CAALM — and where IT keeps the live ones.",
		items: [
			{
				title: "What are runbooks?",
				slug: "runbooks/overview",
				path: "runbooks/overview",
				summary: "Action guides for production problems, not product manuals.",
			},
			{
				title: "Using the IT Runbooks CMS",
				slug: "runbooks/using-the-cms",
				path: "runbooks/using-the-cms",
				summary:
					"Find, open, create, and update live runbooks in the IT portal.",
			},
			{
				title: "Writing a good runbook",
				slug: "runbooks/writing",
				path: "runbooks/writing",
				summary:
					"Symptoms, steps, verification, and escalation that work at 2 a.m.",
			},
			{
				title: "Integrations",
				slug: "runbooks/integrations",
				path: "runbooks/integrations",
				summary: "How PagerDuty, Opsgenie, and monitoring hooks attach later.",
			},
			{
				title: "Admin setup",
				slug: "runbooks/admin-setup",
				path: "runbooks/admin-setup",
				summary:
					"Permissions, Appwrite collection, and first published runbooks.",
			},
		],
	},
	{
		id: "ask-caalm",
		title: "Ask CAALM",
		description: "Troubleshoot the assistant built into your workspace.",
		items: [
			{
				title: "Troubleshoot Ask CAALM",
				slug: "ask-caalm/troubleshooting",
				path: "ask-caalm/troubleshooting",
				summary: "Start here when the assistant isn’t behaving as expected.",
			},
			{
				title: "Ask CAALM shows an error message",
				slug: "ask-caalm/error-messages",
				path: "ask-caalm/error-messages",
				summary: "What each error means and what to try next.",
			},
			{
				title: "Wrong or misleading answers",
				slug: "ask-caalm/wrong-answers",
				path: "ask-caalm/wrong-answers",
				summary:
					"Why answers can be wrong, how to check them, and how to report one.",
			},
			{
				title: "A task or event wasn’t created",
				slug: "ask-caalm/missing-actions",
				path: "ask-caalm/missing-actions",
				summary: "Nothing is created until you press Confirm.",
			},
			{
				title: "Ask CAALM can’t find a record",
				slug: "ask-caalm/cant-find-records",
				path: "ask-caalm/cant-find-records",
				summary: "It can only see what your role and permissions allow.",
			},
			{
				title: "Ask CAALM forgot earlier messages",
				slug: "ask-caalm/forgets-context",
				path: "ask-caalm/forgets-context",
				summary: "It reads the most recent part of a conversation.",
			},
			{
				title: "Report a bad answer",
				slug: "ask-caalm/report-bad-answer",
				path: "ask-caalm/report-bad-answer",
				summary: "Thumbs-down, pick what went wrong, and add a note.",
			},
		],
	},
	{
		id: "troubleshooting",
		title: "Troubleshooting",
		description: "When something looks wrong — start here.",
		items: [
			{
				title: "Help vs Engineering tickets",
				slug: "troubleshooting/help-vs-engineering-tickets",
				path: "troubleshooting/help-vs-engineering-tickets",
				summary:
					"Lane choice, CAALM close vs GitHub agent, and when to escalate.",
			},
			{
				title: "A page or table won't load",
				slug: "troubleshooting/page-wont-load",
				path: "troubleshooting/page-wont-load",
				summary:
					"Retry, copy the INC- reference, and how IT sees the auto-filed incident.",
			},
			{
				title: "I can’t sign in",
				slug: "troubleshooting/cant-sign-in",
				path: "troubleshooting/cant-sign-in",
				summary: "Session, password, invite, and 2FA issues.",
			},
			{
				title: "I can’t see a contract or license",
				slug: "troubleshooting/missing-records",
				path: "troubleshooting/missing-records",
				summary: "Scope, permissions, and filters that hide work.",
			},
			{
				title: "Permission denied / locked items",
				slug: "troubleshooting/permission-denied",
				path: "troubleshooting/permission-denied",
				summary: "What locks mean and who can unlock them.",
			},
			{
				title: "Missed renewal or quiet notifications",
				slug: "troubleshooting/missed-renewals",
				path: "troubleshooting/missed-renewals",
				summary: "Fix the alert path before the next deadline.",
			},
			{
				title: "2FA locked out",
				slug: "troubleshooting/2fa-lockout",
				path: "troubleshooting/2fa-lockout",
				summary: "Recover access without weakening security.",
			},
			{
				title: "Demo vs production differences",
				slug: "troubleshooting/demo-vs-production",
				path: "troubleshooting/demo-vs-production",
				summary: "Why the sandbox behaves differently.",
			},
			{
				title: "HubSpot or Salesforce not connecting",
				slug: "troubleshooting/crm-origin",
				path: "admin/crm-integrations",
				summary:
					"OAuth, pipeline stage, drafts, webhooks, and Salesforce setup request.",
			},
		],
	},
];

export function flattenDocsNav() {
	return DOCS_NAV.flatMap((group) =>
		group.items.map((item) => ({
			...item,
			section: group.id,
			sectionTitle: group.title,
		})),
	);
}

export function getDocsNavItem(slug: string) {
	return flattenDocsNav().find((item) => item.slug === slug) ?? null;
}
