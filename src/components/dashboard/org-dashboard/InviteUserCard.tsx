"use client";

import { Link, RefreshCw, Send } from "lucide-react";
import { type Dispatch, type SetStateAction, useMemo } from "react";
import { OrgUnitPicker } from "@/components/settings/OrgUnitPicker";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import Avatar from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MetricStatDotsBackdrop } from "@/components/ui/metric-stat-card";
import {
	SelectItem,
	SelectScrollable,
} from "@/components/ui/select-scrollable";
import { StatCardIcon } from "@/components/ui/stat-card-icon";
import type {
	InviteFormState,
	UninvitedUser,
} from "@/hooks/useOrgInviteManagement";
import { useUsers } from "@/hooks/useUsers";
import { useCtaButtonClass } from "@/lib/ui/use-cta-button-class";
import { cn } from "@/lib/utils";

interface InviteUserCardProps {
	/** Super Admin tier can invite Super Admins; plain org admins can't. */
	tier: "admin" | "executive";
	orgId: string;
	uninvitedUsers: UninvitedUser[];
	inviteForm: InviteFormState;
	setInviteForm: Dispatch<SetStateAction<InviteFormState>>;
	onSubmit: (e: React.FormEvent) => void;
	onRefreshUsers: () => void;
	refreshLoading: boolean;
	loadingInvite: boolean;
}

