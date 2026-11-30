import { ID } from "node-appwrite";
import { InputFile } from "node-appwrite/file";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { loadEsignDocumentBuffer } from "./document-bytes";
import { sealStorageId, signPdfSeal, verifyPdfSeal } from "./seal";
import type { EsignEnvelope, EsignRecipient } from "./types";

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
	const match = /^data:image\/\w+;base64,(.+)$/.exec(dataUrl);
	if (!match) return null;
	return Uint8Array.from(Buffer.from(match[1], "base64"));
}

/**
 * Overlay signer marks onto the source PDF and store the sealed file.
 * Uses pdf-lib at runtime; returns the original file id if overlay fails.
 */
export async function sealSignedPdf(envelope: EsignEnvelope): Promise<string> {
	const sourceId = envelope.documentFileId;
	if (!sourceId) return sourceId;

	try {
		const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
		const buffer = await loadEsignDocumentBuffer({
			documentFileId: sourceId,
			resourceType: envelope.resourceType,
			resourceId: envelope.resourceId,
		});
		const pdf = await PDFDocument.load(buffer);
		const font = await pdf.embedFont(StandardFonts.Helvetica);
		const pages = pdf.getPages();

		for (const field of envelope.fields) {
			const page = pages[Math.max(0, (field.page || 1) - 1)];
			if (!page) continue;
			const { width, height } = page.getSize();
			const x = (field.x / 100) * width;
			const y =
				height - (field.y / 100) * height - (field.height / 100) * height;
			const w = (field.width / 100) * width;
			const h = (field.height / 100) * height;
			const recipient = envelope.recipients.find(
				(r) => r.id === field.recipientId,
			);

			if (field.type === "signature" && recipient?.signatureDataUrl) {
				const bytes = dataUrlToBytes(recipient.signatureDataUrl);
				if (bytes) {
					const image = await pdf
						.embedPng(bytes)
						.catch(async () => pdf.embedJpg(bytes));
					page.drawImage(image, { x, y, width: w, height: h });
					continue;
				}
			}

			const text =
				field.value ||
				(field.type === "date"
					? (recipient?.signedAt || "").slice(0, 10)
					: recipient?.name || "");
			if (text) {
				const fontSize =
					field.type === "date"
						? Math.min(16, Math.max(11, h * 0.65))
						: Math.min(12, h);
				page.drawText(text.slice(0, 80), {
					x,
					y: y + Math.max(2, (h - fontSize) / 2),
					size: fontSize,
					font,
					color: rgb(0.05, 0.2, 0.35),
				});
			}
		}

		appendCertificatePage(pdf, font, envelope, rgb);

		const bytes = Buffer.from(await pdf.save());
		const sealedId = await uploadSealedPdf(envelope, bytes);
		await storeSealRecord(sealedId, bytes);
		return sealedId;
	} catch (error) {
		console.warn(
			"[esign] PDF seal failed; keeping original document",
			error instanceof Error ? error.message : error,
		);
		return sourceId;
	}
}

function appendCertificatePage(
	pdf: {
		addPage: (size: [number, number]) => {
			drawText: (text: string, opts: Record<string, unknown>) => void;
			getSize: () => { width: number; height: number };
		};
	},
	font: unknown,
	envelope: EsignEnvelope,
	rgb: (r: number, g: number, b: number) => unknown,
): void {
	const page = pdf.addPage([612, 792]);
	const { height } = page.getSize();
	page.drawText("CAALM Execute — Certificate of completion", {
		x: 48,
		y: height - 72,
		size: 16,
		font,
		color: rgb(0.06, 0.33, 0.52),
	});
	page.drawText(`Document: ${envelope.title || envelope.resourceId}`, {
		x: 48,
		y: height - 108,
		size: 11,
		font,
		color: rgb(0.2, 0.25, 0.3),
	});
	page.drawText(
		`Completed: ${envelope.completedAt || new Date().toISOString()}`,
		{
			x: 48,
			y: height - 128,
			size: 11,
			font,
			color: rgb(0.2, 0.25, 0.3),
		},
	);

	envelope.recipients
		.filter((r: EsignRecipient) => r.role === "signer")
		.forEach((recipient, index) => {
			page.drawText(
				`${recipient.name} <${recipient.email}> — ${recipient.status}${
					recipient.signedAt ? ` at ${recipient.signedAt}` : ""
				}`,
				{
					x: 48,
					y: height - 168 - index * 20,
					size: 10,
					font,
					color: rgb(0.2, 0.25, 0.3),
				},
			);
		});

	if (process.env.ESIGN_SEAL_PRIVATE_KEY) {
		const signerCount = envelope.recipients.filter(
			(r) => r.role === "signer",
		).length;
		page.drawText(
			"Integrity seal: SHA-256 + RSA-SHA256 signature recorded separately.",
			{
				x: 48,
				y: height - 168 - signerCount * 20 - 24,
				size: 9,
				font,
				color: rgb(0.45, 0.45, 0.45),
			},
		);
	}
}

