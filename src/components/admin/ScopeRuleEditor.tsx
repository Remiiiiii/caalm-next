"use client";

import { ChevronDown, Info, Save, ShieldAlert, X } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { PendingActionLabel } from "@/components/ui/busy-icon";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DIALOG_CANCEL_BTN_CLASS } from "@/components/ui/dialog-cancel";
import { GlassCardSkeleton } from "@/components/ui/glass-skeletons";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useStepUp } from "@/contexts/StepUpContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	type ContractClassification,
	describeScopeRule,
	isEmptyScopeRule,
	matchScopeOption,
	SCOPE_RULE_CAVEAT,
} from "@/lib/rbac/scope-rule-logic";
import { cn } from "@/lib/utils";

const CLASSIFICATIONS = [
	{ value: "public", label: "Public" },
	{ value: "internal", label: "Internal" },
	{ value: "confidential", label: "Confidential" },
	{ value: "restricted", label: "Restricted" },
] as const;

const STEPS = [
	{ id: "departments", label: "Departments" },
	{ id: "jurisdictions", label: "Jurisdictions" },
	{ id: "confidentiality", label: "Confidentiality" },
	{ id: "review", label: "Review" },
] as const;

type StepId = (typeof STEPS)[number]["id"];

type PreviewCount = { visible: number; total: number };

/**
 * Tag picker that only accepts a value from the allowed list.
 * Unknown typed text cannot become a chip.
 */
function ScopeTagPicker({
	id,
	label,
	options,
	values,
	onChange,
	disabled,
	placeholder,
}: {
	id: string;
	label: string;
	options: readonly string[];
	values: readonly string[];
	onChange: (next: string[]) => void;
	disabled?: boolean;
	placeholder: string;
}) {
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState(false);
	const matches = options.filter((option) => {
		if (values.some((v) => v.toLowerCase() === option.toLowerCase())) {
			return false;
		}
		if (!query.trim()) return true;
		return option.toLowerCase().includes(query.trim().toLowerCase());
	});

	const add = (raw: string) => {
		const matched = matchScopeOption(raw, options);
		if (!matched) return;
		if (values.some((v) => v.toLowerCase() === matched.toLowerCase())) return;
		onChange([...values, matched]);
		setQuery("");
		setOpen(false);
	};

	return (
		<div className="space-y-2">
			<Label htmlFor={id} className="text-slate-700">
				{label}
			</Label>
			{values.length > 0 ? (
				<ul className="flex flex-wrap gap-2">
					{values.map((value) => (
						<li key={value}>
							<span className="caalm-pill border-blue/30 bg-blue/10 text-navy-blue">
								{value}
								{disabled ? null : (
									<button
										type="button"
										className="rounded-full p-0.5 text-navy-blue hover:bg-blue/10"
										aria-label={`Remove ${value}`}
										onClick={() =>
											onChange(values.filter((item) => item !== value))
										}
									>
										<X className="h-3 w-3" aria-hidden />
									</button>
								)}
							</span>
						</li>
					))}
				</ul>
			) : null}
			{disabled ? null : (
				<div>
					<div className="relative">
						<Input
							id={id}
							value={query}
							placeholder={placeholder}
							className="glass-form-control pr-9"
							autoComplete="off"
							role="combobox"
							aria-expanded={open}
							aria-controls={`${id}-listbox`}
							onFocus={() => setOpen(true)}
							onChange={(e) => {
								setQuery(e.target.value);
								setOpen(true);
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter") {
									e.preventDefault();
									add(query);
								}
								if (e.key === "Escape") setOpen(false);
								if (e.key === "ArrowDown") setOpen(true);
							}}
							onBlur={() => {
								window.setTimeout(() => setOpen(false), 120);
							}}
						/>
						<button
							type="button"
							className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-500"
							aria-label={
								open
									? `Hide ${label.toLowerCase()} list`
									: `Show ${label.toLowerCase()} list`
							}
							aria-expanded={open}
							onMouseDown={(e) => e.preventDefault()}
							onClick={() => setOpen((value) => !value)}
						>
							<ChevronDown
								className={cn(
									"h-4 w-4 transition-transform duration-200",
									open && "rotate-180",
								)}
								aria-hidden
							/>
						</button>
					</div>
					{open ? (
						<ul
							id={`${id}-listbox`}
							className="mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-white/50 bg-white/90 py-1 shadow-lg backdrop-blur"
							role="listbox"
						>
							{matches.length === 0 ? (
								<li className="px-3 py-2 text-sm text-slate-500">
									No matching {label.toLowerCase()}.
								</li>
							) : (
								matches.map((option) => (
									<li key={option}>
										<button
											type="button"
											className="w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
											onMouseDown={(e) => e.preventDefault()}
											onClick={() => add(option)}
										>
											{option}
										</button>
									</li>
								))
							)}
						</ul>
					) : null}
				</div>
			)}
		</div>
	);
}

