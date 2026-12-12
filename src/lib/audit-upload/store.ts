import { ID, Query } from "node-appwrite";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { computeCapCloseState } from "./caps";
import type {
	AuditCapEvidenceAttachment,
	AuditCapRecord,
	AuditCapStatus,
	AuditCapTask,
	AuditCitation,
	AuditDocumentRecord,
	AuditDocumentStatus,
	AuditFeedbackRecord,
	AuditFindingRecord,
	AuditFindingStatus,
	AuditResponseStance,
	ControlDeficiencyType,
	ProcessingLogEntry,
} from "./types";

type FindingExtras = {
	findingCode?: string | null;
	managementResponse?: string | null;
	monetaryImpactUsd?: number | null;
	controlDeficiencyType?: ControlDeficiencyType | null;
	correctionObligations?: string[];
	responseStance?: AuditResponseStance | null;
	responseCommittedDate?: string | null;
	responseAuditor?: string | null;
	responseSourceRef?: string | null;
};

function packCitations(
	citations: AuditCitation[],
	extras: FindingExtras,
): string | null {
	return stringify({ quotes: citations, extras });
}

function unpackCitations(value: unknown): {
	citations: AuditCitation[];
	extras: FindingExtras;
} {
	const parsed = parseJson<unknown>(value, []);
	if (Array.isArray(parsed)) {
		return { citations: parsed as AuditCitation[], extras: {} };
	}
	if (parsed && typeof parsed === "object") {
		const record = parsed as {
			quotes?: AuditCitation[];
			extras?: FindingExtras;
		};
		return {
			citations: Array.isArray(record.quotes) ? record.quotes : [],
			extras: record.extras ?? {},
		};
	}
	return { citations: [], extras: {} };
}

function db() {
	const id = appwriteConfig.databaseId;
	if (!id) throw new Error("Appwrite database is not configured");
	return id;
}

function documentsId() {
	return appwriteConfig.auditDocumentsCollectionId;
}

function findingsId() {
	return appwriteConfig.auditFindingsCollectionId;
}

function capsId() {
	return appwriteConfig.auditCorrectiveActionsCollectionId;
}

function feedbackId() {
	return appwriteConfig.auditFeedbackCollectionId;
}

function parseJson<T>(value: unknown, fallback: T): T {
	if (value == null || value === "") return fallback;
	if (typeof value === "object") return value as T;
	if (typeof value !== "string") return fallback;
	try {
		return JSON.parse(value) as T;
	} catch {
		return fallback;
	}
}

function stringify(value: unknown): string | null {
	if (value == null) return null;
	return JSON.stringify(value);
}

export function mapDocument(row: Record<string, unknown>): AuditDocumentRecord {
	return {
		$id: String(row.$id),
		orgId: String(row.orgId),
		uploadedBy: String(row.uploadedBy),
		fileName: String(row.fileName),
		mimeType: String(row.mimeType ?? ""),
		fileSize: Number(row.fileSize ?? 0),
		storageFileId: String(row.storageFileId ?? ""),
		contentHash: String(row.contentHash ?? ""),
		status: String(row.status) as AuditDocumentStatus,
		processingLog: parseJson(row.processingLog, []),
		summary: row.summary ? String(row.summary) : null,
		metadata: parseJson(row.metadata, null),
		errorMessage: row.errorMessage ? String(row.errorMessage) : null,
		deletedAt: row.deletedAt ? String(row.deletedAt) : null,
		$createdAt: row.$createdAt ? String(row.$createdAt) : undefined,
		$updatedAt: row.$updatedAt ? String(row.$updatedAt) : undefined,
	};
}

