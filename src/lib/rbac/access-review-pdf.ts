/**
 * Access review evidence as a PDF (pdf-lib, standard fonts only).
 */

import type { ReviewItem, ReviewSummary } from "@/lib/rbac/access-review-logic";

/** Standard PDF fonts only encode Latin-1; replace anything else. */
export function pdfSafeText(value: unknown): string {
	const text = value === null || value === undefined ? "" : String(value);
	return text
		.replace(/[\u2018\u2019]/g, "'")
		.replace(/[\u201C\u201D]/g, '"')
		.replace(/[\u2013\u2014]/g, "-")
		.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

export async function buildAccessReviewPdf(input: {
	review: {
		name: string;
		status: string;
		permissionKeys: readonly string[];
		createdAt?: string;
		closedAt?: string | null;
	};
	orgName?: string;
	summary: ReviewSummary;
	items: ReadonlyArray<ReviewItem>;
	groupNames?: Record<string, string>;
	reviewerNames?: Record<string, string>;
	generatedAt?: Date;
}): Promise<Uint8Array> {
	const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
	const pdf = await PDFDocument.create();
	pdf.setTitle(pdfSafeText(`Access review: ${input.review.name}`));
	pdf.setProducer("CAALM");
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

	const pageSize: [number, number] = [792, 612]; // US Letter, landscape
	const margin = 36;
	const lineHeight = 13;
	const dark = rgb(0.2, 0.25, 0.33);
	const muted = rgb(0.4, 0.45, 0.53);

	let page = pdf.addPage(pageSize);
	let y = pageSize[1] - margin;

	const write = (
		text: string,
		opts: { size?: number; bold?: boolean; x?: number; color?: typeof dark },
	) => {
		page.drawText(pdfSafeText(text), {
			x: opts.x ?? margin,
			y,
			size: opts.size ?? 9,
			font: opts.bold ? bold : font,
			color: opts.color ?? dark,
		});
	};

	const fitText = (text: string, width: number, size = 8) => {
		const value = pdfSafeText(text);
		if (font.widthOfTextAtSize(value, size) <= width) return value;
		let cut = value;
		while (
			cut.length > 1 &&
			font.widthOfTextAtSize(`${cut}...`, size) > width
		) {
			cut = cut.slice(0, -1);
		}
		return `${cut}...`;
	};

	write(`Access review: ${input.review.name}`, { size: 16, bold: true });
	y -= 22;
	const generated = (input.generatedAt ?? new Date()).toISOString();
	const meta = [
		input.orgName ? `Organization: ${input.orgName}` : null,
		`Status: ${input.review.status}`,
		input.review.createdAt ? `Started: ${input.review.createdAt}` : null,
		input.review.closedAt ? `Closed: ${input.review.closedAt}` : null,
		`Generated: ${generated}`,
	].filter(Boolean) as string[];
	write(meta.join("   "), { color: muted });
	y -= lineHeight;
	write(`Permissions reviewed: ${input.review.permissionKeys.join(", ")}`, {
		color: muted,
	});
	y -= lineHeight;
	const s = input.summary;
	write(
		`Items: ${s.total}   Kept: ${s.keep}   Revoked: ${s.revoke} (applied ${s.revokeApplied})   Pending: ${s.pending}`,
		{ bold: true },
	);
	y -= lineHeight * 2;

	const columns = [
		{ label: "Person", width: 140 },
		{ label: "Role", width: 120 },
		{ label: "Granted through", width: 120 },
		{ label: "Decision", width: 60 },
		{ label: "Reviewer", width: 110 },
		{ label: "Decided", width: 85 },
		{ label: "Revoked", width: 85 },
	];

	const header = () => {
		let x = margin;
		for (const col of columns) {
			write(col.label, { x, bold: true, size: 8 });
			x += col.width;
		}
		y -= 4;
		page.drawLine({
			start: { x: margin, y },
			end: { x: pageSize[0] - margin, y },
			thickness: 0.5,
			color: muted,
		});
		y -= lineHeight - 2;
	};
	header();

	for (const item of input.items) {
		if (y < margin + lineHeight) {
			page = pdf.addPage(pageSize);
			y = pageSize[1] - margin;
			header();
		}
		const cells = [
			item.userName || item.userId,
			item.roleName || item.roleId,
			item.viaGroupId
				? `Group: ${input.groupNames?.[item.viaGroupId] ?? item.viaGroupId}`
				: "Direct",
			item.decision,
			item.reviewerId
				? (input.reviewerNames?.[item.reviewerId] ?? item.reviewerId)
				: "",
			item.decidedAt ? item.decidedAt.slice(0, 10) : "",
			item.appliedAt ? item.appliedAt.slice(0, 10) : "",
		];
		let x = margin;
		cells.forEach((cell, i) => {
			const width = columns[i].width - 6;
			page.drawText(fitText(cell, width), { x, y, size: 8, font, color: dark });
			x += columns[i].width;
		});
		y -= lineHeight;
	}

	return pdf.save();
}
