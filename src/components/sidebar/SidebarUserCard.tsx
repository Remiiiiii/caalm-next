"use client";

import {
	BookOpen,
	BuildingComplex,
	CircleHelp,
	Columns3Cog,
	CreditCard,
	Key,
	type LucideIcon,
	Mail,
	MessageCircleQuestionMark,
	MoreVertical,
	Puzzle,
	ShieldCogCorner,
	SlidersHorizontal,
	UserKey,
	UserRoundCog,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Fragment, useState } from "react";
import AdjustPlanDialog from "@/components/sidebar/AdjustPlanDialog";
import {
	AppDropdownMenuContent,
	DropdownMenu,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NavigationItem } from "@/constants/navigation-permissions";
import { useBillingSubscription } from "@/hooks/useBillingSubscription";
import { useOrgPlanSummary } from "@/hooks/useOrgPlanSummary";
import { normalizePricingTier } from "@/lib/billing/entitlements";
import { cn } from "@/lib/utils";

type SidebarUserCardProps = {
	name?: string;
	email: string;
	settingsItems: NavigationItem[];
	compact?: boolean;
};

const HELP_LINKS = [
	{ href: "/docs", label: "CAALM Docs", icon: BookOpen },
	{ href: "/help", label: "Get help", icon: MessageCircleQuestionMark },
	{ href: "/contact", label: "Contact Us", icon: Mail },
] as const;

const SETTINGS_ITEM_ICONS: Record<string, LucideIcon> = {
	"My Settings": UserRoundCog,
	"View My Access": Key,
	"Organization Settings": BuildingComplex,
	"Roles & Permissions": UserKey,
	Security: ShieldCogCorner,
	Billing: CreditCard,
	Integrations: Puzzle,
	"System Settings": SlidersHorizontal,
};

/** Same fill as the previous View My Access key.svg */
const MENU_ICON_CLASS = "h-4 w-4 shrink-0 text-[#BAB7B7]";