export function mapFinding(row: Record<string, unknown>): AuditFindingRecord {
	const packed = unpackCitations(row.citations);
	return {
		$id: String(row.$id),
		orgId: String(row.orgId),
		documentId: String(row.documentId),
		title: String(row.title),
		description: String(row.description ?? ""),
		frameworkRefs: parseJson(row.frameworkRefs, []),
		severityReported:
			(row.severityReported as AuditFindingRecord["severityReported"]) ?? null,
		severityComputed:
			(row.severityComputed as AuditFindingRecord["severityComputed"]) ??
			"medium",
		likelihood: Number(row.likelihood ?? 3),
		impact: Number(row.impact ?? 3),
		riskScore: Number(row.riskScore ?? 9),
		confidence: Number(row.confidence ?? 0.5),
		citations: packed.citations,
		citationCheckPassed: Boolean(row.citationCheckPassed),
		findingCode: packed.extras.findingCode ?? null,
		managementResponse: packed.extras.managementResponse ?? null,
		monetaryImpactUsd: (() => {
			if (packed.extras.monetaryImpactUsd == null) return null;
			const money = Number(packed.extras.monetaryImpactUsd);
			return Number.isFinite(money) ? money : null;
		})(),
		controlDeficiencyType: packed.extras.controlDeficiencyType ?? null,
		correctionObligations: packed.extras.correctionObligations ?? [],
		responseStance: packed.extras.responseStance ?? null,
		responseCommittedDate: packed.extras.responseCommittedDate ?? null,
		responseAuditor: packed.extras.responseAuditor ?? null,
		responseSourceRef: packed.extras.responseSourceRef ?? null,
		findingKey: String(row.findingKey ?? ""),
		isRepeat: Boolean(row.isRepeat),
		repeatOfFindingId: row.repeatOfFindingId
			? String(row.repeatOfFindingId)
			: null,
		status: String(row.status) as AuditFindingStatus,
		reconciliation: parseJson(row.reconciliation, null),
		disputeReason: row.disputeReason ? String(row.disputeReason) : null,
		riskAcceptanceReason: row.riskAcceptanceReason
			? String(row.riskAcceptanceReason)
			: null,
		riskAcceptedBy: row.riskAcceptedBy ? String(row.riskAcceptedBy) : null,
		riskAcceptedAt: row.riskAcceptedAt ? String(row.riskAcceptedAt) : null,
		$createdAt: row.$createdAt ? String(row.$createdAt) : undefined,
		$updatedAt: row.$updatedAt ? String(row.$updatedAt) : undefined,
	};
}

export function mapCap(row: Record<string, unknown>): AuditCapRecord {
	const attachments = parseJson<AuditCapEvidenceAttachment[]>(
		row.evidenceAttachments,
		[],
	);
	const tasks = parseJson<AuditCapTask[]>(row.tasks, []);
	const safeTasks = Array.isArray(tasks) ? tasks : [];
	const { canClose, closeBlocker } = computeCapCloseState(safeTasks);
	return {
		$id: String(row.$id),
		orgId: String(row.orgId),
		documentId: String(row.documentId),
		findingId: String(row.findingId),
		title: String(row.title),
		rootCause: String(row.rootCause ?? ""),
		assigneeId: row.assigneeId ? String(row.assigneeId) : null,
		status: String(row.status) as AuditCapStatus,
		dueAt: String(row.dueAt),
		escalationTier: Number(row.escalationTier ?? 0),
		verificationEvidence: row.verificationEvidence
			? String(row.verificationEvidence)
			: null,
		evidenceAttachments: Array.isArray(attachments) ? attachments : [],
		tasks: safeTasks,
		closedAt: row.closedAt ? String(row.closedAt) : null,
		canClose,
		closeBlocker,
		$createdAt: row.$createdAt ? String(row.$createdAt) : undefined,
		$updatedAt: row.$updatedAt ? String(row.$updatedAt) : undefined,
	};
}

export async function findDocumentByHash(
	orgId: string,
	contentHash: string,
): Promise<AuditDocumentRecord | null> {
	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: db(),
		tableId: documentsId(),
		queries: [
			Query.equal("orgId", orgId),
			Query.equal("contentHash", contentHash),
			Query.limit(5),
		],
	});
	const mapped = result.rows
		.map((row) => mapDocument(row as unknown as Record<string, unknown>))
		.find((doc) => !doc.deletedAt);
	return mapped ?? null;
}

export async function createAuditDocument(
	data: Omit<AuditDocumentRecord, "$id" | "$createdAt" | "$updatedAt">,
): Promise<AuditDocumentRecord> {
	const { tablesDB } = await createAdminClient();
	const created = await tablesDB.createRow({
		databaseId: db(),
		tableId: documentsId(),
		rowId: ID.unique(),
		data: {
			orgId: data.orgId,
			uploadedBy: data.uploadedBy,
			fileName: data.fileName,
			mimeType: data.mimeType,
			fileSize: data.fileSize,
			storageFileId: data.storageFileId,
			contentHash: data.contentHash,
			status: data.status,
			processingLog: stringify(data.processingLog),
			summary: data.summary,
			metadata: stringify(data.metadata),
			errorMessage: data.errorMessage,
			deletedAt: data.deletedAt,
		},
	});
	return mapDocument(created as unknown as Record<string, unknown>);
}

