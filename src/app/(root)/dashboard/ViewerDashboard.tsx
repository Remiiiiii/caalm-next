"use client";

import {
	AlertTriangle,
	CheckCircle,
	ClipboardCheck,
	FileSearch,
	FileStack,
	Shield,
	ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import type { Models } from "node-appwrite";
import { DashboardGreeting } from "@/components/dashboard/DashboardGreeting";
import { RiskImpactHeroCard } from "@/components/dashboard/RiskImpactHeroCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	complianceMetricTone,
	complianceNeedReviewCount,
	MetricStatCard,
} from "@/components/ui/metric-stat-card";
import { StatCardSkeleton } from "@/components/ui/skeletons";
import { StatCardIcon } from "@/components/ui/stat-card-icon";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useUnifiedDashboardData } from "@/hooks/useUnifiedDashboardData";

interface ViewerDashboardProps {
	user?:
		| (Models.User<Models.Preferences> & {
				$id: string;
				accountId?: string;
				fullName?: string;
		  })
		| null;
	/** Audit permissions, resolved server-side — gates which links below show at all. */
	canViewAudit: boolean;
	canViewAuditDocuments: boolean;
}

const AUDIT_LINKS: Array<{
	href: string;
	icon: typeof ClipboardCheck;
	title: string;
	description: string;
	requires: "audit" | "auditDocuments";
}> = [
	{
		href: "/audits/status",
		icon: ClipboardCheck,
		title: "Compliance status",
		description:
			"Regulatory filings, contracts, licenses, documents, and governance posture.",
		requires: "audit",
	},
	{
		href: "/audits/readiness",
		icon: ShieldCheck,
		title: "Audit readiness",
		description:
			"Readiness score, evidence map, and fix-next items ahead of an external audit.",
		requires: "audit",
	},
	{
		href: "/audits/audit",
		icon: FileSearch,
		title: "Audit log",
		description: "Searchable log of system and document activity for review.",
		requires: "auditDocuments",
	},
];

/**
 * Restricted view for Viewer accounts — real external/temporary auditors
 * invited to CAALM to review audit and compliance detail, nothing else.
 * Deliberately excludes everything OrgDashboard (tier="executive", used by
 * Super Admin / Executive on this same route) shows: invite management, SLA
 * / portfolio accountability, license tooling, the Daily Briefing trigger
 * (its actions call straight into contract-approval workflows), system
 * health. Executive (role_executive) still gets the full OrgDashboard view —
 * see dashboard/viewer/page.tsx for the role branch.
 */
export default function ViewerDashboard({
	user,
	canViewAudit,
	canViewAuditDocuments,
}: ViewerDashboardProps) {
	const { orgId } = useOrganization();
	const effectiveOrgId = orgId || "default_organization";
	const {
		stats,
		riskImpact,
		isLoading,
		error,
		refresh: refreshUnified,
	} = useUnifiedDashboardData(
		effectiveOrgId,
		user?.$id ?? user?.accountId ?? null,
	);

	const complianceTone = complianceMetricTone(stats.complianceRate);
	const needReview = complianceNeedReviewCount(
		stats.totalContracts,
		stats.complianceRate,
	);

	const visibleLinks = AUDIT_LINKS.filter((link) =>
		link.requires === "audit" ? canViewAudit : canViewAuditDocuments,
	);

	return (
		<div className="space-y-6">
			<DashboardGreeting user={user} />
			<RiskImpactHeroCard
				snapshot={riskImpact}
				isLoading={isLoading}
				error={error ? "Failed to load risk impact" : null}
				onRetry={() => refreshUnified()}
			/>

			<div className="dashboard-grid">
				{isLoading ? (
					[1, 2, 3].map((index) => <StatCardSkeleton key={index} />)
				) : (
					<>
						<MetricStatCard
							title="Total Contracts"
							backdrop="radial"
							value={stats.totalContracts}
							description="Across all departments"
							icon={FileStack}
						/>
						<MetricStatCard
							title="Expiring Soon"
							backdrop="wave"
							value={stats.expiringContracts}
							description="Within 30 days"
							icon={AlertTriangle}
							iconTone={stats.expiringContracts > 0 ? "warning" : "default"}
							valueTone={stats.expiringContracts > 0 ? "warning" : "default"}
						/>
						<MetricStatCard
							title="Compliance Rate"
							backdrop="wave"
							value={stats.complianceRate}
							description={
								needReview != null
									? `${needReview} of ${stats.totalContracts} contracts need review`
									: "Active contracts vs total"
							}
							icon={CheckCircle}
							iconTone={complianceTone}
							valueTone={complianceTone}
						/>
					</>
				)}
			</div>

			{visibleLinks.length > 0 ? (
				<Card className="glass-card">
					<div className="glass-card-cap" />
					<CardHeader className="pb-3">
						<CardTitle className="flex items-center gap-2.5 text-lg font-bold sidebar-gradient-text">
							<StatCardIcon icon={Shield} />
							Audit &amp; compliance
						</CardTitle>
					</CardHeader>
					<CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
						{visibleLinks.map((link) => (
							<Link
								key={link.href}
								href={link.href}
								className="group flex flex-col gap-2 rounded-xl border border-slate-200 bg-white/60 p-4 transition-colors hover:border-navy-blue/30 hover:bg-[#F1F9FF]"
							>
								<link.icon className="h-5 w-5 text-navy-blue" />
								<p className="text-sm font-semibold text-slate-800">
									{link.title}
								</p>
								<p className="text-xs leading-relaxed text-slate-500">
									{link.description}
								</p>
							</Link>
						))}
					</CardContent>
				</Card>
			) : (
				<Card className="glass-card">
					<CardContent className="py-10 text-center text-sm text-slate-500">
						No audit sections are available on your account yet. Ask an admin to
						grant audit access.
					</CardContent>
				</Card>
			)}
		</div>
	);
}