export default function SidebarUserCard({
	name,
	email,
	settingsItems,
	compact = false,
}: SidebarUserCardProps) {
	const { planName, isTrial, daysRemaining, isLoading, tier } =
		useOrgPlanSummary();
	useBillingSubscription();
	const [planOpen, setPlanOpen] = useState(false);
	const displayName = name?.trim() || "Account";
	const planTier = normalizePricingTier(tier);
	const upgradeLabel =
		planTier === "growth"
			? "Upgrade to Enterprise"
			: planTier === "enterprise"
				? "Adjust plan"
				: "Upgrade to Growth";

	const menu = (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label="Account menu"
					className={cn(
						"inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md text-slate-600 transition-colors duration-200",
						"hover:bg-white/70 hover:text-slate-700",
						"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-blue/40",
						compact ? "h-10 w-10" : "h-7 w-7",
					)}
				>
					<MoreVertical className={compact ? "h-5 w-5" : "h-4 w-4"} />
				</button>
			</DropdownMenuTrigger>
			<AppDropdownMenuContent
				side={compact ? "right" : "top"}
				align={compact ? "end" : "end"}
				className="w-56 overflow-visible"
				contentClassName="px-1 pb-1"
				showCap
			>
				<DropdownMenuLabel className="truncate px-2 py-1.5 text-xs font-normal text-slate-600">
					{email || "No email on file"}
				</DropdownMenuLabel>
				<DropdownMenuItem
					className="mx-1 mb-1 mt-0.5 cursor-pointer justify-center gap-2 rounded-lg border border-slate-300 bg-white/80 px-3 py-2 text-sm font-medium text-slate-700 focus:bg-blue-50"
					onSelect={() => setPlanOpen(true)}
				>
					<Columns3Cog className="h-4 w-4 text-navy-blue" />
					{upgradeLabel}
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				{settingsItems.length > 0 ? (
					<DropdownMenuSub>
						<DropdownMenuSubTrigger className="shad-dropdown-item cursor-pointer gap-2">
							<span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
								<Image
									src="/assets/icons/settings.svg"
									alt=""
									width={14}
									height={14}
									className="h-3.5 w-3.5 object-contain grayscale"
								/>
							</span>
							<span className="text-slate-700">Settings</span>
						</DropdownMenuSubTrigger>
						<DropdownMenuSubContent
							sideOffset={2}
							collisionPadding={16}
							className="relative z-100 min-w-48 max-h-[calc(100dvh-2rem)] overflow-y-auto"
						>
							<div className="glass-card-cap" />
							<div>
								{settingsItems.map((item, index) => {
									if (!item.url) return null;
									const previousGroup = settingsItems[index - 1]?.group;
									const showGroup =
										Boolean(item.group) && item.group !== previousGroup;
									const Icon = SETTINGS_ITEM_ICONS[item.name];
									return (
										<Fragment key={item.url}>
											{showGroup ? (
												<>
													{index > 0 ? <DropdownMenuSeparator /> : null}
													<DropdownMenuLabel className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
														{item.group}
													</DropdownMenuLabel>
												</>
											) : null}
											<DropdownMenuItem asChild>
												<Link
													href={item.url}
													className="cursor-pointer gap-2 px-2 py-1.5 text-sm text-slate-700"
												>
													{Icon ? <Icon className={MENU_ICON_CLASS} /> : null}
													{item.name}
												</Link>
											</DropdownMenuItem>
										</Fragment>
									);
								})}
							</div>
						</DropdownMenuSubContent>
					</DropdownMenuSub>
				) : null}
				<DropdownMenuSub>
					<DropdownMenuSubTrigger className="shad-dropdown-item cursor-pointer gap-2">
						<span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200/70 text-slate-700">
							<CircleHelp className="h-3.5 w-3.5" />
						</span>
						<span className="text-slate-700">Help</span>
					</DropdownMenuSubTrigger>
					<DropdownMenuSubContent
						sideOffset={2}
						collisionPadding={16}
						className="relative z-100 min-w-48 max-h-[calc(100dvh-2rem)] overflow-y-auto"
					>
						<div className="glass-card-cap" />
						<div>
							{HELP_LINKS.map((item) => {
								const Icon = item.icon;
								return (
									<DropdownMenuItem key={item.href} asChild>
										<Link
											href={item.href}
											className="cursor-pointer gap-2 px-2 py-1.5 text-sm text-slate-700"
										>
											<Icon className={MENU_ICON_CLASS} />
											{item.label}
										</Link>
									</DropdownMenuItem>
								);
							})}
						</div>
					</DropdownMenuSubContent>
				</DropdownMenuSub>
			</AppDropdownMenuContent>
		</DropdownMenu>
	);

	return (
		<>
			{compact ? (
				<div className="mt-auto flex justify-center pb-1">{menu}</div>
			) : (
				<div className="sidebar-user-info">
					<div className="min-w-0 w-full">
						<p className="truncate text-xs font-semibold leading-tight text-slate-700">
							{displayName}
						</p>
						<div className="flex items-start gap-1">
							<div className="min-w-0 flex-1">
								{isLoading ? (
									<p className="truncate text-xs leading-tight text-slate-600">
										Loading plan…
									</p>
								) : isTrial && daysRemaining != null ? (
									<>
										<p className="truncate text-xs font-bold leading-tight text-slate-700">
											{planName}
										</p>
										<p className="truncate text-xs leading-tight text-slate-600">
											{daysRemaining} {daysRemaining === 1 ? "day" : "days"}{" "}
											left in trial
										</p>
									</>
								) : (
									<p className="truncate text-xs font-bold leading-tight text-slate-700">
										{planName}
									</p>
								)}
							</div>
							{menu}
						</div>
					</div>
				</div>
			)}
			<AdjustPlanDialog open={planOpen} onOpenChange={setPlanOpen} />
		</>
	);
}
