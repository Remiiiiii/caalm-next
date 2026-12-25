"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
	Activity,
	AlertCircle,
	AlertTriangle,
	BarChart3,
	CalendarDays,
	CheckCircle,
	ClipboardCheck,
	ClipboardList,
	Clock,
	Database,
	FileStack,
	FileText,
	Pencil,
	Server,
	Settings,
	Shield,
	SquareArrowOutUpRight,
	TrendingUp,
	Users,
	Wifi,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Models } from "node-appwrite";
import { useEffect, useRef, useState } from "react";
import CountUp from "react-countup";
import useSWR from "swr";
import CompanyNewsFeed from "@/components/CompanyNewsFeed";
import ContractExpiryAlertsWidget from "@/components/ContractExpiryAlertsWidget";
import ContractStatusPieChart from "@/components/ContractStatusPieChart";
import type { Contract } from "@/components/contract-expiry-alerts/types";
import ContractExpiryModal from "@/components/contract-expiry-modal/ContractExpiryModal";
import DepartmentPerformanceWidget from "@/components/DepartmentPerformanceWidget";
import { InviteUserCard } from "@/components/dashboard/org-dashboard/InviteUserCard";
import { OrgDashboardTopSection } from "@/components/dashboard/org-dashboard/OrgDashboardTopSection";
import { PendingInvitationsCard } from "@/components/dashboard/PendingInvitationsCard";
import type { PendingInvitationRow } from "@/components/dashboard/pending-invitations-types";
import {
	type RecentFileItem,
	RecentFilesUploadedCard,
} from "@/components/dashboard/RecentFilesList";
import { WeatherBriefingLauncher } from "@/components/dashboard-briefing/WeatherBriefingLauncher";
import LicenseExpiryAlertsWidget from "@/components/LicenseExpiryAlertsWidget";
import LicenseStatusPieChart from "@/components/LicenseStatusPieChart";
import { LoadError } from "@/components/LoadError";
import {
	fadeLeft,
	fadeRight,
	fadeUp,
	scaleIn,
	softRise,
	staggerContainer,
	viewportOnce,
} from "@/components/landing/motion";
import QuickNotesWidget from "@/components/QuickNotesWidget";
import RecentActivity from "@/components/RecentActivity";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
	complianceMetricTone,
	complianceNeedReviewCount,
	MetricFlatSparkline,
	MetricProgressRing,
	MetricReviewLink,
	MetricSegmentBar,
	MetricStatCard,
	MetricStatDotsBackdrop,
	parseMetricPercent,
	useInViewReady,
} from "@/components/ui/metric-stat-card";
import { StatCardSkeleton } from "@/components/ui/skeletons";
import { StatCardIcon } from "@/components/ui/stat-card-icon";
import { Switch } from "@/components/ui/switch";
import { WidgetCarousel } from "@/components/ui/widget-carousel";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { useAdminStats } from "@/hooks/useAdminStats";
import { useCombinedExpiryModal } from "@/hooks/useCombinedExpiryModal";
import { useDashboardWidgetBundle } from "@/hooks/useDashboardWidgetBundle";
import { useOrgInviteManagement } from "@/hooks/useOrgInviteManagement";
import { useUnifiedDashboardData } from "@/hooks/useUnifiedDashboardData";
import { useUpdateExpiredOnce } from "@/hooks/useUpdateExpiredOnce";
import { isDemoMode } from "@/lib/config/demo-mode";
import {
	EXPIRY_ALERT_MODAL_PREF_EVENT,
	isExpiryAlertModalEnabled,
	setExpiryAlertModalEnabled,
} from "@/lib/expiry/expiry-alert-pref";
import { useCtaButtonClass } from "@/lib/ui/use-cta-button-class";
import { cn } from "@/lib/utils";
import type { UIFileDoc } from "@/types/files";

/** One org-level dashboard tier per 4 routes: admin/organizationadmin render
 * "admin"; superadmin/viewer render "executive". Both share the same user shape
 * and the same top section, invite flow and recent-activity/files sections —
 * see OrgDashboardTopSection / InviteUserCard / useOrgInviteManagement for the
 * pieces that must never diverge between the two again (that divergence is
 * exactly what caused the Daily Briefing trigger to go missing from Executive).
 */
export type OrgDashboardUser =
	| (Models.User<Models.Preferences> & {
			$id: string;
			accountId?: string;
			fullName?: string;
			role?: string;
			division?: string;
			department?: string;
			departmentLabel?: string;
	  })
	| null
	| undefined;

interface OrgDashboardProps {
	user?: OrgDashboardUser;
	tier: "admin" | "executive";
}

export default function OrgDashboard({ user, tier }: OrgDashboardProps) {
	return tier === "executive" ? (
		<ExecutiveBody user={user} />
	) : (
		<AdminBody user={user} />
	);
}

const CalendarView = dynamic(() => import("@/components/CalendarView"), {
	ssr: false,
	loading: () => (
		<div className="flex min-h-[280px] items-center justify-center">
			<span className="text-sm text-slate-500">Loading calendar…</span>
		</div>
	),
});

// ---------------------------------------------------------------------------
// Admin tier — organization admins. System health/monitoring is their extra
// section; they don't get the SLA accountability or license-expiry tooling
// that is executive-tier only below.
// ---------------------------------------------------------------------------

