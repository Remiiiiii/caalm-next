/** Shared icon maps and colors for expanded + collapsed sidebar. */

export const SUBITEM_TEXT_GREY = "#8E8E8E";
/** Fill used by sidebar SVG icons (Uploads, Images, etc.) */
export const NAV_ICON_FILL_GREY = "#BFBFBF";

export const SECTION_ICONS: Record<
	string,
	{ src: string; width: number; height: number }
> = {
	Calendar: { src: "/assets/icons/calendar2.svg", width: 22, height: 22 },
	Contracts: { src: "/assets/icons/contracts.svg", width: 22, height: 22 },
	Licenses: { src: "/assets/icons/license.svg", width: 22, height: 22 },
	Constituents: {
		src: "/assets/icons/constituents-section.svg",
		width: 22,
		height: 22,
	},
	Files: { src: "/assets/icons/folder-section.svg", width: 22, height: 22 },
	Audits: { src: "/assets/icons/audit.svg", width: 22, height: 22 },
	Team: { src: "/assets/icons/team.svg", width: 22, height: 22 },
	"Reports & Analytics": {
		src: "/assets/icons/reports-analytics.svg",
		width: 22,
		height: 22,
	},
	Settings: { src: "/assets/icons/settings.svg", width: 22, height: 22 },
	"My Roles & Permissions": {
		src: "/assets/icons/shield.svg",
		width: 22,
		height: 22,
	},
};

export const ITEM_ICONS: Record<
	string,
	{ src?: string; width: number; height: number; color: string }
> = {
	"All Contracts": {
		src: "/assets/icons/all-contracts.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"My Contracts": {
		src: "/assets/icons/my-contracts.svg",
		width: 20,
		height: 18,
		color: SUBITEM_TEXT_GREY,
	},
	"Government Contracts": {
		src: "/assets/icons/resources.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Proposals & Approvals": {
		src: "/assets/icons/proposal-approval.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Create Contract": {
		src: "/assets/icons/create-contract.png",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Clause Library": {
		src: "/assets/icons/documents.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Contract Templates": {
		width: 22,
		height: 22,
		color: SUBITEM_TEXT_GREY,
	},
	"RFP Proposals": {
		src: "/assets/icons/proposal-approval.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Funding & Retention": {
		src: "/assets/icons/banknote.svg",
		width: 22,
		height: 22,
		color: SUBITEM_TEXT_GREY,
	},
	"Import obligations": {
		src: "/assets/icons/import-obligations.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"All Licenses": {
		src: "/assets/icons/licenses.svg",
		width: 25,
		height: 25,
		color: SUBITEM_TEXT_GREY,
	},
	"All Constituents": {
		src: "/assets/icons/constituents.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Import: {
		src: "/assets/icons/import.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Stewardship Queue": {
		src: "/assets/icons/queue.svg",
		width: 22,
		height: 22,
		color: SUBITEM_TEXT_GREY,
	},
	Development: {
		src: "/assets/icons/development.svg",
		width: 22,
		height: 22,
		color: SUBITEM_TEXT_GREY,
	},
	Gifts: {
		src: "/assets/icons/gift.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Import gifts": {
		src: "/assets/icons/import-gifts.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Campaigns: {
		src: "/assets/icons/megaphone.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Import campaigns": {
		src: "/assets/icons/import-campaign.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Department Licenses": {
		src: "/assets/icons/dept-license.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Uploads: {
		src: "/assets/icons/uploads.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Documents: {
		width: 22,
		height: 22,
		color: SUBITEM_TEXT_GREY,
	},
	Images: {
		src: "/assets/icons/images.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Media: {
		src: "/assets/icons/media.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Others: {
		src: "/assets/icons/others.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Audit Readiness": {
		src: "/assets/icons/open-book-check.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Compliance Status": {
		src: "/assets/icons/compliance-status.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Audit Logs": {
		src: "/assets/icons/audit-logs.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Uploaded Audits": {
		src: "/assets/icons/uploaded-audits.svg",
		width: 18,
		height: 22,
		color: SUBITEM_TEXT_GREY,
	},
	"Audit Lab": {
		src: "/assets/icons/flask.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"User Management": {
		src: "/assets/icons/user-management.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Import users": {
		src: "/assets/icons/import-user.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Role Management": {
		src: "/assets/icons/user-management2.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Calendar View": {
		src: "/assets/icons/calendar3.svg",
		width: 20,
		height: 21,
		color: SUBITEM_TEXT_GREY,
	},
	"Event Check-in": {
		src: "/assets/icons/user-check-in.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Training & Certifications": {
		src: "/assets/icons/training-cert.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Assign Tasks": {
		src: "/assets/icons/task.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Report issue": {
		src: "/assets/icons/info.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Tickets: {
		src: "/assets/icons/file-document.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Overview: {
		src: "/assets/icons/analytics.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Quick View": {
		src: "/assets/icons/analytics.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"C Suite": {
		src: "/assets/icons/analytics.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"C-Suite": {
		src: "/assets/icons/analytics.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"My Settings": {
		src: "/assets/icons/settings.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"System Settings": {
		src: "/assets/icons/settings2.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"Organization Settings": {
		src: "/assets/icons/settings2.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Billing: {
		src: "/assets/icons/settings2.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Integrations: {
		src: "/assets/icons/settings2.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Security: {
		src: "/assets/icons/settings2.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	"View My Access": {
		src: "/assets/icons/key.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
	Logs: {
		src: "/assets/icons/audit-logs.svg",
		width: 20,
		height: 20,
		color: SUBITEM_TEXT_GREY,
	},
};

export const DASHBOARD_ITEM_COLORS: Record<string, string> = {
	"Super Admin": SUBITEM_TEXT_GREY,
	"Organization Admin": "#3b82f6",
	"Department Manager": SUBITEM_TEXT_GREY,
	Viewer: SUBITEM_TEXT_GREY,
	IT: SUBITEM_TEXT_GREY,
	"Content Creator": SUBITEM_TEXT_GREY,
};

export function isNavItemActive(
	pathname: string | null,
	url: string,
	rootException?: string,
): boolean {
	if (!pathname || !url) return false;
	if (pathname === url) return true;
	if (rootException && url === rootException) return false;
	return pathname.startsWith(`${url}/`);
}

export function isSectionActive(
	pathname: string | null,
	urls: string[],
	rootException?: string,
): boolean {
	return urls.some((url) => isNavItemActive(pathname, url, rootException));
}
