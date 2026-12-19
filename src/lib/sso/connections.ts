/**
 * Per-org SSO and SCIM settings (sso_connections). One row per org.
 */

import { ID, Query } from "node-appwrite";
import type { PermissionKey } from "@/constants/permissions";
import { createAdminClient } from "@/lib/appwrite";
import { appwriteConfig } from "@/lib/appwrite/config";
import { type AuditActor, GovernanceError } from "@/lib/rbac/governance-http";
import { listAllRows } from "@/lib/rbac/paginate";
import {
	escalationErrorMessage,
	findUngrantablePermissions,
	isRoleVisibleToOrg,
} from "@/lib/rbac/role-guards";
import { getPermissionKeysByRole, getRole } from "@/lib/rbac/roles";
import { logAuditEvent } from "@/lib/services/audit-logger";
import {
	isRoleBlockedForScim,
	normalizeGroupRoleMapInput,
	parseGroupRoleMap,
	type ScimGroupMapping,
} from "@/lib/sso/scim-mapping";

export type SsoConnection = {
	$id?: string;
	orgId: string;
	ssoreadyOrganizationId: string | null;
	ssoreadyExternalId: string | null;
	enabled: boolean;
	scimEnabled: boolean;
	domains: string[];
	groupRoleMap: ScimGroupMapping[];
};

type SsoConnectionRow = Omit<SsoConnection, "groupRoleMap"> & {
	$id: string;
	groupRoleMap?: string | null;
};

const databaseId = () => appwriteConfig.databaseId || "default-db";
const tableId = () => appwriteConfig.ssoConnectionsCollectionId;

function fromRow(row: SsoConnectionRow): SsoConnection {
	return {
		$id: row.$id,
		orgId: row.orgId,
		ssoreadyOrganizationId: row.ssoreadyOrganizationId || null,
		ssoreadyExternalId: row.ssoreadyExternalId || null,
		enabled: Boolean(row.enabled),
		scimEnabled: Boolean(row.scimEnabled),
		domains: Array.isArray(row.domains) ? row.domains : [],
		groupRoleMap: parseGroupRoleMap(row.groupRoleMap),
	};
}

export function emptyConnection(orgId: string): SsoConnection {
	return {
		orgId,
		ssoreadyOrganizationId: null,
		ssoreadyExternalId: null,
		enabled: false,
		scimEnabled: false,
		domains: [],
		groupRoleMap: [],
	};
}

async function findRow(orgId: string): Promise<SsoConnectionRow | null> {
	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [Query.equal("orgId", orgId), Query.limit(1)],
	});
	return (result.rows[0] as unknown as SsoConnectionRow) ?? null;
}

export async function getSsoConnection(orgId: string): Promise<SsoConnection> {
	const row = await findRow(orgId);
	return row ? fromRow(row) : emptyConnection(orgId);
}

const DOMAIN_RE =
	/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeDomains(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	const out: string[] = [];
	for (const item of raw) {
		if (typeof item !== "string") continue;
		const domain = item.trim().toLowerCase().replace(/^@/, "");
		if (!domain) continue;
		if (!DOMAIN_RE.test(domain)) {
			throw new GovernanceError(400, `"${item}" is not a valid email domain.`);
		}
		if (!out.includes(domain)) out.push(domain);
	}
	if (out.length > 20) {
		throw new GovernanceError(400, "Add at most 20 email domains.");
	}
	return out;
}

function cleanId(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	const value = raw.trim();
	return value ? value.slice(0, 255) : null;
}