export async function getAuditDocument(
	orgId: string,
	id: string,
	options?: { includeDeleted?: boolean },
): Promise<AuditDocumentRecord | null> {
	const { tablesDB } = await createAdminClient();
	try {
		const row = await tablesDB.getRow({
			databaseId: db(),
			tableId: documentsId(),
			rowId: id,
		});
		const mapped = mapDocument(row as unknown as Record<string, unknown>);
		if (mapped.orgId !== orgId) return null;
		if (mapped.deletedAt && !options?.includeDeleted) return null;
		return mapped;
	} catch {
		return null;
	}
}

export type AuditDocumentListScope = "active" | "removed";

export async function listAuditDocuments(
	orgId: string,
	limitOrOptions:
		| number
		| { limit?: number; scope?: AuditDocumentListScope } = 50,
): Promise<AuditDocumentRecord[]> {
	const limit =
		typeof limitOrOptions === "number"
			? limitOrOptions
			: (limitOrOptions.limit ?? 50);
	const scope =
		typeof limitOrOptions === "number"
			? "active"
			: (limitOrOptions.scope ?? "active");

	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: db(),
		tableId: documentsId(),
		queries: [
			Query.equal("orgId", orgId),
			Query.orderDesc("$createdAt"),
			Query.limit(limit),
		],
	});
	return result.rows
		.map((row) => mapDocument(row as unknown as Record<string, unknown>))
		.filter((doc) =>
			scope === "removed" ? Boolean(doc.deletedAt) : !doc.deletedAt,
		);
}

export async function updateAuditDocument(
	id: string,
	patch: Partial<
		Pick<
			AuditDocumentRecord,
			| "status"
			| "processingLog"
			| "summary"
			| "metadata"
			| "errorMessage"
			| "deletedAt"
		>
	>,
): Promise<AuditDocumentRecord> {
	const { tablesDB } = await createAdminClient();
	const data: Record<string, unknown> = {};
	if (patch.status) data.status = patch.status;
	if (patch.processingLog) data.processingLog = stringify(patch.processingLog);
	if (patch.summary !== undefined) data.summary = patch.summary;
	if (patch.metadata !== undefined) data.metadata = stringify(patch.metadata);
	if (patch.errorMessage !== undefined) data.errorMessage = patch.errorMessage;
	if (patch.deletedAt !== undefined) data.deletedAt = patch.deletedAt;
	const updated = await tablesDB.updateRow({
		databaseId: db(),
		tableId: documentsId(),
		rowId: id,
		data,
	});
	return mapDocument(updated as unknown as Record<string, unknown>);
}

export async function appendProcessingLog(
	id: string,
	current: ProcessingLogEntry[],
	entry: ProcessingLogEntry,
	status?: AuditDocumentStatus,
): Promise<ProcessingLogEntry[]> {
	const next = [...current, entry];
	await updateAuditDocument(id, {
		processingLog: next,
		...(status ? { status } : {}),
	});
	return next;
}

export async function createFinding(
	data: Omit<AuditFindingRecord, "$id" | "$createdAt" | "$updatedAt">,
): Promise<AuditFindingRecord> {
	const { tablesDB } = await createAdminClient();
	const created = await tablesDB.createRow({
		databaseId: db(),
		tableId: findingsId(),
		rowId: ID.unique(),
		data: {
			orgId: data.orgId,
			documentId: data.documentId,
			title: data.title,
			description: data.description,
			frameworkRefs: stringify(data.frameworkRefs),
			severityReported: data.severityReported,
			severityComputed: data.severityComputed,
			likelihood: data.likelihood,
			impact: data.impact,
			riskScore: data.riskScore,
			confidence: data.confidence,
			citations: packCitations(data.citations, {
				findingCode: data.findingCode,
				managementResponse: data.managementResponse,
				monetaryImpactUsd: data.monetaryImpactUsd,
				controlDeficiencyType: data.controlDeficiencyType,
				correctionObligations: data.correctionObligations,
				responseStance: data.responseStance,
				responseCommittedDate: data.responseCommittedDate,
				responseAuditor: data.responseAuditor,
				responseSourceRef: data.responseSourceRef,
			}),
			citationCheckPassed: data.citationCheckPassed,
			findingKey: data.findingKey,
			isRepeat: data.isRepeat,
			repeatOfFindingId: data.repeatOfFindingId,
			status: data.status,
			reconciliation: stringify(data.reconciliation),
			disputeReason: data.disputeReason,
			riskAcceptanceReason: data.riskAcceptanceReason,
			riskAcceptedBy: data.riskAcceptedBy,
			riskAcceptedAt: data.riskAcceptedAt,
		},
	});
	return mapFinding(created as unknown as Record<string, unknown>);
}

