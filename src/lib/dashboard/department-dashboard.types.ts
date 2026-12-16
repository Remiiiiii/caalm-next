/**
 * Sentinel "division" value meaning "all departments and divisions" — used
 * by org-wide roles (Super Admin, Organization Admin) whose dashboard data
 * isn't scoped to any single division. Never a real division/department
 * value, so it's safe as both a cache key and a `division` field value.
 */
export const ORG_WIDE_SCOPE = "__org_wide__";

export type DepartmentActionPriority = "high" | "medium" | "low";

export type DepartmentActionType =
	| "approval"
	| "contract_expiry"
	| "contract_review"
	| "license"
	| "document";

export interface DepartmentActionItem {
	id: string;
	type: DepartmentActionType;
	title: string;
	dueDate?: string;
	href: string;
	priority: DepartmentActionPriority;
	meta?: string;
}

export interface DepartmentContractAtRisk {
	$id: string;
	contractName: string;
	status: string;
	contractExpiryDate?: string;
	owner?: string;
	amount?: number;
	daysUntilExpiry?: number | null;
	fileId?: string;
}

export interface DepartmentMonitoringDomain {
	label: string;
	needsAttention: number;
	ok: number;
	total: number;
	href: string;
}

export interface DepartmentRecentActivityItem {
	$id: string;
	action: string;
	description: string;
	userName?: string;
	department?: string;
	timestamp: string;
	type: string;
}

export interface DepartmentDashboardStats {
	totalContracts: number;
	expiringSoon: number;
	pendingApprovals: number;
	complianceRate: number | null;
}

export interface DepartmentComplianceBreakdownEntry {
	department: string;
	rate: number;
	compliant: number;
	total: number;
}

export interface DepartmentDashboardData {
	division: string;
	departmentLabel: string;
	stats: DepartmentDashboardStats;
	actionQueue: DepartmentActionItem[];
	contractsAtRisk: DepartmentContractAtRisk[];
	monitoring: {
		contracts: DepartmentMonitoringDomain;
		calendar: DepartmentMonitoringDomain;
		licenses: DepartmentMonitoringDomain;
		documents: DepartmentMonitoringDomain;
	};
	recentActivity: DepartmentRecentActivityItem[];
	contractsForAlerts: Array<{
		$id: string;
		contractName: string;
		contractExpiryDate?: string;
		status?: string;
		amount?: number;
		isExpired?: boolean;
	}>;
}