/**
 * Best-effort: store a detached cryptographic seal for the exact sealed-PDF
 * bytes, keyed off the sealed file's own id so no new DB column is needed.
 * No-op when ESIGN_SEAL_PRIVATE_KEY isn't configured.
 */
async function storeSealRecord(
	sealedDocumentFileId: string,
	bytes: Buffer,
): Promise<void> {
	const seal = signPdfSeal(bytes);
	if (!seal) return;
	try {
		const { storage } = await createAdminClient();
		const bucketId = appwriteConfig.bucketId;
		if (!bucketId) return;
		await storage.createFile({
			bucketId,
			fileId: sealStorageId(sealedDocumentFileId),
			file: InputFile.fromBuffer(
				Buffer.from(JSON.stringify(seal)),
				`${sealedDocumentFileId}.seal.json`,
			),
		});
	} catch (error) {
		console.warn(
			"[esign] storing PDF integrity seal failed",
			error instanceof Error ? error.message : error,
		);
	}
}

export type SealVerificationResult = {
	sealed: boolean;
	verified: boolean;
	reason?: string;
};

/**
 * Check whether an envelope's signed PDF still matches its recorded
 * cryptographic seal. Distinguishes "never sealed" from "sealed but failed
 * verification" so callers can tell apart an older document from a tampered one.
 */
export async function verifySealedDocument(
	envelope: EsignEnvelope,
): Promise<SealVerificationResult> {
	if (!envelope.signedDocumentFileId) {
		return {
			sealed: false,
			verified: false,
			reason: "Document not signed yet",
		};
	}
	if (!process.env.ESIGN_SEAL_PUBLIC_KEY) {
		return { sealed: false, verified: false, reason: "Sealing is not enabled" };
	}

	const bucketId = appwriteConfig.bucketId;
	if (!bucketId) {
		return {
			sealed: false,
			verified: false,
			reason: "Storage is not configured",
		};
	}

	try {
		const { storage } = await createAdminClient();
		const [pdfBytes, sealBytes] = await Promise.all([
			storage.getFileDownload({
				bucketId,
				fileId: envelope.signedDocumentFileId,
			}),
			storage.getFileDownload({
				bucketId,
				fileId: sealStorageId(envelope.signedDocumentFileId),
			}),
		]);
		const seal = JSON.parse(Buffer.from(sealBytes).toString("utf8"));
		const verified = verifyPdfSeal(Buffer.from(pdfBytes), seal);
		return { sealed: true, verified };
	} catch (error) {
		console.warn(
			"[esign] seal verification failed",
			error instanceof Error ? error.message : error,
		);
		return {
			sealed: false,
			verified: false,
			reason: "No integrity seal recorded for this document",
		};
	}
}

async function uploadSealedPdf(
	envelope: EsignEnvelope,
	bytes: Buffer,
): Promise<string> {
	const { storage } = await createAdminClient();
	const bucketId = appwriteConfig.bucketId;
	if (!bucketId) return envelope.documentFileId;

	const uploaded = await storage.createFile({
		bucketId,
		fileId: ID.unique(),
		file: InputFile.fromBuffer(bytes, `signed-${envelope.resourceId}.pdf`),
	});
	return uploaded.$id;
}