export function InviteUserCard({
	tier,
	orgId,
	uninvitedUsers,
	inviteForm,
	setInviteForm,
	onSubmit,
	onRefreshUsers,
	refreshLoading,
	loadingInvite,
}: InviteUserCardProps) {
	const cta = useCtaButtonClass();
	const isExecutive = tier === "executive";
	const { users } = useUsers({ orgId, enableRealTime: false });

	const jobTitleOptions = useMemo(() => {
		const titles = new Set<string>();
		for (const user of users) {
			const title = user.jobTitle?.trim();
			if (title) titles.add(title);
		}
		for (const user of uninvitedUsers) {
			const title = user.jobTitle?.trim();
			if (title) titles.add(title);
		}
		const selectedTitle = inviteForm.jobTitle.trim();
		if (selectedTitle) titles.add(selectedTitle);
		return [...titles].sort((a, b) => a.localeCompare(b));
	}, [inviteForm.jobTitle, uninvitedUsers, users]);

	return (
		<Card className="glass-card relative overflow-hidden">
			{!isExecutive && <div className="glass-card-cap" />}
			{isExecutive && <MetricStatDotsBackdrop />}
			<div className="relative z-10 border-b border-slate-200/80 px-5 py-5 sm:px-6">
				<p className="mb-1.5 text-[10.5px] font-medium uppercase tracking-[0.1em] text-navy-blue">
					User management
				</p>
				<h2 className="flex items-center gap-2.5 mt-1 text-xl font-semibold tracking-tight sidebar-gradient-text">
					<StatCardIcon icon={Link} />
					Send Invite Link
				</h2>
				<p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600">
					Grant a new person access to CAALM by selecting their identity and
					access level below.
				</p>
			</div>

			<form onSubmit={onSubmit} className="relative z-10">
				<div className="border-b border-slate-200/80 px-5 py-5 sm:px-6">
					<div className="flex items-start gap-4">
						<div className="min-w-0 flex-[1.2]">
							<p className="mb-4 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
								Recipient
							</p>
							<label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold leading-none text-slate-700">
								Select a user
								<span className="font-bold text-red" aria-hidden>
									*
								</span>
							</label>
							<div className="flex items-end gap-2">
								<div className="min-w-0 flex-1">
									<SelectScrollable
										value={inviteForm.selectedUserId}
										onValueChange={(value) => {
											const selected = uninvitedUsers.find((u) => u.$id === value);
											const directoryTitle = users.find(
												(u) =>
													u.email.toLowerCase() ===
													selected?.email.toLowerCase(),
											)?.jobTitle;
											const nextTitle =
												selected?.jobTitle?.trim() ||
												directoryTitle?.trim() ||
												"";
											setInviteForm((prev) => ({
												...prev,
												selectedUserId: value,
												jobTitle: nextTitle,
											}));
										}}
										placeholder="Choose from directory…"
										className="w-full border-[0.25px] border-slate-200 bg-white text-slate-700 shadow-sm"
									>
										{uninvitedUsers.map((u) => (
											<SelectItem key={u.$id} value={u.$id}>
												<div className="flex items-center gap-3">
													<Avatar name={u.fullName} userId={u.$id} size="sm" />
													<span>
														{u.fullName} ({u.email})
													</span>
												</div>
											</SelectItem>
										))}
									</SelectScrollable>
								</div>
								<Button
									type="button"
									variant="outline"
									onClick={onRefreshUsers}
									disabled={refreshLoading}
									aria-label="Refresh user list"
									title="Refresh user list"
									className="h-10 w-10 shrink-0 border-slate-200 bg-white p-0 text-slate-600 hover:border-navy-blue/30 hover:bg-blue/10 hover:text-navy-blue"
								>
									<RefreshCw
										className={cn("h-4 w-4", refreshLoading && "animate-spin")}
									/>
								</Button>
							</div>
						</div>

						<div
							className="mt-1 w-px shrink-0 self-stretch bg-slate-200"
							aria-hidden
						/>

						<div className="min-w-0 flex-[2.4]">
							<p className="mb-4 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
								Access &amp; permissions
							</p>
							<div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
								<div className="min-w-0">
									<label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold leading-none text-slate-700">
										Role
										<span className="font-bold text-red" aria-hidden>
											*
										</span>
									</label>
									<SelectScrollable
										value={inviteForm.role}
										onValueChange={(value) =>
											setInviteForm((prev) => ({ ...prev, role: value }))
										}
										placeholder="Select role…"
										className="w-full border-[0.25px] border-slate-200 bg-white text-slate-700 shadow-sm"
									>
										{isExecutive && (
											<SelectItem value="Super Admin">Super Admin</SelectItem>
										)}
										<SelectItem value="Organization Admin">
											Organization Admin
										</SelectItem>
										<SelectItem value="Executive">Executive</SelectItem>
										<SelectItem value="Department Manager">
											Department Manager
										</SelectItem>
										<SelectItem value="Viewer">Viewer</SelectItem>
									</SelectScrollable>
								</div>

								<div className="min-w-0" title={inviteForm.jobTitle || undefined}>
									<label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold leading-none text-slate-700">
										Job Title
									</label>
									<SelectScrollable
										value={inviteForm.jobTitle}
										onValueChange={(value) =>
											setInviteForm((prev) => ({ ...prev, jobTitle: value }))
										}
										placeholder="Select job title…"
										className="w-full border-[0.25px] border-slate-200 bg-white text-slate-700 shadow-sm"
									>
										{jobTitleOptions.map((title) => (
											<SelectItem key={title} value={title}>
												{title}
											</SelectItem>
										))}
									</SelectScrollable>
								</div>

								<OrgUnitPicker
									layout="inline"
									departmentRequired
									orgId={orgId}
									divisionOptional
									departmentCode={inviteForm.department}
									divisionCode={inviteForm.division}
									onDepartmentChange={(value) =>
										setInviteForm((prev) => ({
											...prev,
											department: value,
											division: "",
										}))
									}
									onDivisionChange={(value) =>
										setInviteForm((prev) => ({ ...prev, division: value }))
									}
								/>
							</div>
						</div>
					</div>
					<p className="mt-2 text-[11px] text-slate-500">
						User list comes from your connected directory. Job title and division
						are optional.
					</p>
					{uninvitedUsers.length === 0 && (
						<p className="mt-2 text-xs text-slate-500">
							No Auth users are waiting for an invite. Everyone either has a
							role or already has a pending invitation.
						</p>
					)}
				</div>

				<div className="flex flex-col gap-3 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
					<p className="text-[11.5px] leading-relaxed text-slate-600">
						The invite link expires in 7 days.
					</p>
					{isExecutive ? (
						<Button
							type="submit"
							disabled={loadingInvite || uninvitedUsers.length === 0}
							className={`${cta} shrink-0`}
						>
							<PendingActionLabel
								pending={loadingInvite}
								idleIcon={Send}
								idleLabel="Send invite"
								pendingLabel="Sending…"
								iconClassName="h-3.5 w-3.5"
							/>
						</Button>
					) : (
						<Button
							type="submit"
							disabled={loadingInvite || uninvitedUsers.length === 0}
							className="primary-btn shrink-0 gap-2 px-5 text-[13px] font-semibold"
						>
							<PendingActionLabel
								pending={loadingInvite}
								idleIcon={Send}
								idleLabel="Send invite"
								pendingLabel="Sending…"
								iconClassName="h-3.5 w-3.5"
							/>
						</Button>
					)}
				</div>
			</form>
		</Card>
	);
}