export async function getFinding(
	orgId: string,
	id: string,
): Promise<AuditFindingRecord | null> {
	const { tablesDB } = await createAdminClient();
	try {
		const row = await tablesDB.getRow({
			databaseId: db(),
			tableId: findingsId(),
			rowId: id,
		});
		const mapped = mapFinding(row as unknown as Record<string, unknown>);
		return mapped.orgId === orgId ? mapped : null;
	} catch {
		return null;
	}
}

export async function listFindings(filters: {
	orgId: string;
	documentId?: string;
	status?: AuditFindingStatus;
	limit?: number;
}): Promise<AuditFindingRecord[]> {
	const { tablesDB } = await createAdminClient();
	const queries = [
		Query.equal("orgId", filters.orgId),
		Query.orderDesc("$createdAt"),
		Query.limit(filters.limit ?? 100),
	];
	if (filters.documentId)
		queries.push(Query.equal("documentId", filters.documentId));
	if (filters.status) queries.push(Query.equal("status", filters.status));
	const result = await tablesDB.listRows({
		databaseId: db(),
		tableId: findingsId(),
		queries,
	});
	return result.rows.map((row) =>
		mapFinding(row as unknown as Record<string, unknown>),
	);
}

export async function updateFinding(
	id: string,
	patch: Partial<
		Pick<
			AuditFindingRecord,
			| "status"
			| "reconciliation"
			| "disputeReason"
			| "riskAcceptanceReason"
			| "riskAcceptedBy"
			| "riskAcceptedAt"
		>
	>,
): Promise<AuditFindingRecord> {
	const { tablesDB } = await createAdminClient();
	const data: Record<string, unknown> = {};
	if (patch.status) data.status = patch.status;
	if (patch.reconciliation !== undefined) {
		data.reconciliation = stringify(patch.reconciliation);
	}
	if (patch.disputeReason !== undefined)
		data.disputeReason = patch.disputeReason;
	if (patch.riskAcceptanceReason !== undefined) {
		data.riskAcceptanceReason = patch.riskAcceptanceReason;
	}
	if (patch.riskAcceptedBy !== undefined)
		data.riskAcceptedBy = patch.riskAcceptedBy;
	if (patch.riskAcceptedAt !== undefined)
		data.riskAcceptedAt = patch.riskAcceptedAt;
	const updated = await tablesDB.updateRow({
		databaseId: db(),
		tableId: findingsId(),
		rowId: id,
		data,
	});
	return mapFinding(updated as unknown as Record<string, unknown>);
}

export async function createCap(
	data: Omit<
		AuditCapRecord,
		"$id" | "$createdAt" | "$updatedAt" | "canClose" | "closeBlocker"
	>,
): Promise<AuditCapRecord> {
	const { tablesDB } = await createAdminClient();
	const created = await tablesDB.createRow({
		databaseId: db(),
		tableId: capsId(),
		rowId: ID.unique(),
		data: {
			orgId: data.orgId,
			documentId: data.documentId,
			findingId: data.findingId,
			title: data.title,
			rootCause: data.rootCause,
			assigneeId: data.assigneeId,
			status: data.status,
			dueAt: data.dueAt,
			escalationTier: data.escalationTier,
			verificationEvidence: data.verificationEvidence,
			evidenceAttachments: stringify(data.evidenceAttachments ?? []),
			tasks: stringify(data.tasks ?? []),
			closedAt: data.closedAt,
		},
	});
	return mapCap(created as unknown as Record<string, unknown>);
}

