"use client";

import { Save, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

const CLASSIFICATIONS = [
	{ value: "public", label: "Public" },
	{ value: "internal", label: "Internal" },
	{ value: "confidential", label: "Confidential" },
	{ value: "restricted", label: "Restricted" },
] as const;

function parseList(value: string): string[] {
	return value
		.split(",")
		.map((v) => v.trim())
		.filter(Boolean);
}

/**
 * Narrows which contracts a role or group can see by department, jurisdiction,
 * and excluded confidentiality classification. Shared by RoleDetail and
 * GroupDetail (subject keyed by role or group id).
 */
export function ScopeRuleEditor({
	subjectType,
	subjectId,
	readOnly = false,
}: {
	subjectType: "role" | "group";
	subjectId: string;
	readOnly?: boolean;
}) {
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [departments, setDepartments] = useState("");
	const [jurisdictions, setJurisdictions] = useState("");
	const [excluded, setExcluded] = useState<Set<string>>(new Set());
	const { toast } = useToast();
	const { orgId } = useOrganization();
	const { ensureStepUp } = useStepUp();

	const load = useCallback(async () => {
		setLoading(true);
		try {
			const res = await fetch(
				`/api/admin/scope-rules?subjectType=${subjectType}&subjectId=${encodeURIComponent(subjectId)}`,
				{ headers: orgId ? { "x-org-id": orgId } : {} },
			);
			const data = await res.json();
			if (data.success && data.data) {
				setDepartments((data.data.departments ?? []).join(", "));
				setJurisdictions((data.data.jurisdictions ?? []).join(", "));
				setExcluded(new Set(data.data.excludedClassifications ?? []));
			} else {
				setDepartments("");
				setJurisdictions("");
				setExcluded(new Set());
			}
		} catch {
			toast({
				title: "Error",
				description: "Failed to load the access rule",
				variant: "destructive",
			});
		} finally {
			setLoading(false);
		}
	}, [subjectType, subjectId, orgId, toast]);

	useEffect(() => {
		void load();
	}, [load]);

	const save = async () => {
		// This write is step-up gated on the server; prompt for the emailed code
		// before the request so it does not fail on a stale session.
		if (!(await ensureStepUp())) return;
		setSaving(true);
		try {
			const res = await fetch("/api/admin/scope-rules", {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					...(orgId ? { "x-org-id": orgId } : {}),
				},
				body: JSON.stringify({
					subjectType,
					subjectId,
					departments: parseList(departments),
					jurisdictions: parseList(jurisdictions),
					excludedClassifications: [...excluded],
				}),
			});
			const data = await res.json();
			if (!data.success) {
				throw new Error(data.error || "Failed to save the access rule");
			}
			toast({ title: "Saved", description: "Access rule updated" });
		} catch (error) {
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	if (loading) {
		return (
			<LoadingSpinner
				size="lg"
				label="Loading access rule…"
				className="min-h-[160px] !p-0 py-10"
			/>
		);
	}

	const isEmpty =
		!departments.trim() && !jurisdictions.trim() && excluded.size === 0;

	return (
		<div className="space-y-4">
			<div className="flex items-start gap-2 rounded-lg border border-orange/30 bg-orange/10 p-3 text-sm text-slate-700">
				<ShieldAlert
					className="mt-0.5 h-4 w-4 shrink-0 text-orangeInk"
					aria-hidden
				/>
				<p>
					Leave everything blank to grant unrestricted contract access. Narrow
					it only to limit which contracts this{" "}
					{subjectType === "role" ? "role" : "group"} can see; it never grants
					access beyond what the permissions already allow.
				</p>
			</div>

			<Card className="glass-card w-full">
				<div className="glass-card-cap" />
				<CardContent className="space-y-4 p-6">
					<div className="space-y-2">
						<Label htmlFor="scope-departments" className="text-slate-700">
							Departments
						</Label>
						<Input
							id="scope-departments"
							value={departments}
							onChange={(e) => setDepartments(e.target.value)}
							disabled={readOnly || saving}
							placeholder="Legal, Finance"
							className="glass-form-control disabled:opacity-80"
						/>
						<p className="text-xs text-slate-500">
							Comma-separated. Only contracts assigned to these departments are
							visible.
						</p>
					</div>

					<div className="space-y-2">
						<Label htmlFor="scope-jurisdictions" className="text-slate-700">
							Jurisdictions
						</Label>
						<Input
							id="scope-jurisdictions"
							value={jurisdictions}
							onChange={(e) => setJurisdictions(e.target.value)}
							disabled={readOnly || saving}
							placeholder="US, EU"
							className="glass-form-control disabled:opacity-80"
						/>
						<p className="text-xs text-slate-500">
							Comma-separated. Only contracts in these jurisdictions are
							visible.
						</p>
					</div>

					<div className="space-y-2">
						<Label className="text-slate-700">
							Excluded confidentiality levels
						</Label>
						<div className="flex flex-wrap gap-4">
							{CLASSIFICATIONS.map((c) => (
								<label
									key={c.value}
									className={cn(
										"flex items-center gap-2 text-sm text-slate-700",
										(readOnly || saving) && "opacity-60",
									)}
								>
									<Checkbox
										checked={excluded.has(c.value)}
										disabled={readOnly || saving}
										onCheckedChange={(checked) => {
											setExcluded((prev) => {
												const next = new Set(prev);
												if (checked) next.add(c.value);
												else next.delete(c.value);
												return next;
											});
										}}
									/>
									{c.label}
								</label>
							))}
						</div>
						<p className="text-xs text-slate-500">
							Contracts at these confidentiality levels are hidden even if the
							department and jurisdiction match.
						</p>
					</div>
				</CardContent>
			</Card>

			{readOnly ? null : (
				<div className="flex items-center justify-between">
					<p className="text-sm text-slate-600">
						{isEmpty
							? "No restriction set."
							: "This narrows contract visibility for everyone with this access."}
					</p>
					<Button
						type="button"
						onClick={save}
						disabled={saving}
						className="primary-btn shrink-0"
					>
						<Save className="h-4 w-4" />
						{saving ? "Saving…" : "Save rule"}
					</Button>
				</div>
			)}
		</div>
	);
}

export default ScopeRuleEditor;
