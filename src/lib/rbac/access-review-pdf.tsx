/**
 * Access review evidence as a board-packet PDF (react-pdf + shared packet chrome).
 */

import { Document, renderToStream, Text } from "@react-pdf/renderer";
import { createElement } from "react";
import {
	AMBER,
	GREEN,
	Heading,
	PacketHeader,
	PacketPage,
	PacketTable,
	packet,
	RUST,
	StatBand,
} from "@/lib/pdf/packet";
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

function formatWhen(iso?: string | null): string {
	if (!iso) return "";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return pdfSafeText(iso.slice(0, 10));
	return date.toLocaleDateString("en-US", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

function decisionLabel(decision: ReviewItem["decision"]): string {
	if (decision === "keep") return "Keep";
	if (decision === "revoke") return "Revoke";
	return "Pending";
}

function statusLabel(status: string): string {
	if (!status) return "";
	return status.charAt(0).toUpperCase() + status.slice(1);
}

export type AccessReviewPdfInput = {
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
};

const TITLE = "Access review packet";

export function AccessReviewPdfDocument(input: AccessReviewPdfInput) {
	const org = pdfSafeText(input.orgName || "CAALM");
	const generated = formatWhen(
		(input.generatedAt ?? new Date()).toISOString(),
	);
	const started = formatWhen(input.review.createdAt);
	const closed = formatWhen(input.review.closedAt);
	const s = input.summary;
	const pendingColor = s.pending > 0 ? AMBER : GREEN;

	return (
		<Document
			title={pdfSafeText(`Access review: ${input.review.name}`)}
			author="CAALM"
			subject="Access review evidence packet"
		>
			<PacketPage org={org} title={TITLE} orientation="landscape">
				<PacketHeader
					eyebrow={`${org} · Confidential`}
					title={pdfSafeText(input.review.name)}
					left={`Status: ${statusLabel(input.review.status)}${started ? ` · Started ${started}` : ""}${closed ? ` · Closed ${closed}` : ""}`}
					right={`Generated ${generated}`}
				/>

				{s.pending > 0 ? (
					<Text style={packet.callout}>
						{s.pending} item{s.pending === 1 ? "" : "s"} still need a keep or
						revoke decision.
					</Text>
				) : null}

				<StatBand
					stats={[
						{ label: "Items", value: String(s.total) },
						{ label: "Kept", value: String(s.keep), color: GREEN },
						{
							label: "Revoked",
							value: `${s.revoke} (applied ${s.revokeApplied})`,
							color: s.revoke > 0 ? RUST : undefined,
						},
						{
							label: "Pending",
							value: String(s.pending),
							color: pendingColor,
						},
					]}
				/>

				<Heading>Permissions reviewed</Heading>
				<Text style={packet.body}>
					{input.review.permissionKeys.length
						? pdfSafeText(input.review.permissionKeys.join(", "))
						: "No permissions listed."}
				</Text>

				<Heading>Review items</Heading>
				{input.items.length === 0 ? (
					<Text style={packet.small}>No items in this review.</Text>
				) : (
					<PacketTable
						columns={[
							{ header: "Person", width: "18%" },
							{ header: "Role", width: "16%" },
							{ header: "Granted through", width: "18%" },
							{ header: "Decision", width: "12%" },
							{ header: "Reviewer", width: "16%" },
							{ header: "Decided", width: "10%" },
							{ header: "Revoked", width: "10%" },
						]}
						rows={input.items.map((item) => [
							pdfSafeText(item.userName || item.userId),
							pdfSafeText(item.roleName || item.roleId),
							pdfSafeText(
								item.viaGroupId
									? `Group: ${input.groupNames?.[item.viaGroupId] ?? item.viaGroupId}`
									: "Direct",
							),
							decisionLabel(item.decision),
							pdfSafeText(
								item.reviewerId
									? (input.reviewerNames?.[item.reviewerId] ??
											item.reviewerId)
									: "—",
							),
							formatWhen(item.decidedAt) || "—",
							formatWhen(item.appliedAt) || "—",
						])}
					/>
				)}
			</PacketPage>
		</Document>
	);
}

async function streamToBytes(
	stream: NodeJS.ReadableStream,
): Promise<Uint8Array> {
	const chunks: Buffer[] = [];
	for await (const chunk of stream) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
	}
	return new Uint8Array(Buffer.concat(chunks));
}

export async function buildAccessReviewPdf(
	input: AccessReviewPdfInput,
): Promise<Uint8Array> {
	const stream = await renderToStream(
		createElement(AccessReviewPdfDocument, input) as never,
	);
	return streamToBytes(stream as unknown as NodeJS.ReadableStream);
}