function SummaryPills({
	values,
	emptyLabel,
}: {
	values: readonly string[];
	emptyLabel: string;
}) {
	if (values.length === 0) {
		return <p className="mt-2 text-sm text-slate-600">{emptyLabel}</p>;
	}
	return (
		<ul className="mt-2 flex flex-wrap gap-2">
			{values.map((value) => (
				<li key={value}>
					<span className="caalm-pill border-slate-300 bg-white/50 text-slate-600">
						{value}
					</span>
				</li>
			))}
		</ul>
	);
}

function CollapsedStep({
	label,
	preview,
	onChange,
	children,
}: {
	label: string;
	preview?: boolean;
	onChange?: () => void;
	children: ReactNode;
}) {
	return (
		<div
			className={cn("border-b border-slate-200 py-3", preview && "opacity-60")}
		>
			<div className="flex items-start justify-between gap-3">
				<p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
					{label}
					{preview ? " (preview)" : ""}
				</p>
				{onChange ? (
					<button
						type="button"
						className="text-sm font-medium text-navy-blue"
						onClick={onChange}
					>
						Change
					</button>
				) : null}
			</div>
			{children}
		</div>
	);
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
	const [loadError, setLoadError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [departments, setDepartments] = useState<string[]>([]);
	const [jurisdictions, setJurisdictions] = useState<string[]>([]);
	const [excluded, setExcluded] = useState<Set<string>>(new Set());
	const [departmentOptions, setDepartmentOptions] = useState<string[]>([]);
	const [jurisdictionOptions, setJurisdictionOptions] = useState<string[]>([]);
	const [step, setStep] = useState<StepId>("departments");
	const [preview, setPreview] = useState<PreviewCount | null>(null);
	const previewSeq = useRef(0);
	const { toast } = useToast();
	const { orgId } = useOrganization();
	const { ensureStepUp } = useStepUp();

	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const excludedList = useMemo(
		() =>
			CLASSIFICATIONS.map((c) => c.value).filter((value) =>
				excluded.has(value),
			) as ContractClassification[],
		[excluded],
	);

	const rule = useMemo(
		() => ({
			departments,
			jurisdictions,
			excludedClassifications: excludedList,
		}),
		[departments, jurisdictions, excludedList],
	);

	const unrestricted = isEmptyScopeRule(rule);
	const sentence = describeScopeRule(subjectType, rule);

	const load = useCallback(async () => {
		setLoading(true);
		setLoadError(null);
		try {
			const [ruleRes, optionsRes] = await Promise.all([
				fetch(
					`/api/admin/scope-rules?subjectType=${subjectType}&subjectId=${encodeURIComponent(subjectId)}`,
					{ headers: orgHeaders },
				),
				fetch("/api/admin/scope-options", { headers: orgHeaders }),
			]);
			const ruleData = await ruleRes.json();
			if (!ruleRes.ok || ruleData.success === false) {
				throw new Error(ruleData.error || "Failed to load the access rule");
			}
			if (ruleData.success && ruleData.data) {
				setDepartments(ruleData.data.departments ?? []);
				setJurisdictions(ruleData.data.jurisdictions ?? []);
				setExcluded(new Set(ruleData.data.excludedClassifications ?? []));
			} else {
				setDepartments([]);
				setJurisdictions([]);
				setExcluded(new Set());
			}
			const optionsData = await optionsRes.json();
			if (optionsRes.ok && optionsData.success) {
				setDepartmentOptions(optionsData.data.departments ?? []);
				setJurisdictionOptions(optionsData.data.jurisdictions ?? []);
			}
			setStep("departments");
		} catch (error) {
			setLoadError(
				toUserFacingErrorMessage(
					error,
					"Could not load the access rule. Try again.",
				),
			);
		} finally {
			setLoading(false);
		}
	}, [subjectType, subjectId, orgHeaders]);

	useEffect(() => {
		void load();
	}, [load]);

	useEffect(() => {
		if (loading || loadError) return;
		const seq = ++previewSeq.current;
		const timer = window.setTimeout(() => {
			void (async () => {
				try {
					const path =
						subjectType === "group"
							? `/api/admin/groups/${encodeURIComponent(subjectId)}/scope-preview`
							: `/api/admin/roles/${encodeURIComponent(subjectId)}/scope-preview`;
					const res = await fetch(path, {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							...orgHeaders,
						},
						body: JSON.stringify({
							departments,
							jurisdictions,
							excludedClassifications: excludedList,
						}),
					});
					const data = await res.json();
					if (seq !== previewSeq.current) return;
					if (!res.ok || !data.success) {
						setPreview(null);
						return;
					}
					setPreview({
						visible: Number(data.data.visible) || 0,
						total: Number(data.data.total) || 0,
					});
				} catch {
					if (seq === previewSeq.current) setPreview(null);
				}
			})();
		}, 400);
		return () => window.clearTimeout(timer);
	}, [
		loading,
		loadError,
		subjectType,
		subjectId,
		orgHeaders,
		departments,
		jurisdictions,
		excludedList,
	]);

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
					...orgHeaders,
				},
				body: JSON.stringify({
					subjectType,
					subjectId,
					departments,
					jurisdictions,
					excludedClassifications: excludedList,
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
				description: toUserFacingErrorMessage(
					error,
					"Could not save the access rule. Try again.",
				),
				variant: "destructive",
			});
		} finally {
			setSaving(false);
		}
	};

	if (loading) {
		return (
			<GlassCardSkeleton>
				<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
					<div className="min-w-0 flex-1 space-y-4">
						<Skeleton className="h-8 w-full" />
						<Skeleton className="h-8 w-full" />
						<Skeleton className="h-32 w-full rounded-xl" />
						<Skeleton className="h-8 w-full" />
					</div>
					<div className="w-full space-y-3 rounded-lg border border-slate-300/70 bg-white/50 p-4 lg:w-[350px] lg:shrink-0">
						<Skeleton className="h-4 w-28" />
						<Skeleton className="h-5 w-24 rounded-full" />
						<Skeleton className="h-8 w-16" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-16 w-full" />
					</div>
				</div>
			</GlassCardSkeleton>
		);
	}

	if (loadError) {
		return (
			<div
				role="alert"
				className="flex items-center justify-between gap-4 rounded-lg border border-red/30 bg-red/10 px-4 py-3 text-sm text-redInk"
			>
				<span>{loadError}</span>
				<Button
					type="button"
					variant="ghost"
					className={DIALOG_CANCEL_BTN_CLASS}
					onClick={() => void load()}
				>
					Retry
				</Button>
			</div>
		);
	}

	const departmentChoices = [
		...departmentOptions,
		...departments.filter(
			(value) =>
				!departmentOptions.some(
					(option) => option.toLowerCase() === value.toLowerCase(),
				),
		),
	];
	const jurisdictionChoices = [
		...jurisdictionOptions,
		...jurisdictions.filter(
			(value) =>
				!jurisdictionOptions.some(
					(option) => option.toLowerCase() === value.toLowerCase(),
				),
		),
	];

	const toggleExcluded = (value: ContractClassification, checked: boolean) => {
		setExcluded((prev) => {
			const next = new Set(prev);
			if (checked) next.add(value);
			else next.delete(value);
			return next;
		});
	};

	const confidentialityFields = (
		<div className="space-y-3">
			{readOnly ? (
				<Label className="text-slate-700">
					Excluded confidentiality levels
				</Label>
			) : (
				<>
					<p className="text-sm font-semibold text-slate-700">
						Which confidentiality levels should stay hidden?
					</p>
					<p className="text-xs text-slate-500">
						These stay hidden from this {subjectType} even if the department and
						jurisdiction match. Leave all unchecked to apply no extra limit
						here.
					</p>
				</>
			)}
			<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
				{CLASSIFICATIONS.map((c) => {
					const checked = excluded.has(c.value);
					return (
						<label
							key={c.value}
							className={cn(
								"flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm",
								checked
									? "border-red/30 bg-red/10 text-redInk"
									: "border-slate-200 bg-white/50 text-slate-700",
								(readOnly || saving) && "opacity-60",
							)}
						>
							<span>{c.label}</span>
							<Checkbox
								checked={checked}
								disabled={readOnly || saving}
								onCheckedChange={(value) =>
									toggleExcluded(c.value, value === true)
								}
							/>
						</label>
					);
				})}
			</div>
			{readOnly ? (
				<p className="text-xs text-slate-500">
					Contracts at these confidentiality levels are hidden even if the
					department and jurisdiction match.
				</p>
			) : null}
		</div>
	);

	const excludedLabels = CLASSIFICATIONS.filter((c) =>
		excluded.has(c.value),
	).map((c) => c.label);

	const stepIndex = STEPS.findIndex((item) => item.id === step);

	const goTo = (id: StepId) => setStep(id);

	const stepFooter = (
		<div className="flex items-center justify-end gap-3 pt-2">
			{step !== "departments" ? (
				<Button
					type="button"
					variant="ghost"
					className={DIALOG_CANCEL_BTN_CLASS}
					disabled={saving}
					onClick={() => setStep(STEPS[stepIndex - 1].id)}
				>
					Back
				</Button>
			) : null}
			{step === "review" ? (
				<Button
					type="button"
					onClick={() => void save()}
					disabled={saving}
					className="btn-primary shrink-0 px-3 sm:px-4"
				>
					<PendingActionLabel
						pending={saving}
						idleIcon={Save}
						idleLabel="Save rule"
						pendingLabel="Saving…"
					/>
				</Button>
			) : (
				<Button
					type="button"
					className="btn-primary shrink-0 px-3 sm:px-4"
					disabled={saving}
					onClick={() => setStep(STEPS[stepIndex + 1].id)}
				>
					{step === "confidentiality" ? "Continue to review" : "Continue"}
				</Button>
			)}
		</div>
	);

	const impactPane = (
		<aside
			className="w-full space-y-3 rounded-lg border border-slate-300/70 bg-white/75 p-4 lg:w-[350px] lg:shrink-0"
			aria-labelledby="scope-live-impact-heading"
		>
			<div className="space-y-2">
				<p
					id="scope-live-impact-heading"
					className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600"
				>
					<span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
						<span className="daily-brief-priority-radar absolute inset-0 rounded-full border-green motion-reduce:animate-none" />
						<span className="relative m-auto h-1.5 w-1.5 rounded-full bg-green" />
					</span>
					LIVE IMPACT
				</p>
				<span className="caalm-pill border-blue/30 bg-blue/10 text-navy-blue">
					{unrestricted ? "Unrestricted" : "Restricted"}
				</span>
			</div>
			{preview ? (
				<div>
					<p className="text-3xl font-semibold tabular-nums text-navy-blue">
						~{preview.visible}
					</p>
					<p className="mt-1 text-sm text-slate-600">
						of {preview.total} contracts in the system are visible to this{" "}
						{subjectType}, given its roles and this rule so far
					</p>
				</div>
			) : (
				<p className="text-sm text-slate-700">{sentence}</p>
			)}
			<div className="flex items-start gap-2 rounded-lg border border-blue/30 bg-blue/10 p-3">
				<Info className="mt-0.5 h-4 w-4 shrink-0 text-navy-blue" aria-hidden />
				<p className="text-xs text-slate-600">
					Members who reach the same contracts through an unruled role or group
					are not limited by this rule. They stay unrestricted for that path.
				</p>
			</div>
		</aside>
	);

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
				<CardContent className="p-6">
					<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
						<div className="min-w-0 flex-1 space-y-4">
							{readOnly ? (
								<>
									<ScopeTagPicker
										id="scope-departments"
										label="Departments"
										options={departmentChoices}
										values={departments}
										onChange={setDepartments}
										disabled
										placeholder="Add a department"
									/>
									<ScopeTagPicker
										id="scope-jurisdictions"
										label="Jurisdictions"
										options={jurisdictionChoices}
										values={jurisdictions}
										onChange={setJurisdictions}
										disabled
										placeholder="Add a jurisdiction"
									/>
									{confidentialityFields}
									<p className="text-sm text-slate-600">
										You need permission to manage roles to change this rule.
									</p>
								</>
							) : (
								<div className="space-y-1">
									{STEPS.map((item, index) => {
										const active = item.id === step;
										const reached = index <= stepIndex;
										const preview = index > stepIndex;
										if (!active) {
											return (
												<CollapsedStep
													key={item.id}
													label={
														item.id === "review"
															? `Step 4 · ${item.label}`
															: item.label
													}
													preview={preview}
													onChange={reached ? () => goTo(item.id) : undefined}
												>
													{item.id === "departments" ? (
														<SummaryPills
															values={departments}
															emptyLabel="Any department"
														/>
													) : null}
													{item.id === "jurisdictions" ? (
														<SummaryPills
															values={jurisdictions}
															emptyLabel="Any jurisdiction"
														/>
													) : null}
													{item.id === "confidentiality" ? (
														<SummaryPills
															values={excludedLabels}
															emptyLabel="No extra hide"
														/>
													) : null}
													{item.id === "review" ? (
														<p className="mt-2 text-sm text-slate-600">
															{sentence}
														</p>
													) : null}
												</CollapsedStep>
											);
										}
										return (
											<div
												key={item.id}
												className="rounded-xl border border-slate-300/80 bg-white/75 p-4 sm:p-5"
											>
												{item.id === "departments" ? (
													<ScopeTagPicker
														id="scope-departments"
														label="Departments"
														options={departmentChoices}
														values={departments}
														onChange={setDepartments}
														disabled={saving}
														placeholder="Add a department"
													/>
												) : null}
												{item.id === "jurisdictions" ? (
													<ScopeTagPicker
														id="scope-jurisdictions"
														label="Jurisdictions"
														options={jurisdictionChoices}
														values={jurisdictions}
														onChange={setJurisdictions}
														disabled={saving}
														placeholder="Add a jurisdiction"
													/>
												) : null}
												{item.id === "confidentiality"
													? confidentialityFields
													: null}
												{item.id === "review" ? (
													<div className="space-y-3">
														<p className="text-sm font-semibold text-slate-700">
															Review
														</p>
														<p className="text-sm text-slate-700">{sentence}</p>
														<p className="text-xs text-slate-500">
															{SCOPE_RULE_CAVEAT}
														</p>
													</div>
												) : null}
												{stepFooter}
											</div>
										);
									})}
								</div>
							)}
						</div>
						{impactPane}
					</div>
				</CardContent>
			</Card>
		</div>
	);
}

export default ScopeRuleEditor;
