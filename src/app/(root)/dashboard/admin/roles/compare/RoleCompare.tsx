"use client";

import { ArrowLeft, Check, Columns3, Minus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	CaalmDataTable,
	CaalmDataTableSkeleton,
	DATA_TABLE_BODY_ROW_BASE,
	DATA_TABLE_BODY_TEXT,
	DATA_TABLE_HEADER_CELL,
	DATA_TABLE_HEADER_ROW,
} from "@/components/ui/caalm-data-table";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import {
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { useOrganization } from "@/contexts/OrganizationContext";
import { useToast } from "@/hooks/use-toast";
import { toUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
	buildRoleCompareExportTable,
	buildRoleComparison,
	isSensitivePermission,
	type RoleCompareCatalogItem,
	type RoleForCompare,
} from "@/lib/rbac/role-admin-helpers";
import { cn } from "@/lib/utils";

const MAX_SELECTED = 4;
// Nested panel matches the Settings Roles dashboard (frosted white inside glass).
const INNER_PANEL =
	"rounded-xl border border-slate-300/80 bg-white/75 p-4 sm:p-5";

type RoleWithKeys = {
	$id: string;
	name: string;
	isSystemRole: boolean;
	permissionKeys?: string[];
	memberCount?: number;
};

type CompareFilter = "all" | "differences";
type CompareExport = "pdf" | "csv";

function downloadBlob(filename: string, blob: Blob) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	link.click();
	URL.revokeObjectURL(url);
}

function downloadCsv(filename: string, rows: string[][]) {
	const csv = rows
		.map((row) =>
			row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","),
		)
		.join("\n");
	downloadBlob(filename, new Blob([csv], { type: "text/csv;charset=utf-8" }));
}

function pdfSafe(value: string): string {
	return value.replace(/[^\x20-\x7E]/g, "?");
}

async function downloadComparePdf(
	filename: string,
	header: string[],
	body: string[][],
) {
	const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	const pageSize: [number, number] = [792, 612];
	const margin = 36;
	const fontSize = 8;
	const rowH = 14;
	const usable = pageSize[0] - margin * 2;
	const roleCount = Math.max(header.length - 3, 1);
	const fixed = [180, 150, 80];
	const roleW =
		(usable - fixed.reduce((sum, width) => sum + width, 0)) / roleCount;
	const widths = [...fixed, ...Array.from({ length: roleCount }, () => roleW)];
	const ink = rgb(0.2, 0.25, 0.33);
	const muted = rgb(0.28, 0.33, 0.4);

	const clip = (text: string, width: number, usedFont: typeof font): string => {
		const raw = pdfSafe(text);
		if (usedFont.widthOfTextAtSize(raw, fontSize) <= width - 4) return raw;
		let cut = raw;
		while (
			cut.length > 1 &&
			usedFont.widthOfTextAtSize(`${cut}...`, fontSize) > width - 4
		) {
			cut = cut.slice(0, -1);
		}
		return `${cut}...`;
	};

	let page = pdf.addPage(pageSize);
	let y = pageSize[1] - margin;

	const drawHeader = () => {
		page.drawText("Compare roles", {
			x: margin,
			y: y - 4,
			size: 16,
			font: bold,
			color: rgb(0.06, 0.33, 0.52),
		});
		y -= 28;
		let x = margin;
		header.forEach((cell, i) => {
			page.drawText(clip(cell, widths[i] ?? 40, bold), {
				x,
				y,
				size: fontSize,
				font: bold,
				color: ink,
			});
			x += widths[i] ?? 40;
		});
		y -= rowH;
	};

	drawHeader();
	for (const row of body) {
		if (y < margin + rowH) {
			page = pdf.addPage(pageSize);
			y = pageSize[1] - margin;
			drawHeader();
		}
		let x = margin;
		row.forEach((cell, i) => {
			page.drawText(clip(cell, widths[i] ?? 40, font), {
				x,
				y,
				size: fontSize,
				font,
				color: muted,
			});
			x += widths[i] ?? 40;
		});
		y -= rowH;
	}

	const bytes = await pdf.save();
	// Copy into an ArrayBuffer-backed view so Blob accepts the bytes.
	downloadBlob(
		filename,
		new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
	);
}

