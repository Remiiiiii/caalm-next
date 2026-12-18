"use client";

import type { ReactNode } from "react";
import {
	DashboardGreeting,
	type DashboardGreetingUser,
} from "@/components/dashboard/DashboardGreeting";
import { DailyBriefTrigger } from "@/components/dashboard/daily-brief/DailyBriefTrigger";
import { RiskImpactHeroCard } from "@/components/dashboard/RiskImpactHeroCard";
import type { RiskImpactSnapshot } from "@/lib/dashboard/risk-impact.types";

interface OrgDashboardTopSectionProps {
	user?: DashboardGreetingUser | null;
	/** Right-side greeting actions — each tier supplies its own (weather launcher, dev/demo toggles, etc.). */
	greetingActions?: ReactNode;
	riskImpact: RiskImpactSnapshot | null;
	isLoading?: boolean;
	error?: Error | unknown;
	onRetry?: () => void;
}

/**
 * The part of an org-level dashboard every tier must render identically:
 * greeting, the Daily Briefing trigger, and the risk-impact hero card.
 * Kept as one component so a future addition here can't be added to one
 * tier and silently skipped on another (see TODO 14.1 follow-up).
 */
export function OrgDashboardTopSection({
	user,
	greetingActions,
	riskImpact,
	isLoading,
	error,
	onRetry,
}: OrgDashboardTopSectionProps) {
	return (
		<>
			<DashboardGreeting user={user} actions={greetingActions} />
			<DailyBriefTrigger division={user?.division ?? undefined} />
			<RiskImpactHeroCard
				snapshot={riskImpact}
				isLoading={isLoading}
				error={error}
				onRetry={onRetry}
			/>
		</>
	);
}