export async function getCap(
	orgId: string,
	id: string,
): Promise<AuditCapRecord | null> {
	const { tablesDB } = await createAdminClient();
	try {
		const row = await tablesDB.getRow({
			databaseId: db(),
			tableId: capsId(),
			rowId: id,
		});
		const mapped = mapCap(row as unknown as Record<string, unknown>);
		return mapped.orgId === orgId ? mapped : null;
	} catch {
		return null;
	}
}

export async function listCaps(filters: {
	orgId: string;
	documentId?: string;
	status?: AuditCapStatus;
	limit?: number;
}): Promise<AuditCapRecord[]> {
	const { tablesDB } = await createAdminClient();
	const queries = [
		Query.equal("orgId", filters.orgId),
		Query.orderDesc("$createdAt"),
		Query.limit(filters.limit ?? 200),
	];
	if (filters.documentId)
		queries.push(Query.equal("documentId", filters.documentId));
	if (filters.status) queries.push(Query.equal("status", filters.status));
	const result = await tablesDB.listRows({
		databaseId: db(),
		tableId: capsId(),
		queries,
	});
	return result.rows.map((row) =>
		mapCap(row as unknown as Record<string, unknown>),
	);
}

export async function updateCap(
	id: string,
	patch: Partial<
		Pick<
			AuditCapRecord,
			| "assigneeId"
			| "status"
			| "dueAt"
			| "escalationTier"
			| "verificationEvidence"
			| "evidenceAttachments"
			| "tasks"
			| "closedAt"
			| "rootCause"
		>
	>,
): Promise<AuditCapRecord> {
	const { tablesDB } = await createAdminClient();
	const payload: Record<string, unknown> = { ...patch };
	if (patch.evidenceAttachments !== undefined) {
		payload.evidenceAttachments = stringify(patch.evidenceAttachments);
	}
	if (patch.tasks !== undefined) {
		payload.tasks = stringify(patch.tasks);
	}
	const updated = await tablesDB.updateRow({
		databaseId: db(),
		tableId: capsId(),
		rowId: id,
		data: payload,
	});
	return mapCap(updated as unknown as Record<string, unknown>);
}

export async function listOpenCapsAllOrgs(
	limit = 200,
): Promise<AuditCapRecord[]> {
	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: db(),
		tableId: capsId(),
		queries: [
			Query.equal("status", ["open", "in_progress", "escalated", "overdue"]),
			Query.limit(limit),
		],
	});
	return result.rows.map((row) =>
		mapCap(row as unknown as Record<string, unknown>),
	);
}

export async function createFeedback(
	data: Omit<AuditFeedbackRecord, "$id" | "$createdAt">,
): Promise<AuditFeedbackRecord> {
	const { tablesDB } = await createAdminClient();
	const created = await tablesDB.createRow({
		databaseId: db(),
		tableId: feedbackId(),
		rowId: ID.unique(),
		data: {
			orgId: data.orgId,
			documentId: data.documentId,
			report: stringify(data.report),
		},
	});
	return {
		$id: created.$id,
		orgId: data.orgId,
		documentId: data.documentId,
		report: data.report,
		$createdAt: created.$createdAt,
	};
}

export async function getFeedbackForDocument(
	orgId: string,
	documentId: string,
): Promise<AuditFeedbackRecord | null> {
	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: db(),
		tableId: feedbackId(),
		queries: [
			Query.equal("orgId", orgId),
			Query.equal("documentId", documentId),
			Query.orderDesc("$createdAt"),
			Query.limit(1),
		],
	});
	const row = result.rows[0];
	if (!row) return null;
	return {
		$id: row.$id,
		orgId: String(row.orgId),
		documentId: String(row.documentId),
		report: parseJson(row.report, {}),
		$createdAt: row.$createdAt,
	};
}

export async function softDeleteDocumentChildren(
	orgId: string,
	documentId: string,
): Promise<void> {
	const findings = await listFindings({ orgId, documentId, limit: 200 });
	const caps = await listCaps({ orgId, documentId, limit: 200 });
	const { tablesDB } = await createAdminClient();
	await Promise.all([
		...findings.map((finding) =>
			tablesDB.updateRow({
				databaseId: db(),
				tableId: findingsId(),
				rowId: finding.$id,
				data: { status: "closed" },
			}),
		),
		...caps.map((cap) =>
			tablesDB.updateRow({
				databaseId: db(),
				tableId: capsId(),
				rowId: cap.$id,
				data: {
					status: "closed",
					closedAt: new Date().toISOString(),
				},
			}),
		),
	]);
}