export async function saveSsoConnection(input: {
	orgId: string;
	body: Record<string, unknown>;
	actor: AuditActor;
	callerPermissions: readonly PermissionKey[];
}): Promise<SsoConnection> {
	const before = await getSsoConnection(input.orgId);
	const domains = normalizeDomains(input.body.domains);
	const mapResult = normalizeGroupRoleMapInput(input.body.groupRoleMap);
	if (!mapResult.ok) throw new GovernanceError(400, mapResult.error);

	const next: SsoConnection = {
		...before,
		ssoreadyOrganizationId: cleanId(input.body.ssoreadyOrganizationId),
		ssoreadyExternalId: cleanId(input.body.ssoreadyExternalId),
		enabled: input.body.enabled === true,
		scimEnabled: input.body.scimEnabled === true,
		domains,
		groupRoleMap: mapResult.value,
	};
	if (
		(next.enabled || next.scimEnabled) &&
		!next.ssoreadyOrganizationId &&
		!next.ssoreadyExternalId
	) {
		throw new GovernanceError(
			400,
			"Add the SSOReady organization ID before turning SSO or SCIM on.",
		);
	}
	if (next.enabled && next.domains.length === 0) {
		throw new GovernanceError(
			400,
			"Add at least one email domain so people can find their sign-in.",
		);
	}

	// A domain can only send people to one organization
	if (next.domains.length > 0) {
		const { tablesDB } = await createAdminClient();
		for (const domain of next.domains) {
			const clash = await tablesDB.listRows({
				databaseId: databaseId(),
				tableId: tableId(),
				queries: [
					Query.contains("domains", domain),
					Query.notEqual("orgId", input.orgId),
					Query.limit(1),
				],
			});
			if (clash.rows.length > 0) {
				throw new GovernanceError(
					409,
					`The domain ${domain} is already used by another organization.`,
				);
			}
		}
	}

	// Mapped roles: visible to this org, grantable by the caller, never admin
	const mappedRoleIds = [
		...new Set(next.groupRoleMap.flatMap((m) => m.roleIds)),
	];
	const keysByRole = await getPermissionKeysByRole(mappedRoleIds);
	for (const roleId of mappedRoleIds) {
		const role = await getRole(roleId);
		if (!role || !isRoleVisibleToOrg(role, input.orgId)) {
			throw new GovernanceError(404, "Role not found");
		}
		if (isRoleBlockedForScim(roleId, keysByRole[roleId] ?? [])) {
			throw new GovernanceError(
				400,
				`"${role.name}" can manage access, so directory sync cannot assign it. Assign it to people by hand.`,
			);
		}
	}
	const missing = findUngrantablePermissions(
		input.callerPermissions,
		mappedRoleIds.flatMap((id) => keysByRole[id] ?? []),
	);
	if (missing.length > 0) {
		throw new GovernanceError(403, escalationErrorMessage(missing));
	}

	const data = {
		orgId: input.orgId,
		ssoreadyOrganizationId: next.ssoreadyOrganizationId,
		ssoreadyExternalId: next.ssoreadyExternalId,
		enabled: next.enabled,
		scimEnabled: next.scimEnabled,
		domains: next.domains,
		groupRoleMap: JSON.stringify(next.groupRoleMap),
		updatedBy: input.actor.id,
	};
	const { tablesDB } = await createAdminClient();
	if (before.$id) {
		await tablesDB.updateRow({
			databaseId: databaseId(),
			tableId: tableId(),
			rowId: before.$id,
			data,
		});
	} else {
		const row = await tablesDB.createRow({
			databaseId: databaseId(),
			tableId: tableId(),
			rowId: ID.unique(),
			data,
		});
		next.$id = row.$id;
	}

	const fmtMap = (m: ScimGroupMapping[]) =>
		m.map((x) => `${x.scimGroup}=>${x.roleIds.join("+")}`).join("; ") || "none";
	await logAuditEvent({
		event_id: "sso_connection_saved",
		event_title: "SSO and SCIM settings saved",
		action: before.$id ? "update" : "create",
		source: "caalm",
		user_id: input.actor.id,
		user_name: input.actor.name,
		user_email: input.actor.email,
		orgId: input.orgId,
		status: "success",
		module: "governance",
		target_type: "sso_connection",
		target_id: input.orgId,
		target_label: "SSO and SCIM",
		summary: `${input.actor.name} updated single sign-on settings`,
		changes: [
			{ field: "enabled", before: before.enabled, after: next.enabled },
			{
				field: "scimEnabled",
				before: before.scimEnabled,
				after: next.scimEnabled,
			},
			{
				field: "domains",
				before: before.domains.join(", ") || "none",
				after: next.domains.join(", ") || "none",
			},
			{
				field: "ssoreadyOrganizationId",
				before: before.ssoreadyOrganizationId,
				after: next.ssoreadyOrganizationId,
			},
			{
				field: "ssoreadyExternalId",
				before: before.ssoreadyExternalId,
				after: next.ssoreadyExternalId,
			},
			{
				field: "groupRoleMap",
				before: fmtMap(before.groupRoleMap),
				after: fmtMap(next.groupRoleMap),
			},
		],
	});
	return next;
}

/** The enabled connection that owns an email domain, if any. */
export async function findConnectionByDomain(
	domain: string,
): Promise<SsoConnection | null> {
	const { tablesDB } = await createAdminClient();
	const result = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [
			Query.contains("domains", domain.toLowerCase()),
			Query.equal("enabled", true),
			Query.limit(2),
		],
	});
	// Two orgs claiming one domain is ambiguous; refuse rather than guess
	if (result.rows.length !== 1) return null;
	return fromRow(result.rows[0] as unknown as SsoConnectionRow);
}

/** The connection a redeemed SAML login belongs to. */
export async function findConnectionForSsoReadyOrg(ref: {
	organizationId?: string;
	organizationExternalId?: string;
}): Promise<SsoConnection | null> {
	const { tablesDB } = await createAdminClient();
	const queries: string[] = [];
	if (ref.organizationId) {
		queries.push(Query.equal("ssoreadyOrganizationId", ref.organizationId));
	}
	if (ref.organizationExternalId) {
		queries.push(Query.equal("ssoreadyExternalId", ref.organizationExternalId));
	}
	if (queries.length === 0) return null;
	const result = await tablesDB.listRows({
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [
			queries.length === 1 ? queries[0] : Query.or(queries),
			Query.limit(2),
		],
	});
	if (result.rows.length !== 1) return null;
	return fromRow(result.rows[0] as unknown as SsoConnectionRow);
}

export async function listScimEnabledConnections(): Promise<SsoConnection[]> {
	const { tablesDB } = await createAdminClient();
	const rows = await listAllRows<SsoConnectionRow>(tablesDB, {
		databaseId: databaseId(),
		tableId: tableId(),
		queries: [Query.equal("scimEnabled", true)],
	});
	return rows.map(fromRow);
}
