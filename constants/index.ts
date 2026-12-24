import {
	BarChart3,
	Bell,
	Calendar,
	Database,
	FileCheck,
	GitBranch,
	Lock,
	Users2,
} from "lucide-react";

export const navItems = [
	{
		name: "Dashboard",
		icon: "/assets/icons/dashboard.svg",
		url: ["/dashboard", "/dashboard/manager", "/dashboard/admin"],
	},
	{
		name: "Documents",
		icon: "/assets/icons/documents.svg",
		url: "/documents",
	},
	{
		name: "Images",
		icon: "/assets/icons/images.svg",
		url: "/images",
	},
	{
		name: "Media",
		icon: "/assets/icons/video.svg",
		url: "/media",
	},
	{
		name: "Others",
		icon: "/assets/icons/others.svg",
		url: "/others",
	},
];

export const actionsDropdownItems = [
	{
		label: "Re-assign",
		icon: "/assets/icons/assign.svg",
		value: "assign",
	},
	{
		label: "Transfer",
		icon: "/assets/icons/assign.svg",
		value: "transfer",
	},
	{
		label: "Details",
		icon: "/assets/icons/info.svg",
		value: "details",
	},
	{
		label: "Download",
		icon: "/assets/icons/download.svg",
		value: "download",
	},
	{
		label: "Rename",
		icon: "/assets/icons/edit.svg",
		value: "rename",
	},
	{
		label: "Review",
		icon: "/assets/icons/review.svg",
		value: "review",
	},
	{
		label: "Negotiate",
		icon: "/assets/icons/review.svg",
		value: "negotiate",
	},
	{
		label: "Share",
		icon: "/assets/icons/share.svg",
		value: "share",
	},
	{
		label: "Send for signature",
		icon: "/assets/icons/contract-status.svg",
		value: "sign",
	},
	{
		label: "Delete",
		icon: "/assets/icons/delete.svg",
		value: "delete",
	},
	{
		label: "Restore",
		icon: "/assets/icons/share.svg",
		value: "restore",
	},
];

export const sortTypes = [
	{
		label: "Date created (newest)",
		value: "$createdAt-desc",
	},
	{
		label: "Created Date (oldest)",
		value: "$createdAt-asc",
	},
	{
		label: "Name (A-Z)",
		value: "name-asc",
	},
	{
		label: "Name (Z-A)",
		value: "name-desc",
	},
	{
		label: "Size (Highest)",
		value: "size-desc",
	},
	{
		label: "Size (Lowest)",
		value: "size-asc",
	},
];

export const features = [
	{
		icon: Database,
		title: "Centralized Document Storage",
		description:
			"Secure cloud-based repository with advanced search, tagging, and version control.",
	},
	{
		icon: Bell,
		title: "Automated Deadline Alerts",
		description:
			"Proactive notifications for renewals, audits, and key compliance milestones.",
	},
	{
		icon: GitBranch,
		title: "Collaboration Tools",
		description:
			"Multi-user review, approval workflows, and real-time collaboration features.",
	},
	{
		icon: BarChart3,
		title: "Reporting & Analytics",
		description:
			"Real-time dashboards for compliance status, risk assessment, and pending actions.",
	},
	{
		icon: Lock,
		title: "Enterprise Security",
		description:
			"Role-based access controls, encryption, and comprehensive audit trails.",
	},
	{
		icon: Calendar,
		title: "Smart Scheduling",
		description:
			"Intelligent calendar integration with automated reminder escalation.",
	},
	{
		icon: FileCheck,
		title: "Compliance Tracking",
		description:
			"Monitor regulatory requirements and maintain certification records.",
	},
	{
		icon: Users2,
		title: "Team Management",
		description:
			"Assign responsibilities, track progress, and manage team workflows.",
	},
];

export const avatarPlaceholderUrl =
	"https://img.freepik.com/free-psd/3d-illustration-person-with-sunglasses_23-2149436188.jpg";

export const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB

// Organizational Hierarchy Types
export type UserDivision =
	| "behavioral-health" // Reports to Operations Department
	| "child-welfare" // Reports to Operations Department
	| "clinic" // Reports to Operations Department
	| "c-suite" // Reports to Executive Department
	| "cfs" // Reports to Operations Department
	| "hr" // Reports to Administration Department
	| "residential" // Reports to Operations Department
	| "support" // Reports to IT Department
	| "help-desk" // Reports to IT Department
	| "accounting" // Reports to Finance Department
	| "sales"
	| "legal"
	| "marketing"
	| "engineering";

export type ContractDepartment =
	| "IT"
	| "Finance"
	| "Administration"
	| "Legal"
	| "Operations"
	| "Sales"
	| "Marketing"
	| "Executive"
	| "Engineering";

// User Division to Parent Department Mapping
export const DIVISION_TO_DEPARTMENT: Record<UserDivision, string> = {
	"behavioral-health": "Operations",
	"child-welfare": "Operations",
	clinic: "Operations",
	"c-suite": "Executive",
	cfs: "Operations",
	hr: "Administration",
	residential: "Operations",
	support: "IT",
	"help-desk": "IT",
	accounting: "Finance",
	sales: "Sales",
	legal: "Legal",
	marketing: "Marketing",
	engineering: "Engineering",
};

// Contract Departments for upload form
export const CONTRACT_DEPARTMENTS: ContractDepartment[] = [
	"IT",
	"Finance",
	"Administration",
	"Legal",
	"Operations",
	"Sales",
	"Marketing",
	"Executive",
	"Engineering",
];

/** Jurisdiction values used on contract upload and scope rules. */
export const CONTRACT_JURISDICTIONS = [
	"Miami-Dade County, FL",
	"Broward County, FL",
	"Palm Beach County, FL",
	"Hillsborough County, FL",
	"Orange County, FL",
	"Duval County, FL",
	"State of Florida courts",
	"Federal courts in Florida",
	"Other",
] as const;

// User Divisions for profile settings
export const USER_DIVISIONS: UserDivision[] = [
	"behavioral-health",
	"child-welfare",
	"clinic",
	"c-suite",
	"cfs",
	"hr",
	"residential",
	"support",
	"help-desk",
	"accounting",
	"sales",
	"legal",
	"marketing",
	"engineering",
];

// Format division name for display
export const formatDivisionName = (division: UserDivision): string => {
	return division
		.split("-")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
};

// Format department name for display
export const formatDepartmentName = (
	department: ContractDepartment,
): string => {
	return department;
};

// Get parent department for a division
export const getParentDepartment = (division: UserDivision): string => {
	return DIVISION_TO_DEPARTMENT[division];
};

/** Resolve department for invite/profile forms (department field or division parent). */
export const resolveInviteDepartment = (
	department?: string,
	division?: string,
): string => {
	const dept = department?.trim();
	if (dept) return dept;
	const div = division?.trim();
	if (div && USER_DIVISIONS.includes(div as UserDivision)) {
		return getParentDepartment(div as UserDivision);
	}
	return "";
};

// Check if division is an operations subdivision
export const isOperationsSubdivision = (division: UserDivision): boolean => {
	return [
		"behavioral-health",
		"child-welfare",
		"clinic",
		"residential",
		"cfs",
	].includes(division);
};
