"use client";

import { Ban, Check, Gift } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PERMISSIONS } from "@/constants/permissions";
import { usePermissions } from "@/hooks/usePermissions";
import {
	giftStatusBadgeClass,
	type Gift as GiftRow,
} from "@/lib/gifts/types";

type EnrichedGift = GiftRow & { designationLabel: string };

export function GiftDetailClient({ giftId }: { giftId: string }) {
	const { permissions } = usePermissions();
	const canCreate = permissions.includes(PERMISSIONS.GIFTS.CREATE);
	const canVoid = permissions.includes(PERMISSIONS.GIFTS.VOID);
	const [gift, setGift] = useState<EnrichedGift | null>(null);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const res = await fetch(`/api/gifts/${giftId}`);
			const data = await res.json();
			setGift(res.ok ? data : null);
		} finally {
			setLoading(false);
		}
	}, [giftId]);

	useEffect(() => {
		void load();
	}, [load]);

	const postGift = async () => {
		setBusy(true);
		try {
			const res = await fetch(`/api/gifts/${giftId}/post`, { method: "POST" });
			if (res.ok) await load();
		} finally {
			setBusy(false);
		}
	};

	const voidGift = async () => {
		setBusy(true);
		try {
			const res = await fetch(`/api/gifts/${giftId}/void`, { method: "POST" });
			if (res.ok) await load();
		} finally {
			setBusy(false);
		}
	};

	if (loading) {
		return <p className="text-sm text-slate-600 px-4">Loading gift…</p>;
	}
	if (!gift) {
		return (
			<p className="text-sm text-slate-600 px-4">
				Gift not found.{" "}
				<Link href="/gifts" className="text-navy-blue hover:underline">
					Back to gifts
				</Link>
			</p>
		);
	}

	return (
		<div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12">
			<div className="flex items-center gap-4 mb-4">
				<h1 className="h1 capitalize sidebar-gradient-text">Gift detail</h1>
			</div>
			<div className="mb-6 flex items-center justify-end gap-3">
				{gift.status === "draft" && canCreate ? (
					<Button
						className="primary-btn px-3 sm:px-4"
						disabled={busy}
						onClick={() => void postGift()}
					>
						<PendingActionLabel
							pending={busy}
							idleIcon={Check}
							idleLabel="Post gift"
							pendingLabel="Posting…"
						/>
					</Button>
				) : null}
				{gift.status === "posted" && canVoid && !gift.voidOfId ? (
					<Button
						className="delete-btn px-3 sm:px-4"
						disabled={busy}
						onClick={() => void voidGift()}
					>
						<PendingActionLabel
							pending={busy}
							idleIcon={Ban}
							idleLabel="Void"
							pendingLabel="Voiding…"
						/>
					</Button>
				) : null}
			</div>
			<Card className="glass-card">
				<div className="glass-card-cap" />
				<CardContent className="p-4 sm:p-6 space-y-4">
					<div className="flex items-center gap-2">
						<Gift className="h-5 w-5 text-navy-blue" />
						<span
							className={`inline-block px-2 py-0.5 text-xs rounded-full border capitalize ${giftStatusBadgeClass(gift.status)}`}
						>
							{gift.status}
						</span>
					</div>
					<dl className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
						<div>
							<dt className="text-slate-500">Receipt #</dt>
							<dd className="text-slate-700 tabular-nums">
								{gift.receiptNumber ?? "Not posted"}
							</dd>
						</div>
						<div>
							<dt className="text-slate-500">Amount</dt>
							<dd className="text-slate-700 tabular-nums">
								{gift.currency}{" "}
								{gift.amount.toLocaleString(undefined, {
									minimumFractionDigits: 2,
								})}
							</dd>
						</div>
						<div>
							<dt className="text-slate-500">Gift date</dt>
							<dd className="text-slate-700">{gift.giftDate.slice(0, 10)}</dd>
						</div>
						<div>
							<dt className="text-slate-500">Method</dt>
							<dd className="text-slate-700 capitalize">{gift.method}</dd>
						</div>
						<div>
							<dt className="text-slate-500">Donor</dt>
							<dd className="text-slate-700">
								{gift.anonymous ? (
									"Anonymous"
								) : (
									<Link
										href={`/constituents/${gift.constituentId}`}
										className="text-navy-blue hover:underline"
									>
										View constituent
									</Link>
								)}
							</dd>
						</div>
						<div>
							<dt className="text-slate-500">Designation</dt>
							<dd className="text-slate-700">
								{gift.designationLabel}{" "}
								<span className="text-slate-500 tabular-nums">
									({gift.fundCode})
								</span>
							</dd>
						</div>
						{gift.contractId ? (
							<div>
								<dt className="text-slate-500">Grant contract</dt>
								<dd className="text-slate-700 tabular-nums">
									{gift.contractId}
								</dd>
							</div>
						) : null}
						{gift.shareSource || gift.shareMedium || gift.shareCampaign ? (
							<div className="md:col-span-2">
								<dt className="text-slate-500">Share attribution</dt>
								<dd className="mt-1 flex flex-wrap gap-2">
									{gift.shareSource ? (
										<span className="inline-block px-2 py-0.5 text-xs rounded-full border bg-blue/10 text-blue border-blue/20">
											Source: {gift.shareSource}
										</span>
									) : null}
									{gift.shareMedium ? (
										<span className="inline-block px-2 py-0.5 text-xs rounded-full border bg-slate-100 text-slate-600 border-slate-200">
											Medium: {gift.shareMedium}
										</span>
									) : null}
									{gift.shareCampaign ? (
										<span className="inline-block px-2 py-0.5 text-xs rounded-full border bg-green/10 text-green border-green/20">
											Tag: {gift.shareCampaign}
										</span>
									) : null}
								</dd>
							</div>
						) : null}
						{gift.campaignId ? (
							<div>
								<dt className="text-slate-500">Fundraising campaign</dt>
								<dd className="text-slate-700">
									<Link
										href={`/campaigns/${gift.campaignId}`}
										className="text-navy-blue hover:underline"
									>
										View campaign
									</Link>
								</dd>
							</div>
						) : null}
					</dl>
				</CardContent>
			</Card>
		</div>
	);
}
