"use client";

import { ArrowLeft, ExternalLink, Key, PanelRightClose, Save } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
	EvidenceRequirementTagger,
	type EvidenceTaggerHandle,
} from "@/components/audits/readiness/EvidenceRequirementTagger";
import LicenseDetailView from "@/components/licenses/LicenseDetailView";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { getLicenseDocumentUrl } from "@/lib/licenses/licensesListUtils";
import type { License } from "@/types/licenses";

const DocumentViewer = dynamic(() => import("@/components/DocumentViewer"), {
	ssr: false,
	loading: () => null,
});

type LicenseDetailsPageProps = {
	licenseId: string;
};

export default function LicenseDetailsPage({
	licenseId,
}: LicenseDetailsPageProps) {
	const router = useRouter();
	const searchParams = useSearchParams();
	const fromAlert = searchParams?.get("fromAlert");
	const { toast } = useToast();
	const [license, setLicense] = useState<License | null>(null);
	const [notFound, setNotFound] = useState(false);
	const [tagsDirty, setTagsDirty] = useState(false);
	const [savingTags, setSavingTags] = useState(false);
	const [fullViewerOpen, setFullViewerOpen] = useState(false);
	const taggerRef = useRef<EvidenceTaggerHandle>(null);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const response = await fetch(`/api/licenses/${licenseId}`);
				if (!response.ok) throw new Error("Failed to load license");
				const json = await response.json();
				if (!cancelled) setLicense(json?.data?.license ?? null);
			} catch {
				if (!cancelled) setNotFound(true);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [licenseId]);

	if (notFound) {
		return (
			<div className="flex h-full items-center justify-center text-sm text-slate-500">
				This license could not be found.
			</div>
		);
	}

	if (!license) {
		return (
			<div className="flex h-full items-center justify-center">
				<LoadingSpinner size="md" />
			</div>
		);
	}

	const documentUrl = getLicenseDocumentUrl(license);
	const backLabel = fromAlert ? "Back to alert" : "Back to licenses";
	const onBack = fromAlert
		? () =>
				router.push(
					`/dashboard?expiryEntity=license&expiryId=${licenseId}`,
				)
		: () => router.push("/licenses");

	const saveEvidenceTags = async () => {
		setSavingTags(true);
		try {
			await taggerRef.current?.save();
			toast({
				title: "Evidence tags saved",
				description: "Audit evidence requirements were updated.",
			});
		} catch (error) {
			toast({
				title: "Could not save evidence tags",
				description: toUserFacingErrorMessage(
					error,
					"Something went wrong. Please try again.",
				),
				variant: "destructive",
			});
		} finally {
			setSavingTags(false);
		}
	};

	return (
		<div className="glass-card flex h-full min-h-0 flex-col overflow-hidden">
			<div className="glass-card-cap" />
			<div className="shrink-0 px-5 pt-4">
				<button
					type="button"
					onClick={onBack}
					className="flex items-center gap-2 text-sm font-semibold text-slate-400 hover:text-slate-600"
				>
					<ArrowLeft className="h-4 w-4" aria-hidden />
					{backLabel}
				</button>
			</div>

			<div className="shrink-0 border-b border-slate-200 px-5 pb-4 pt-3">
				<div className="flex items-center gap-2.5">
					<div className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] border border-navy-blue/15 bg-white text-navy-blue">
						<Key className="h-5 w-5" />
					</div>
					<h1 className="text-[17px] font-bold leading-tight tracking-tight text-navy-blue">
						{license.licenseName || "License details"}
					</h1>
				</div>
			</div>

			<div className="flex min-h-0 flex-1 overflow-hidden">
				<div className="review-hover-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
					<LicenseDetailView license={license} />
					<section className="scroll-mt-4 space-y-4 overflow-hidden rounded-lg border border-slate-200/80 bg-white/55 p-4">
						<div className="flex items-baseline justify-between gap-2 border-b border-slate-200/70 pb-2">
							<h2 className="text-[13px] font-bold text-slate-700">
								Audit evidence
							</h2>
						</div>
						<EvidenceRequirementTagger
							ref={taggerRef}
							kind="license"
							recordId={license.$id}
							enabled
							onDirtyChange={setTagsDirty}
						/>
						{tagsDirty ? (
							<div className="flex justify-end">
								<Button
									type="button"
									className="btn-primary px-3 sm:px-4"
									disabled={savingTags}
									onClick={() => void saveEvidenceTags()}
								>
									<PendingActionLabel
										pending={savingTags}
										idleIcon={Save}
										idleLabel="Save evidence tags"
										pendingLabel="Saving…"
									/>
								</Button>
							</div>
						) : null}
					</section>
				</div>

				<div className="hidden min-w-0 flex-col overflow-hidden border-l border-slate-200/70 bg-white/20 lg:flex lg:w-[42%]">
					<div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/70 px-3 py-2">
						<span className="text-[10px] font-semibold tracking-widest text-slate-400">
							DOCUMENT
						</span>
						{documentUrl ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								className="h-8 gap-1.5 text-slate-600"
								onClick={() => setFullViewerOpen(true)}
							>
								<ExternalLink className="h-3.5 w-3.5" />
								Open full
							</Button>
						) : (
							<span className="inline-flex items-center gap-1 text-xs text-slate-400">
								<PanelRightClose className="h-3.5 w-3.5" />
								No file
							</span>
						)}
					</div>
					<div className="flex min-h-0 flex-1 items-center justify-center p-4 text-sm text-slate-400">
						{documentUrl
							? "Use Open full to review this license document."
							: "No document on file for this record."}
					</div>
				</div>
			</div>

			{fullViewerOpen && documentUrl ? (
				<DocumentViewer
					isOpen={fullViewerOpen}
					onClose={() => setFullViewerOpen(false)}
					assistantMode="document"
					file={{
						id: license.$id,
						name: license.licenseName || "License",
						type: "document",
						size: "",
						url: documentUrl,
						createdAt: license.$createdAt,
						expiresAt: license.licenseExpiryDate || license.expirationDate,
						createdBy: "",
					}}
				/>
			) : null}
		</div>
	);
}