function AdminBody({ user }: { user: OrgDashboardUser }) {
	const { stats, isLoading, error, refresh } = useAdminStats({
		enableRealTime: true,
		pollingInterval: 30000,
	});

	const { orgId } = useOrganization();
	const effectiveOrgId = orgId || "default_organization";
	const {
		stats: unifiedStats,
		files,
		invitations,
		contracts,
		riskImpact,
		recentActivities,
		isLoading: unifiedLoading,
		error: unifiedError,
		refresh: refreshUnified,
		prependInvitation,
		removeInvitation,
	} = useUnifiedDashboardData(
		orgId || "default_organization",
		user?.$id ?? user?.accountId ?? null,
	);

	useUpdateExpiredOnce();
	const { bundle, isLoading: bundleLoading } = useDashboardWidgetBundle({
		enabled: true,
		newsLimit: 5,
		userId: user?.$id ?? user?.accountId ?? null,
	});
	const carouselReady = !unifiedLoading;
	const adminComplianceTone = complianceMetricTone(unifiedStats.complianceRate);
	const adminNeedReview = complianceNeedReviewCount(
		unifiedStats.totalContracts,
		unifiedStats.complianceRate,
	);

	const { toast } = useToast();

	const {
		uninvitedUsers,
		inviteForm,
		setInviteForm,
		loadingInvite,
		refreshLoading,
		addingInvitations,
		handleRefreshUsers,
		handleInviteSubmit,
		revokeInvitation,
		executeResendInvitation,
		executeDeleteInvitation,
	} = useOrgInviteManagement({
		orgId: effectiveOrgId,
		invitedByLabel: "Admin",
		userId: user?.$id ?? user?.accountId ?? null,
		unifiedLoading,
		prependInvitation,
		removeInvitation,
		refreshUnified,
	});

	const getSystemHealthColor = (health: string) => {
		switch (health) {
			case "good":
				return "text-green-600 bg-green-100";
			case "warning":
				return "text-yellow-600 bg-yellow-100";
			case "critical":
				return "text-red-600 bg-red-100";
			default:
				return "text-gray-600 bg-gray-100";
		}
	};

	const getSystemHealthIcon = (health: string) => {
		switch (health) {
			case "good":
				return <CheckCircle className="h-8 w-8 text-green-600" />;
			case "warning":
				return <AlertTriangle className="h-8 w-8 text-yellow-600" />;
			case "critical":
				return <AlertTriangle className="h-8 w-8 text-red-600" />;
			default:
				return <Settings className="h-8 w-8 text-gray-600" />;
		}
	};

	if (error) {
		return (
			<div className="space-y-6">
				<LoadError
					scale="page"
					title="We couldn't load the admin dashboard"
					description="Something went wrong on our side. Your data hasn't changed."
					elementKey="admin-dashboard"
					error={{ requestPath: "/api/admin/stats" }}
					onRetry={() => refresh()}
				/>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			<OrgDashboardTopSection
				user={user}
				greetingActions={<WeatherBriefingLauncher />}
				riskImpact={riskImpact}
				isLoading={unifiedLoading}
				error={unifiedError ? "Failed to load risk impact" : null}
				onRetry={() => refreshUnified()}
			/>

			{/* Widget Carousel */}
			<Card className="glass-card">
				<div className="glass-card-cap" />
				<CardContent className="p-3 sm:p-4 lg:p-6">
					<WidgetCarousel ariaLabel="Admin dashboard widgets">
						{carouselReady ? (
							<>
								<DepartmentPerformanceWidget
									data={bundle ? (bundle.performance ?? null) : undefined}
								/>
								<ContractExpiryAlertsWidget
									maxVisible={2}
									showSettings={false}
									compact={true}
									contracts={(contracts as Contract[]) || []}
									syncExpiredOnMount={false}
								/>
								<ContractStatusPieChart
									contracts={contracts as UIFileDoc[] | undefined}
								/>
								<CompanyNewsFeed
									items={bundle?.newsItems}
									total={bundle?.newsTotal}
									viewer={bundle?.newsViewer}
									parentLoading={bundleLoading}
								/>
								{user ? (
									<QuickNotesWidget
										user={user as any}
										initialNotes={bundle?.notes}
									/>
								) : null}
							</>
						) : (
							Array.from({ length: 5 }, (_, index) => (
								<StatCardSkeleton key={`widget-skel-${index}`} />
							))
						)}
					</WidgetCarousel>
				</CardContent>
			</Card>

			{/* Header Stats */}
			<div className="dashboard-grid">
				{isLoading || unifiedLoading ? (
					[1, 2, 3, 4].map((index) => <StatCardSkeleton key={index} />)
				) : (
					<>
						<MetricStatCard
							title="Total Contracts"
							backdrop="radial"
							value={unifiedStats.totalContracts}
							description="Across all departments"
							icon={FileStack}
						/>
						<MetricStatCard
							title="Expiring Soon"
							backdrop="wave"
							value={unifiedStats.expiringContracts}
							description="Within 30 days"
							icon={AlertTriangle}
							iconTone={
								unifiedStats.expiringContracts > 0 ? "warning" : "default"
							}
							dynamicIcon={
								unifiedStats.expiringContracts > 0 ? Clock : undefined
							}
							dynamicTone="warning"
							valueTone={
								unifiedStats.expiringContracts > 0 ? "warning" : "default"
							}
						/>
						<MetricStatCard
							title="Active users"
							backdrop="radial"
							value={unifiedStats.activeUsers}
							description="Active accounts in this organization"
							icon={Users}
						/>
						<MetricStatCard
							title="Compliance Rate"
							backdrop="wave"
							value={unifiedStats.complianceRate}
							description={
								adminNeedReview != null
									? `${adminNeedReview} of ${unifiedStats.totalContracts} contracts need review`
									: "Active contracts vs total"
							}
							icon={CheckCircle}
							iconTone={adminComplianceTone}
							dynamicIcon={
								adminComplianceTone === "danger" ? AlertCircle : CheckCircle
							}
							dynamicTone={adminComplianceTone}
							valueTone={adminComplianceTone}
						/>
					</>
				)}
			</div>

			{/* Main Content Grid */}
			<div className="space-y-6">
				<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						{/* System Status */}
						<Card className="glass-card">
							<div className="glass-card-cap" />
							<CardHeader className="pb-3">
								<CardTitle className="text-sm font-bold sidebar-gradient-text">
									System Status
								</CardTitle>
							</CardHeader>
							<CardContent className="pt-0">
								{isLoading ? (
									<div className="animate-pulse bg-gray-200 h-16 rounded"></div>
								) : (
									<div className="space-y-2">
										<div className="flex items-center justify-between">
											{getSystemHealthIcon(stats.systemHealth)}
											<span
												className={`px-2 py-1 rounded-full text-xs ${getSystemHealthColor(
													stats.systemHealth,
												)}`}
											>
												{stats.systemHealth.toUpperCase()}
											</span>
										</div>
										<p className="text-xs text-slate-dark">
											Overall system performance
										</p>
										<div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
											<div className="text-center p-2 bg-blue-50 border border-blue-200 rounded">
												<p className="text-xs text-blue-600 font-medium">
													UPTIME
												</p>
												<p className="text-sm font-bold text-blue-800">99.9%</p>
											</div>
											<div className="text-center p-2 bg-green-50 border border-green-200 rounded">
												<p className="text-xs text-green-600 font-medium">
													RESPONSE
												</p>
												<p className="text-sm font-bold text-green-800">
													120ms
												</p>
											</div>
										</div>
									</div>
								)}
							</CardContent>
						</Card>

						{/* Activity Overview */}
						<Card className="glass-card">
							<div className="glass-card-cap" />
							<CardHeader className="pb-3">
								<CardTitle className="flex items-center text-sm font-bold sidebar-gradient-text">
									<Activity className="h-4 w-4 mr-2" />
									Activity Overview
								</CardTitle>
							</CardHeader>
							<CardContent className="pt-0">
								{isLoading ? (
									<div className="space-y-2">
										<div className="animate-pulse bg-gray-200 h-8 rounded"></div>
										<div className="animate-pulse bg-gray-200 h-8 rounded"></div>
									</div>
								) : (
									<div className="space-y-2">
										<div className="flex items-center justify-between p-2 bg-blue-50 border border-blue-200 rounded-lg">
											<div className="flex items-center space-x-2">
												<Activity className="h-4 w-4 text-blue-600" />
												<div>
													<p className="text-xs font-medium text-blue-800">
														Total Activities
													</p>
												</div>
											</div>
											<p className="text-lg font-bold text-navy">
												{stats.totalActivities}
											</p>
										</div>

										<div className="flex items-center justify-between p-2 bg-green-50 border border-green-200 rounded-lg">
											<div className="flex items-center space-x-2">
												<TrendingUp className="h-4 w-4 text-green-600" />
												<div>
													<p className="text-xs font-medium text-green-800">
														Recent Activities
													</p>
												</div>
											</div>
											<p className="text-lg font-bold text-navy">
												{stats.recentActivities}
											</p>
										</div>
									</div>
								)}
							</CardContent>
						</Card>
					</div>

					{/* System Alerts */}
					<Card className="bg-white/30 backdrop-blur border border-white/40 shadow-lg">
						<CardHeader className="pb-3">
							<CardTitle className="flex items-center text-lg font-bold text-center sidebar-gradient-text">
								<AlertTriangle className="h-5 w-5 mr-2" />
								System Alerts
							</CardTitle>
						</CardHeader>
						<CardContent className="pt-0">
							<div className="space-y-2">
								{stats.pendingUsers > 0 && (
									<div className="flex items-start space-x-2 p-2 bg-yellow-50 border border-yellow-200 rounded-lg">
										<div>
											<p className="text-xs font-medium text-yellow-800">
												{stats.pendingUsers} pending approval
											</p>
										</div>
									</div>
								)}

								{stats.systemHealth === "good" && stats.pendingUsers === 0 && (
									<div className="flex items-start space-x-2 p-2 bg-green-50 border border-green-200 rounded-lg">
										<CheckCircle className="h-4 w-4 text-green-600 mt-0.5" />
										<div>
											<p className="text-xs font-medium text-green-800">
												All systems operational
											</p>
											<p className="text-[10px] text-green-600">
												No issues detected
											</p>
										</div>
									</div>
								)}
							</div>
						</CardContent>
					</Card>
				</div>

				<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
					{user && (
						<Card className="glass-card min-w-0">
							<div className="glass-card-cap" />
							<CardHeader className="mb-1 border-b border-slate-200/80 pb-4">
								<CardTitle className="flex items-center gap-2.5 text-lg font-bold sidebar-gradient-text">
									<StatCardIcon icon={CalendarDays} />
									Calendar
								</CardTitle>
							</CardHeader>
							<CardContent className="min-w-0 overflow-hidden px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
								<CalendarView
									user={user as any}
									onEventCreate={() =>
										toast({
											title: "Success",
											description: "Event created successfully!",
										})
									}
								/>
							</CardContent>
						</Card>
					)}

					<div className="space-y-6">
						{/* System Monitoring */}
						<Card className="glass-card">
							<div className="glass-card-cap" />
							<CardHeader className="pb-3">
								<CardTitle className="flex items-center text-lg font-bold text-center sidebar-gradient-text">
									<Server className="h-5 w-5 mr-2" />
									System Monitoring
								</CardTitle>
							</CardHeader>
							<CardContent className="pt-0">
								<div className="space-y-3">
									<div className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg">
										<div className="flex items-center space-x-3">
											<Database className="h-5 w-5 text-blue-600" />
											<div>
												<p className="text-sm font-medium text-blue-800">
													Database
												</p>
												<p className="text-xs text-blue-600">
													Connection healthy
												</p>
											</div>
										</div>
										<CheckCircle className="h-4 w-4 text-green-600" />
									</div>

									<div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-lg">
										<div className="flex items-center space-x-3">
											<Wifi className="h-5 w-5 text-green-600" />
											<div>
												<p className="text-sm font-medium text-green-800">
													API Status
												</p>
												<p className="text-xs text-green-600">
													All endpoints active
												</p>
											</div>
										</div>
										<CheckCircle className="h-4 w-4 text-green-600" />
									</div>

									<div className="flex items-center justify-between p-3 bg-gray-50 border border-gray-200 rounded-lg">
										<div className="flex items-center space-x-3">
											<Server className="h-5 w-5 text-gray-600" />
											<div>
												<p className="text-sm font-medium text-gray-800">
													Server Load
												</p>
												<p className="text-xs text-gray-600">
													Normal (45% CPU)
												</p>
											</div>
										</div>
										<CheckCircle className="h-4 w-4 text-green-600" />
									</div>
								</div>
							</CardContent>
						</Card>

						{/* Quick Actions */}
						<Card className="glass-card">
							<div className="glass-card-cap" />
							<CardHeader className="pb-3">
								<CardTitle className="flex items-center text-lg font-bold text-center sidebar-gradient-text">
									<Settings className="h-5 w-5 mr-2" />
									Quick Actions
								</CardTitle>
							</CardHeader>
							<CardContent className="pt-0">
								<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
									<Button
										variant="outline"
										className="justify-start bg-white/30 backdrop-blur border border-white/40 text-slate-700 hover:bg-white/40 h-12"
									>
										<Users className="h-4 w-4 mr-2" />
										Users
									</Button>
									<Button
										variant="outline"
										className="justify-start bg-white/30 backdrop-blur border border-white/40 text-slate-700 hover:bg-white/40 h-12"
									>
										<Shield className="h-4 w-4 mr-2" />
										Security
									</Button>
									<Button
										variant="outline"
										className="justify-start bg-white/30 backdrop-blur border border-white/40 text-slate-700 hover:bg-white/40 h-12"
									>
										<Activity className="h-4 w-4 mr-2" />
										Logs
									</Button>
									<Button
										variant="outline"
										className="justify-start bg-white/30 backdrop-blur border border-white/40 text-slate-700 hover:bg-white/40 h-12"
									>
										<TrendingUp className="h-4 w-4 mr-2" />
										Reports
									</Button>
								</div>
							</CardContent>
						</Card>
					</div>
				</div>

				<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
					<RecentFilesUploadedCard
						className="bg-white/30 backdrop-blur border border-white/40 shadow-lg"
						showCap={false}
						files={files as RecentFileItem[]}
						isLoading={unifiedLoading}
						limit={10}
					/>

					<RecentActivity
						activities={recentActivities as never}
						parentLoading={unifiedLoading}
					/>
				</div>
			</div>

			<InviteUserCard
				tier="admin"
				orgId={effectiveOrgId}
				uninvitedUsers={uninvitedUsers}
				inviteForm={inviteForm}
				setInviteForm={setInviteForm}
				onSubmit={handleInviteSubmit}
				onRefreshUsers={handleRefreshUsers}
				refreshLoading={refreshLoading}
				loadingInvite={loadingInvite}
			/>

			<PendingInvitationsCard
				invitations={(invitations as PendingInvitationRow[]) ?? []}
				isLoading={unifiedLoading}
				addingTokens={addingInvitations}
				onResend={executeResendInvitation}
				onRevoke={revokeInvitation}
				onDelete={executeDeleteInvitation}
				variant="admin"
			/>
		</div>
	);
}

// ---------------------------------------------------------------------------
// Executive tier — superadmin + viewer. SLA/portfolio accountability and the
// full contract/license expiry-modal experience are their extra section;
// they don't get the admin-only system-health panel above.
// ---------------------------------------------------------------------------

const slaMetricsFetcher = async (url: string) => {
	const res = await fetch(url, { credentials: "include" });
	if (!res.ok) throw new Error("Failed to fetch portfolio accountability");
	return res.json() as Promise<{
		success?: boolean;
		metrics?: {
			velocity?: {
				sla?: {
					openItems: number;
					atRisk: number;
					breached: number;
					avgStepHours: number | null;
					breachRate: number;
				};
			};
			accountability?: {
				pending: number;
				overduePending: number;
			};
			expiration?: {
				unintentionalRate: number;
			};
		};
	}>;
};

function ExecutiveBody({ user }: { user: OrgDashboardUser }) {
	const cta = useCtaButtonClass();
	const { toast } = useToast();
	const { orgId } = useOrganization();
	const reduceMotion = useReducedMotion();
	const effectiveOrgId = orgId || "default_organization";
	const reveal = reduceMotion
		? undefined
		: {
				initial: "hidden" as const,
				whileInView: "visible" as const,
				viewport: viewportOnce,
			};
	const revealSolo = (variants: typeof fadeUp) =>
		reduceMotion ? undefined : { ...reveal, variants };
	const revealStagger = reduceMotion
		? undefined
		: { ...reveal, variants: staggerContainer };
	const revealItem = (variants: typeof fadeUp) =>
		reduceMotion ? undefined : { variants };

	const {
		stats: dashboardStats,
		files,
		invitations,
		contracts: unifiedContracts,
		riskImpact,
		dashboardLicenses,
		recentActivities,
		isLoading: unifiedLoading,
		refresh: refreshUnified,
		prependInvitation,
		removeInvitation,
	} = useUnifiedDashboardData(
		orgId || "default_organization",
		user?.$id ?? user?.accountId ?? null,
	);

	const contractsFromApi = (unifiedContracts || []) as UIFileDoc[];
	useUpdateExpiredOnce();
	const { bundle, isLoading: bundleLoading } = useDashboardWidgetBundle({
		enabled: true,
		newsLimit: 5,
		userId: user?.$id ?? user?.accountId ?? null,
	});
	const carouselReady = !unifiedLoading;

	const {
		uninvitedUsers,
		inviteForm,
		setInviteForm,
		loadingInvite,
		refreshLoading,
		addingInvitations,
		handleRefreshUsers,
		handleInviteSubmit,
		revokeInvitation,
		executeResendInvitation,
		executeDeleteInvitation,
	} = useOrgInviteManagement({
		orgId: effectiveOrgId,
		invitedByLabel: "Executive",
		userId: user?.$id ?? user?.accountId ?? null,
		unifiedLoading,
		prependInvitation,
		removeInvitation,
		refreshUnified,
	});

	const slaMetricsUrl = orgId
		? `/api/analytics/portfolio-accountability?orgId=${encodeURIComponent(orgId)}&period=30d`
		: "/api/analytics/portfolio-accountability?period=30d";
	const { data: slaMetricsRes } = useSWR(slaMetricsUrl, slaMetricsFetcher, {
		revalidateOnFocus: false,
		dedupingInterval: 120000,
	});
	const slaMetrics = slaMetricsRes?.metrics?.velocity?.sla;
	const accountability = slaMetricsRes?.metrics?.accountability;
	const expiration = slaMetricsRes?.metrics?.expiration;

	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const hasPendingExpiryResume = Boolean(
		searchParams?.get("expiryEntity") && searchParams?.get("expiryId"),
	);

	const {
		itemsToShow,
		isModalOpen,
		closeModal,
		parkModal,
		parkedSession,
		resumeIndex,
		resumeParkedSession,
		triggerDemoTestModal,
		openForEntityId,
		markItemDismissed,
		refreshLicenses,
		shouldPlaySpeech,
	} = useCombinedExpiryModal(contractsFromApi || [], {
		suppressAutoOpen: hasPendingExpiryResume,
	});
	const showDevExpiryTest = process.env.NODE_ENV === "development";
	const showDemoExpiryTest = isDemoMode();
	const [expiryAlertModalOn, setExpiryAlertModalOn] = useState(true);
	useEffect(() => {
		const syncPref = () => setExpiryAlertModalOn(isExpiryAlertModalEnabled());
		syncPref();
		window.addEventListener(EXPIRY_ALERT_MODAL_PREF_EVENT, syncPref);
		window.addEventListener("storage", syncPref);
		return () => {
			window.removeEventListener(EXPIRY_ALERT_MODAL_PREF_EVENT, syncPref);
			window.removeEventListener("storage", syncPref);
		};
	}, []);

	const handledExpiryDeepLinkRef = useRef<string | null>(null);
	useEffect(() => {
		const entity = searchParams?.get("expiryEntity");
		const id = searchParams?.get("expiryId");
		if ((entity !== "contract" && entity !== "license") || !id) {
			handledExpiryDeepLinkRef.current = null;
			return;
		}
		if (entity === "contract" && !contractsFromApi?.length) return;

		const key = `${entity}:${id}`;
		if (handledExpiryDeepLinkRef.current === key) return;

		const opened = openForEntityId(entity, id);
		if (opened || entity === "license") {
			handledExpiryDeepLinkRef.current = key;
			const next = new URLSearchParams(searchParams?.toString() ?? "");
			next.delete("expiryEntity");
			next.delete("expiryId");
			const qs = next.toString();
			const home = pathname || "/dashboard";
			router.replace(qs ? `${home}?${qs}` : home, { scroll: false });
		}
	}, [searchParams, contractsFromApi, openForEntityId, router, pathname]);

	const handleContractStatusChange = () => {
		refreshUnified();
		void refreshLicenses();
	};

	const executiveComplianceTone = complianceMetricTone(
		dashboardStats.complianceRate,
	);
	const executiveNeedReview = complianceNeedReviewCount(
		dashboardStats.totalContracts,
		dashboardStats.complianceRate,
	);
	const expiringSoonCount = dashboardStats.expiringContracts ?? 0;
	const totalContracts = dashboardStats.totalContracts ?? 0;
	const statusBreakdown = dashboardStats.statusBreakdown ?? {
		active: 0,
		draft: 0,
		expired: 0,
	};
	const userComposition = dashboardStats.userComposition ?? {
		superAdmin: 0,
		orgAdmin: 0,
		deptManager: 0,
		unassigned: 0,
		inactive: 0,
		addedThisMonth: 0,
	};
	const compliancePct = parseMetricPercent(dashboardStats.complianceRate) ?? 0;
	const usersAddedThisMonth = userComposition.addedThisMonth;
	const { ref: statsInViewRef, ready: statsInView } = useInViewReady(
		unifiedLoading
			? "stats-loading"
			: `stats-${totalContracts}-${expiringSoonCount}-${dashboardStats.activeUsers ?? 0}-${compliancePct}`,
	);

	const slaStatCards = [
		{
			title: "Open approvals",
			value: slaMetrics?.openItems?.toString() ?? "—",
			hint: "Live steps only; expired docs excluded",
		},
		{
			title: "SLA breached",
			value: slaMetrics?.breached?.toString() ?? "—",
			hint:
				slaMetrics?.breachRate != null
					? `${slaMetrics.breachRate}% of open steps`
					: "Past the due time",
		},
		{
			title: "Need explanation",
			value: accountability?.pending?.toString() ?? "—",
			hint:
				accountability?.overduePending != null
					? `${accountability.overduePending} overdue attestations`
					: "Expiration attestations pending",
		},
		{
			title: "Unintentional expirations",
			value:
				expiration?.unintentionalRate != null
					? `${expiration.unintentionalRate}%`
					: "—",
			hint: "Last 30 days; intentional pre-declarations excluded",
		},
	];

	return (
		<div className="relative">
			<ContractExpiryModal
				items={itemsToShow}
				isOpen={isModalOpen}
				onClose={closeModal}
				onStatusChange={handleContractStatusChange}
				onItemDismissed={markItemDismissed}
				onParkSession={parkModal}
				initialIndex={resumeIndex}
				shouldPlaySpeech={shouldPlaySpeech}
			/>
			{parkedSession && !isModalOpen && (
				<button
					type="button"
					onClick={resumeParkedSession}
					className="fixed bottom-6 right-6 z-50 inline-flex cursor-pointer items-center gap-2 rounded-full border border-navy-blue/20 bg-white px-4 py-2.5 text-sm font-semibold text-navy-blue shadow-lg transition-colors hover:bg-[#F1F9FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-blue/40"
				>
					Resume expiry alerts
					<span className="rounded-full bg-navy-blue/10 px-2 py-0.5 text-xs tabular-nums">
						{parkedSession.count}
					</span>
				</button>
			)}
			<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12">
				<motion.div {...revealSolo(softRise)}>
					<OrgDashboardTopSection
						user={user}
						greetingActions={
							<div className="flex items-start gap-3">
								<div className="flex flex-col items-end gap-2">
									{showDevExpiryTest ? (
										<div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-3 py-1.5">
											<Label
												htmlFor="expiry-alert-modal-switch"
												className="cursor-pointer text-xs font-medium text-slate-600"
											>
												Expiry alerts
											</Label>
											<Switch
												id="expiry-alert-modal-switch"
												checked={expiryAlertModalOn}
												onCheckedChange={(checked) => {
													setExpiryAlertModalOn(checked);
													setExpiryAlertModalEnabled(checked);
												}}
												aria-label="Turn expiry alert modal on or off"
											/>
										</div>
									) : null}
									{showDemoExpiryTest && (
										<Button
											onClick={triggerDemoTestModal}
											variant="outline"
											size="sm"
											className={cn(
												"h-9 gap-2 border border-dashed border-blue/40 bg-blue/10",
												"px-3 text-xs font-medium text-blue hover:bg-blue/15 hover:border-blue/50",
											)}
										>
											<span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-blue">
												Demo
											</span>
											<Pencil className="h-3.5 w-3.5" />
											Test expiry modal
										</Button>
									)}
									<WeatherBriefingLauncher
										location="Miami"
										latitude={25.7617}
										longitude={-80.1918}
									/>
								</div>
							</div>
						}
						riskImpact={riskImpact}
						isLoading={unifiedLoading}
						error={null}
						onRetry={() => refreshUnified()}
					/>
				</motion.div>
				{/* Stats Grid */}
				<motion.div
					{...revealStagger}
					ref={statsInViewRef}
					className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6"
				>
					{unifiedLoading ? (
						[1, 2, 3, 4].map((index) => (
							<motion.div key={index} {...revealItem(scaleIn)}>
								<StatCardSkeleton />
							</motion.div>
						))
					) : (
						<>
							<motion.div {...revealItem(scaleIn)}>
								<MetricStatCard
									title="Total Contracts"
									backdrop="radial"
									value={
										reduceMotion ? (
											totalContracts
										) : !statsInView ? (
											0
										) : (
											<CountUp
												key={`contracts-${totalContracts}`}
												end={totalContracts}
												duration={1.2}
												preserveValue
											/>
										)
									}
									description="Across all departments"
									icon={FileText}
									footer={
										<MetricSegmentBar
											segments={[
												{
													key: "active",
													label: "Active",
													count: statusBreakdown.active,
													colorClass: "bg-green",
													textClass: "text-green",
												},
												{
													key: "draft",
													label: "Draft",
													count: statusBreakdown.draft,
													colorClass: "bg-orange",
													textClass: "text-orange",
												},
												{
													key: "expired",
													label: "Expired",
													count: statusBreakdown.expired,
													colorClass: "bg-slate-300",
													textClass: "text-slate-500",
												},
											]}
										/>
									}
								/>
							</motion.div>
							<motion.div {...revealItem(scaleIn)}>
								<MetricStatCard
									title="Expiring Soon"
									backdrop="wave"
									value={
										reduceMotion ? (
											expiringSoonCount
										) : !statsInView ? (
											0
										) : (
											<CountUp
												key={`expiring-${expiringSoonCount}`}
												end={expiringSoonCount}
												duration={1.2}
												preserveValue
											/>
										)
									}
									description="Within 30 days"
									icon={AlertTriangle}
									iconTone={expiringSoonCount > 0 ? "warning" : "default"}
									dynamicIcon={expiringSoonCount > 0 ? Clock : undefined}
									dynamicTone="warning"
									valueTone={expiringSoonCount > 0 ? "warning" : "default"}
									footer={
										expiringSoonCount === 0 ? (
											<div className="space-y-2">
												<MetricFlatSparkline tone="success" />
												<p className="text-[11px] leading-snug text-slate-500">
													{totalContracts} contract
													{totalContracts === 1 ? "" : "s"} monitored — none
													approaching expiry
												</p>
											</div>
										) : (
											<p className="text-[11px] leading-snug text-orange">
												{expiringSoonCount} of {totalContracts} contract
												{totalContracts === 1 ? "" : "s"} within 30 days
											</p>
										)
									}
								/>
							</motion.div>
							<motion.div {...revealItem(scaleIn)}>
								<MetricStatCard
									title="Active users"
									backdrop="radial"
									value={
										reduceMotion ? (
											(dashboardStats.activeUsers ?? 0)
										) : !statsInView ? (
											0
										) : (
											<CountUp
												key={`users-${dashboardStats.activeUsers ?? 0}`}
												end={dashboardStats.activeUsers ?? 0}
												duration={1.2}
												preserveValue
											/>
										)
									}
									description={
										usersAddedThisMonth > 0
											? `Active accounts in this organization · +${usersAddedThisMonth} this month`
											: "Active accounts in this organization"
									}
									icon={Users}
									headerHref="/dashboard/user-management"
									headerHrefLabel="Open user management"
									headerHrefIcon={SquareArrowOutUpRight}
									footer={
										<MetricSegmentBar
											legendMuted
											segments={[
												{
													key: "super",
													label: "Super Admin",
													count: userComposition.superAdmin,
													colorClass: "bg-navy-blue",
													textClass: "text-slate-500",
												},
												{
													key: "org",
													label: "Org Admin",
													count: userComposition.orgAdmin,
													colorClass: "bg-[#078FAB]",
													textClass: "text-slate-500",
												},
												{
													key: "dept",
													label: "Dept Manager",
													count: userComposition.deptManager,
													colorClass: "bg-blue",
													textClass: "text-slate-500",
												},
												...(userComposition.unassigned > 0
													? [
															{
																key: "unassigned",
																label: "Unassigned",
																count: userComposition.unassigned,
																colorClass: "bg-light-200",
																textClass: "text-slate-500",
															},
														]
													: []),
												{
													key: "inactive",
													label: "Inactive",
													count: userComposition.inactive,
													colorClass: "bg-orange",
													textClass: "text-slate-500",
												},
											]}
										/>
									}
								/>
							</motion.div>
							<motion.div {...revealItem(scaleIn)}>
								<MetricStatCard
									title="Compliance Rate"
									backdrop="wave"
									value={
										reduceMotion ? (
											dashboardStats.complianceRate || "0%"
										) : !statsInView ? (
											"0%"
										) : (
											<>
												<CountUp
													key={`compliance-${compliancePct}`}
													end={compliancePct}
													duration={1.2}
													preserveValue
												/>
												%
											</>
										)
									}
									description={
										executiveNeedReview != null
											? `${executiveNeedReview} of ${totalContracts} contracts need review`
											: "Active contracts vs total"
									}
									icon={
										executiveComplianceTone === "danger"
											? ClipboardCheck
											: CheckCircle
									}
									iconTone={executiveComplianceTone}
									titleTone={
										executiveComplianceTone === "danger" ? "danger" : "default"
									}
									borderTone={
										executiveComplianceTone === "danger" ? "danger" : "default"
									}
									dynamicIcon={
										executiveComplianceTone === "danger"
											? AlertCircle
											: CheckCircle
									}
									dynamicTone={executiveComplianceTone}
									valueTone={executiveComplianceTone}
									interactive={executiveComplianceTone === "danger"}
									onClick={
										executiveComplianceTone === "danger"
											? () => router.push("/contracts")
											: undefined
									}
									footer={
										<div className="space-y-2.5">
											<div className="flex items-center gap-3">
												<MetricProgressRing
													percent={compliancePct}
													tone={executiveComplianceTone}
												/>
												<p
													className={cn(
														"text-[11px] leading-snug",
														executiveComplianceTone === "danger"
															? "text-red"
															: "text-slate-500",
													)}
												>
													{executiveComplianceTone === "danger"
														? "Most contracts are past their last compliance check."
														: "Share of contracts marked up to date."}
												</p>
											</div>
											{executiveComplianceTone === "danger" ? (
												<MetricReviewLink href="/contracts">
													Review flagged contracts
												</MetricReviewLink>
											) : null}
										</div>
									}
								/>
							</motion.div>
						</>
					)}
				</motion.div>

				<motion.div {...revealSolo(fadeUp)}>
					<Card className="glass-card mb-6 overflow-visible">
						<div className="glass-card-cap" />
						<CardContent className="relative p-3 sm:p-4 lg:p-6">
							<WidgetCarousel ariaLabel="Executive dashboard widgets">
								{carouselReady ? (
									<>
										<DepartmentPerformanceWidget
											data={bundle ? (bundle.performance ?? null) : undefined}
										/>
										<ContractExpiryAlertsWidget
											maxVisible={2}
											showSettings={false}
											compact={true}
											contracts={contractsFromApi}
											syncExpiredOnMount={false}
											alarmEnabled={!isModalOpen}
										/>
										<LicenseExpiryAlertsWidget
											maxVisible={2}
											showSettings={false}
											compact={true}
											licenses={dashboardLicenses}
											syncExpiredOnMount={false}
											alarmEnabled={!isModalOpen}
										/>
										<ContractStatusPieChart contracts={contractsFromApi} />
										<LicenseStatusPieChart licenses={dashboardLicenses} />
										<CompanyNewsFeed
											items={bundle?.newsItems}
											total={bundle?.newsTotal}
											viewer={bundle?.newsViewer}
											parentLoading={bundleLoading}
										/>
										<QuickNotesWidget
											user={user ?? undefined}
											initialNotes={bundle?.notes}
										/>
									</>
								) : (
									Array.from({ length: 7 }, (_, index) => (
										<StatCardSkeleton key={`widget-skel-${index}`} />
									))
								)}
							</WidgetCarousel>
						</CardContent>
					</Card>
				</motion.div>

				<div className="relative z-10 py-8">
					<div className="space-y-6">
						<motion.div
							{...revealStagger}
							className="grid items-stretch gap-6 lg:grid-cols-6"
						>
							<motion.div {...revealItem(fadeLeft)} className="lg:col-span-3">
								<RecentActivity
									limit={10}
									activities={recentActivities as never}
									parentLoading={unifiedLoading}
								/>
							</motion.div>

							<motion.div
								{...revealItem(fadeRight)}
								className="flex h-full min-h-0 min-w-0 lg:col-span-3"
							>
								<Card className="glass-card relative flex h-full min-h-0 min-w-0 w-full flex-col overflow-hidden">
									<div className="glass-card-cap" />
									<MetricStatDotsBackdrop />
									<CardHeader className="relative z-10 mb-1 border-b border-slate-200/80 pb-4">
										<CardTitle className="flex items-center gap-2.5 text-lg font-bold sidebar-gradient-text">
											<StatCardIcon icon={CalendarDays} />
											Calendar
										</CardTitle>
									</CardHeader>
									<CardContent className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden px-3 pb-3 pt-2 sm:px-4 sm:pb-4 md:px-6 md:pb-6">
										<CalendarView
											user={user}
											onEventClick={(event) => {
												console.log("Event clicked:", event);
											}}
											onDateSelect={(date) => {
												console.log("Date selected:", date);
											}}
											onEventCreate={(event) => {
												console.log("New event created:", event);
												toast({
													title: "Success",
													description: `Event "${event.title}" created successfully!`,
												});
											}}
										/>
									</CardContent>
								</Card>
							</motion.div>
						</motion.div>

						<motion.div
							{...revealStagger}
							className="grid lg:grid-cols-2 gap-6"
						>
							<motion.div {...revealItem(fadeLeft)}>
								<RecentFilesUploadedCard
									className="glass-card h-full"
									files={files as RecentFileItem[]}
									isLoading={unifiedLoading}
									limit={10}
								/>
							</motion.div>

							<motion.div {...revealItem(fadeRight)}>
								<Card className="glass-card relative flex h-full flex-col overflow-hidden">
									<div className="glass-card-cap" />
									<MetricStatDotsBackdrop />
									<CardHeader className="relative z-10 mb-4 border-b border-slate-200/80 pb-4">
										<CardTitle className="flex items-center gap-2.5 text-lg font-bold sidebar-gradient-text">
											<StatCardIcon icon={Clock} />
											Approvals & Expirations
										</CardTitle>
									</CardHeader>
									<CardContent className="relative z-10 flex flex-1 flex-col">
										<div className="flex flex-1 flex-col gap-3">
											{slaStatCards.map((stat) => (
												<div
													key={stat.title}
													className="bg-white/20 backdrop-blur-md border border-white/30 rounded-lg p-3 shadow-sm"
												>
													<div className="flex items-center justify-between gap-3">
														<div>
															<p className="text-sm font-medium text-slate-700">
																{stat.title}
															</p>
															<p className="text-xs text-slate-500 mt-0.5">
																{stat.hint}
															</p>
														</div>
														<p className="text-lg text-slate-700 tabular-nums">
															{stat.value}
														</p>
													</div>
												</div>
											))}
											<div className="mt-auto flex items-center justify-end gap-3">
												<Button asChild className={`${cta} flex-1`}>
													<Link href="/analytics?tab=portfolio">
														<BarChart3 className="h-4 w-4" />
														Open portfolio analytics
													</Link>
												</Button>
												<Button asChild className={`${cta} flex-1`}>
													<Link href="/contracts/approvals">
														<ClipboardList className="h-4 w-4" />
														Open approvals
													</Link>
												</Button>
											</div>
										</div>
									</CardContent>
								</Card>
							</motion.div>
						</motion.div>

						<motion.div {...revealStagger} className="space-y-6">
							<motion.div {...revealItem(fadeUp)}>
								<InviteUserCard
									tier="executive"
									orgId={effectiveOrgId}
									uninvitedUsers={uninvitedUsers}
									inviteForm={inviteForm}
									setInviteForm={setInviteForm}
									onSubmit={handleInviteSubmit}
									onRefreshUsers={handleRefreshUsers}
									refreshLoading={refreshLoading}
									loadingInvite={loadingInvite}
								/>
							</motion.div>

							<motion.div {...revealItem(softRise)}>
								<PendingInvitationsCard
									invitations={(invitations as PendingInvitationRow[]) ?? []}
									isLoading={unifiedLoading}
									addingTokens={addingInvitations}
									onResend={executeResendInvitation}
									onRevoke={revokeInvitation}
									onDelete={executeDeleteInvitation}
									variant="executive"
								/>
							</motion.div>
						</motion.div>
					</div>
				</div>
			</div>
		</div>
	);
}