const RoleCompare = () => {
	const [roles, setRoles] = useState<RoleWithKeys[]>([]);
	const [catalog, setCatalog] = useState<RoleCompareCatalogItem[]>([]);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [filter, setFilter] = useState<CompareFilter>("differences");
	const [exportFormat, setExportFormat] = useState<CompareExport>("csv");
	const [pickerQuery, setPickerQuery] = useState("");
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);
	const { orgId } = useOrganization();
	const { toast } = useToast();
	const router = useRouter();

	const orgHeaders = useMemo(
		(): Record<string, string> =>
			orgId?.trim() ? { "x-org-id": orgId.trim() } : {},
		[orgId],
	);

	const load = async () => {
		setLoading(true);
		setLoadError(null);
		try {
			const [rolesRes, catalogRes] = await Promise.all([
				fetch("/api/admin/roles?include=details", { headers: orgHeaders }),
				fetch(`/api/admin/permissions?orgId=${orgId || ""}`, {
					headers: orgHeaders,
				}),
			]);
			const rolesData = await rolesRes.json();
			const catalogData = await catalogRes.json();
			if (!rolesData.success) {
				throw new Error(rolesData.error || "Failed to fetch roles");
			}
			if (!catalogData.success) {
				throw new Error(
					catalogData.error || "Failed to fetch the permission catalog",
				);
			}
			const list = (rolesData.data || []) as RoleWithKeys[];
			setRoles(list);
			setCatalog((catalogData.data?.all || []) as RoleCompareCatalogItem[]);
			setSelectedIds((current) =>
				current.length > 0
					? current.filter((id) => list.some((r) => r.$id === id))
					: list.slice(0, 2).map((r) => r.$id),
			);
		} catch (error) {
			setLoadError(toUserFacingErrorMessage(error, "Failed to fetch roles"));
			toast({
				title: "Error",
				description: toUserFacingErrorMessage(error, "Failed to fetch roles"),
				variant: "destructive",
			});
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void load();
		// Reload when the active org changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [orgId]);

	const selectedRoles = useMemo<RoleForCompare[]>(
		() =>
			selectedIds
				.map((id) => roles.find((r) => r.$id === id))
				.filter((r): r is RoleWithKeys => Boolean(r))
				.map((r) => ({
					id: r.$id,
					name: r.name,
					permissionKeys: r.permissionKeys ?? [],
				})),
		[roles, selectedIds],
	);

	const allRows = useMemo(
		() => buildRoleComparison(selectedRoles, catalog),
		[selectedRoles, catalog],
	);
	const rows = useMemo(
		() =>
			filter === "differences" ? allRows.filter((r) => r.differs) : allRows,
		[allRows, filter],
	);
	const differenceCount = allRows.filter((r) => r.differs).length;

	const groupedRows = useMemo(() => {
		const groups = new Map<string, typeof rows>();
		for (const row of rows) {
			const list = groups.get(row.category) ?? [];
			list.push(row);
			groups.set(row.category, list);
		}
		return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
	}, [rows]);

	const visiblePickerRoles = useMemo(() => {
		const q = pickerQuery.trim().toLowerCase();
		if (!q) return roles;
		return roles.filter((r) => r.name.toLowerCase().includes(q));
	}, [roles, pickerQuery]);

	const toggleRole = (roleId: string, checked: boolean) => {
		setSelectedIds((prev) => {
			if (!checked) return prev.filter((id) => id !== roleId);
			if (prev.includes(roleId) || prev.length >= MAX_SELECTED) return prev;
			return [...prev, roleId];
		});
	};

	const exportTable = () => buildRoleCompareExportTable(selectedRoles, allRows);

	const exportCsv = () => {
		const { header, body } = exportTable();
		downloadCsv("role-compare.csv", [header, ...body]);
	};

	const exportPdf = async () => {
		try {
			const { header, body } = exportTable();
			await downloadComparePdf("role-compare.pdf", header, body);
		} catch (error) {
			toast({
				title: "Export failed",
				description: toUserFacingErrorMessage(
					error,
					"We could not export this comparison. Try again in a moment.",
				),
				variant: "destructive",
			});
		}
	};

	const onExport = (format: CompareExport) => {
		setExportFormat(format);
		if (format === "pdf") {
			void exportPdf();
			return;
		}
		exportCsv();
	};

	return (
		<div className="w-full px-4 py-6 sm:px-6 lg:px-8 xl:px-12">
			<Button
				variant="ghost"
				size="sm"
				className="mb-4 shrink-0 border border-white/40 bg-white/20 text-slate-600 backdrop-blur transition-all duration-300 hover:bg-white/30 hover:text-slate-700"
				onClick={() => router.push("/dashboard/admin/roles")}
			>
				<ArrowLeft className="h-4 w-4" />
				Back
			</Button>

			<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<h1 className="h1 sidebar-gradient-text">Compare roles</h1>
					<p className="mt-2 text-sm text-slate-600 sm:text-base">
						Pick up to {MAX_SELECTED} roles to see their permissions side by
						side.
					</p>
				</div>
				{selectedRoles.length >= 2 ? (
					<SegmentedToggle<CompareExport>
						value={exportFormat}
						onChange={onExport}
						ariaLabel="Export comparison"
						tabs={[
							{
								value: "csv",
								label: "Export Excel",
								iconSrc: "/assets/icons/file-excel.svg",
							},
							{
								value: "pdf",
								label: "Export PDF",
								iconSrc: "/assets/icons/file-pdf.svg",
							},
						]}
					/>
				) : null}
			</div>

			{loading ? (
				<Card className="glass-card mt-8 overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6">
						<div className="grid grid-cols-[minmax(0,5fr)_minmax(0,10.9375fr)] items-start gap-6">
							<CaalmDataTableSkeleton columns={1} rows={6} />
							<CaalmDataTableSkeleton columns={3} rows={8} />
						</div>
					</CardContent>
				</Card>
			) : loadError ? (
				<Card className="glass-card mt-8 overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="flex flex-col items-center gap-3 py-16 text-center">
						<p className="h5 sidebar-gradient-text">Could not load roles</p>
						<p className="body-2 max-w-md text-slate-600">{loadError}</p>
						<Button
							type="button"
							className="primary-btn"
							onClick={() => void load()}
						>
							Try again
						</Button>
					</CardContent>
				</Card>
			) : (
				<Card className="glass-card mt-8 overflow-hidden">
					<div className="glass-card-cap" />
					<CardContent className="p-4 sm:p-6">
						<div className="grid grid-cols-[minmax(0,5fr)_minmax(0,10.9375fr)] items-start gap-6">
							<div className="min-w-0 space-y-3">
								<div>
									<h2 className="h5 sidebar-gradient-text">Roles</h2>
									<p className="caption text-slate-500">
										Pick up to {MAX_SELECTED} roles to compare
									</p>
								</div>
								<SearchField
									value={pickerQuery}
									onChange={(e) => setPickerQuery(e.target.value)}
									placeholder="Search roles"
									aria-label="Search roles"
									containerClassName="md:max-w-none"
								/>
								{selectedIds.length >= MAX_SELECTED ? (
									<p className="text-xs text-slate-500">
										You can compare up to {MAX_SELECTED} roles. Uncheck one to
										pick another.
									</p>
								) : null}
								<div className={INNER_PANEL}>
									<ul className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
										{visiblePickerRoles.map((role) => {
											const checked = selectedIds.includes(role.$id);
											const atCap =
												!checked && selectedIds.length >= MAX_SELECTED;
											return (
												<li key={role.$id}>
													<label
														className={cn(
															"flex cursor-pointer items-center gap-2 text-sm text-slate-700",
															atCap && "cursor-not-allowed opacity-60",
														)}
														title={
															atCap
																? `You can compare up to ${MAX_SELECTED} roles`
																: undefined
														}
													>
														<Checkbox
															checked={checked}
															disabled={atCap}
															onCheckedChange={(value) =>
																toggleRole(role.$id, value === true)
															}
														/>
														<span>{role.name}</span>
														{role.isSystemRole ? (
															<span className="text-xs text-slate-500">
																Default
															</span>
														) : null}
													</label>
												</li>
											);
										})}
									</ul>
								</div>
							</div>

							<div className="min-w-0 space-y-4">
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div>
										<h2 className="h5 sidebar-gradient-text">Permissions</h2>
										<p className="caption text-slate-500">
											Side-by-side grants for the roles you picked
										</p>
									</div>
									<SegmentedToggle<CompareFilter>
										value={filter}
										onChange={setFilter}
										ariaLabel="Which permissions to show"
										tabs={[
											{
												value: "differences",
												label: "Differences only",
												count: differenceCount,
											},
											{
												value: "all",
												label: "All permissions",
												count: allRows.length,
											},
										]}
									/>
								</div>
								{selectedRoles.length < 2 ? (
									<p className="body-2 flex items-center justify-center gap-2 py-10 text-center text-slate-500">
										<Columns3 className="h-4 w-4" aria-hidden />
										Pick at least two roles to compare.
									</p>
								) : rows.length === 0 ? (
									<p className="body-2 py-10 text-center text-slate-500">
										{filter === "differences"
											? "These roles grant exactly the same permissions."
											: "None of these roles grant any permissions."}
									</p>
								) : (
									<div className={INNER_PANEL}>
										<div className="max-h-[70vh] overflow-auto">
											<CaalmDataTable className="pb-0">
												<TableHeader className="sticky top-0 z-10 [&_tr]:border-b-0">
													<TableRow className={DATA_TABLE_HEADER_ROW}>
														<TableHead
															className={`${DATA_TABLE_HEADER_CELL} pl-4 pr-3`}
														>
															Permission
														</TableHead>
														{selectedRoles.map((role) => {
															const source = roles.find(
																(r) => r.$id === role.id,
															);
															return (
																<TableHead
																	key={role.id}
																	className={`${DATA_TABLE_HEADER_CELL} px-3 text-center`}
																>
																	<div>{role.name}</div>
																	<p className="text-xs font-normal text-slate-500">
																		{source?.memberCount ?? 0}{" "}
																		{(source?.memberCount ?? 0) === 1
																			? "member"
																			: "members"}
																	</p>
																</TableHead>
															);
														})}
													</TableRow>
												</TableHeader>
												<TableBody className="[&_tr:last-child>td]:border-b-0">
													{groupedRows.map(([category, categoryRows]) => (
														<Fragment key={`cat-${category}`}>
															<TableRow className={DATA_TABLE_BODY_ROW_BASE}>
																<TableCell
																	colSpan={selectedRoles.length + 1}
																	className="bg-slate-100/70 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600"
																>
																	{category.replace(/_/g, " ")}
																</TableCell>
															</TableRow>
															{categoryRows.map((row) => (
																<TableRow
																	key={row.key}
																	className={cn(
																		DATA_TABLE_BODY_ROW_BASE,
																		row.differs && "bg-blue/5",
																		row.grantedByNone && "bg-slate-50/60",
																	)}
																>
																	<TableCell className="py-3">
																		<div className="flex flex-wrap items-center gap-2">
																			<span className={DATA_TABLE_BODY_TEXT}>
																				{row.label}
																			</span>
																			{isSensitivePermission(row.key) ? (
																				<span className="caalm-pill border-red/30 bg-red/10 text-redInk">
																					Sensitive
																				</span>
																			) : null}
																			{row.grantedByNone ? (
																				<span className="caalm-pill border-slate-300 bg-white/50 text-slate-600">
																					None grant this
																				</span>
																			) : null}
																		</div>
																		<p className="mt-0.5 text-[10px] text-slate-500">
																			{row.key}
																		</p>
																	</TableCell>
																	{selectedRoles.map((role) => (
																		<TableCell
																			key={role.id}
																			className="py-3 text-center"
																		>
																			{row.granted[role.id] ? (
																				<span className="inline-flex items-center justify-center gap-1 text-greenInk">
																					<Check
																						className="h-4 w-4"
																						aria-hidden
																					/>
																					<span className="sr-only">
																						Granted
																					</span>
																				</span>
																			) : (
																				<span className="inline-flex items-center justify-center gap-1 text-slate-600">
																					<Minus
																						className="h-4 w-4"
																						aria-hidden
																					/>
																					<span className="sr-only">
																						Not granted
																					</span>
																				</span>
																			)}
																		</TableCell>
																	))}
																</TableRow>
															))}
														</Fragment>
													))}
												</TableBody>
											</CaalmDataTable>
										</div>
									</div>
								)}
							</div>
						</div>
					</CardContent>
				</Card>
			)}
		</div>
	);
};

export default RoleCompare;
