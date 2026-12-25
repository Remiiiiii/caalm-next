/**
 * Phase 3 governance: groups, temporary access, scoped rules, access
 * reviews, SCIM mapping, the Enterprise gate, and supporting helpers.
 */

import { describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/constants/permissions";
import {
	isAssignmentActive,
	laterExpiry,
	parseExpiresAtInput,
	secondsUntilEarliestExpiry,
} from "@/lib/rbac/access-expiry";
import {
	buildAccessReviewCsv,
	buildReviewItems,
	closeBlocker,
	countNarrowlyHeldPermissions,
	csvCell,
	holderIdsForRole,
	holdersByPermission,
	isSelfReview,
	isSelfReviewEscalated,
	rankReviewedPermissionKeys,
	rolesGrantingAny,
	SELF_REVIEW_ESCALATION_NOTE,
	snapshotAfterRevocations,
	summarizeReview,
	uniqueHolderCount,
} from "@/lib/rbac/access-review-logic";
import {
	buildAccessReviewPdf,
	pdfSafeText,
} from "@/lib/rbac/access-review-pdf";
import {
	type AccessSnapshot,
	effectiveAssignmentsFromSnapshot,
	mergeRoleGrants,
} from "@/lib/rbac/group-grants";
import {
	buildScopeRuleQueries,
	contractPassesRules,
	normalizeScopeRuleInput,
	type QueryBuilders,
	type ScopeRule,
	selectApplicableRules,
} from "@/lib/rbac/scope-rule-logic";
import { planUserRoleRowChanges } from "@/lib/rbac/user-role-rows";
import { canUseEnterpriseSso } from "@/lib/sso/entitlement";
import { emailDomain, safeReturnPath } from "@/lib/sso/return-path";
import {
	isRoleBlockedForScim,
	normalizeGroupRoleMapInput,
	parseGroupRoleMap,
	planScimSync,
} from "@/lib/sso/scim-mapping";
import {
	createSsoReadyClient,
	SsoReadyConfigError,
} from "@/lib/sso/ssoready-client";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const PAST = "2026-12-17T12:00:00.000Z";
const SOON = "2026-12-18T13:00:00.000Z";
const LATER = "2027-01-18T12:00:00.000Z";

describe("temporary access (expiry cutoff)", () => {
	it("treats missing expiry as permanent and past expiry as ended", () => {
		expect(isAssignmentActive(null, NOW)).toBe(true);
		expect(isAssignmentActive(undefined, NOW)).toBe(true);
		expect(isAssignmentActive(SOON, NOW)).toBe(true);
		expect(isAssignmentActive(PAST, NOW)).toBe(false);
		expect(isAssignmentActive(NOW.toISOString(), NOW)).toBe(false);
	});

	it("fails closed on an unreadable expiry", () => {
		expect(isAssignmentActive("not-a-date", NOW)).toBe(false);
	});

	it("validates end dates from requests", () => {
		expect(parseExpiresAtInput(null, NOW)).toEqual({ ok: true, value: null });
		expect(parseExpiresAtInput("", NOW)).toEqual({ ok: true, value: null });
		expect(parseExpiresAtInput(SOON, NOW)).toEqual({ ok: true, value: SOON });
		expect(parseExpiresAtInput(PAST, NOW).ok).toBe(false);
		expect(parseExpiresAtInput("2028-06-01T00:00:00Z", NOW).ok).toBe(false);
		expect(parseExpiresAtInput(42, NOW).ok).toBe(false);
	});

	it("caps permission cache life at the earliest expiry", () => {
		expect(secondsUntilEarliestExpiry([null, LATER, SOON], NOW)).toBe(3600);
		expect(secondsUntilEarliestExpiry([null, PAST], NOW)).toBeNull();
	});

	it("prefers permanent access when two sources overlap", () => {
		expect(laterExpiry(SOON, null)).toBeNull();
		expect(laterExpiry(SOON, LATER)).toBe(LATER);
	});
});

describe("group union", () => {
	it("merges direct roles and group roles, dropping expired sources", () => {
		const grants = mergeRoleGrants({
			now: NOW,
			direct: [
				{ userId: "u1", roleId: "role_viewer" },
				{ userId: "u1", roleId: "role_old", expiresAt: PAST },
			],
			memberships: [
				{ userId: "u1", groupId: "g_legal", expiresAt: SOON },
				{ userId: "u1", groupId: "g_gone", expiresAt: PAST },
			],
			groupRoles: [
				{ groupId: "g_legal", roleId: "role_legal" },
				{ groupId: "g_legal", roleId: "role_viewer" },
				{ groupId: "g_gone", roleId: "role_finance" },
			],
		});
		const byRole = Object.fromEntries(grants.map((g) => [g.roleId, g]));
		expect(Object.keys(byRole).sort()).toEqual(["role_legal", "role_viewer"]);
		expect(byRole.role_viewer).toMatchObject({
			direct: true,
			viaGroupIds: ["g_legal"],
			expiresAt: null,
		});
		expect(byRole.role_legal).toMatchObject({
			direct: false,
			viaGroupIds: ["g_legal"],
			expiresAt: SOON,
		});
	});

	it("counts group-granted roles in org-wide assignments (last-admin guard)", () => {
		const snapshot: AccessSnapshot = {
			direct: [{ userId: "u1", roleId: "role_viewer" }],
			memberships: [{ userId: "u2", groupId: "g_admins" }],
			groupRoles: [{ groupId: "g_admins", roleId: "role_org_admin" }],
		};
		expect(effectiveAssignmentsFromSnapshot(snapshot, NOW)).toEqual([
			{ userId: "u1", roleId: "role_viewer" },
			{ userId: "u2", roleId: "role_org_admin" },
		]);
	});
});

describe("role assignment row planning", () => {
	it("keeps end dates on untouched roles and sets them on new ones", () => {
		const plan = planUserRoleRowChanges({
			now: NOW,
			existing: [
				{ $id: "r1", roleId: "role_a", expiresAt: LATER },
				{ $id: "r2", roleId: "role_b" },
				{ $id: "r3", roleId: "role_b" },
				{ $id: "r4", roleId: "role_c", expiresAt: PAST },
			],
			nextRoleIds: ["role_a", "role_b", "role_c", "role_d"],
			touchedRoleIds: ["role_c", "role_d"],
			expiresAt: SOON,
		});
		expect(plan.deleteRowIds.sort()).toEqual(["r3", "r4"]);
		expect(plan.updates).toEqual([]);
		expect(plan.creates).toEqual([
			{ roleId: "role_c", expiresAt: SOON },
			{ roleId: "role_d", expiresAt: SOON },
		]);
	});

	it("updates the end date of a role named again in the request", () => {
		const plan = planUserRoleRowChanges({
			now: NOW,
			existing: [{ $id: "r1", roleId: "role_a", expiresAt: SOON }],
			nextRoleIds: ["role_a"],
			touchedRoleIds: ["role_a"],
			expiresAt: null,
		});
		expect(plan.updates).toEqual([{ rowId: "r1", expiresAt: null }]);
		expect(plan.creates).toEqual([]);
	});
});

const fakeQ: QueryBuilders = {
	equal: (a, v) => `eq(${a},${v.join("|")})`,
	notEqual: (a, v) => `ne(${a},${v.join("|")})`,
	and: (q) => `and(${q.join(";")})`,
	or: (q) => `or(${q.join(";")})`,
};

const rule = (over: Partial<ScopeRule>): ScopeRule => ({
	subjectType: "role",
	subjectId: "role_legal",
	departments: [],
	jurisdictions: [],
	excludedClassifications: [],
	...over,
});

describe("scoped access rules", () => {
	it("validates rule input", () => {
		expect(
			normalizeScopeRuleInput({
				departments: [" Legal ", "legal", "Finance"],
				excludedClassifications: ["Restricted"],
			}),
		).toEqual({
			ok: true,
			value: {
				departments: ["Legal", "Finance"],
				jurisdictions: [],
				excludedClassifications: ["restricted"],
			},
		});
		expect(
			normalizeScopeRuleInput({ excludedClassifications: ["secret"] }).ok,
		).toBe(false);
	});

	it("does not narrow when any contract grant has no rule", () => {
		const result = selectApplicableRules({
			grants: [
				{
					roleId: "role_legal",
					expiresAt: null,
					direct: true,
					viaGroupIds: [],
				},
				{
					roleId: "role_viewer",
					expiresAt: null,
					direct: true,
					viaGroupIds: [],
				},
			],
			contractRoleIds: new Set(["role_legal", "role_viewer"]),
			rules: [rule({ departments: ["Legal"] })],
		});
		expect(result).toEqual({ restricted: false });
	});

	it("ignores roles without contract access when deciding", () => {
		const result = selectApplicableRules({
			grants: [
				{
					roleId: "role_legal",
					expiresAt: null,
					direct: true,
					viaGroupIds: [],
				},
				{ roleId: "role_hr", expiresAt: null, direct: true, viaGroupIds: [] },
			],
			contractRoleIds: new Set(["role_legal"]),
			rules: [rule({ departments: ["Legal"] })],
		});
		expect(result.restricted).toBe(true);
	});

	it("uses the group's rule for roles that come through a group", () => {
		const groupRule = rule({
			subjectType: "group",
			subjectId: "g_emea",
			jurisdictions: ["EU"],
		});
		const result = selectApplicableRules({
			grants: [
				{
					roleId: "role_legal",
					expiresAt: null,
					direct: false,
					viaGroupIds: ["g_emea"],
				},
			],
			contractRoleIds: new Set(["role_legal"]),
			rules: [rule({ departments: ["Legal"] }), groupRule],
		});
		expect(result).toEqual({ restricted: true, rules: [groupRule] });
	});

	it("builds queries: one rule ANDs, several rules OR as a union", () => {
		const one = buildScopeRuleQueries(
			[
				{
					departments: ["Legal"],
					allowedContractIds: null,
					excludedContractIds: ["c9"],
				},
			],
			fakeQ,
		);
		expect(one).toEqual(["eq(department,Legal)", "ne($id,c9)"]);

		const two = buildScopeRuleQueries(
			[
				{
					departments: ["Legal"],
					allowedContractIds: null,
					excludedContractIds: [],
				},
				{
					departments: [],
					allowedContractIds: ["c1", "c2"],
					excludedContractIds: ["c2"],
				},
			],
			fakeQ,
		);
		expect(two).toEqual([
			"or(eq(department,Legal);and(eq($id,c1|c2);ne($id,c2)))",
		]);
	});

	it("allows nothing when a jurisdiction rule matches no contract", () => {
		const queries = buildScopeRuleQueries(
			[{ departments: [], allowedContractIds: [], excludedContractIds: [] }],
			fakeQ,
		);
		expect(queries).toEqual(["eq($id,scope0none)"]);
	});

	it("checks single contracts the same way", () => {
		const rules = [
			{
				departments: ["Legal"],
				allowedContractIds: null,
				excludedContractIds: ["c_secret"],
			},
		];
		expect(contractPassesRules({ $id: "c1", department: "Legal" }, rules)).toBe(
			true,
		);
		expect(
			contractPassesRules({ $id: "c_secret", department: "Legal" }, rules),
		).toBe(false);
		expect(contractPassesRules({ $id: "c2", department: "Sales" }, rules)).toBe(
			false,
		);
	});
});

describe("access reviews", () => {
	const snapshot: AccessSnapshot = {
		direct: [
			{ userId: "u1", roleId: "role_admin" },
			{ userId: "u2", roleId: "role_viewer" },
			{ userId: "u3", roleId: "role_admin", expiresAt: PAST },
		],
		memberships: [{ userId: "u4", groupId: "g_ops" }],
		groupRoles: [{ groupId: "g_ops", roleId: "role_admin" }],
	};

	it("finds roles by permission, honoring implications", () => {
		const roles = rolesGrantingAny(
			{
				role_admin: [PERMISSIONS.ROLES.MANAGE],
				role_viewer: [PERMISSIONS.CONTRACTS.VIEW],
			},
			[PERMISSIONS.ROLES.VIEW],
		);
		expect([...roles]).toEqual(["role_admin"]);
	});

	it("snapshots current holders, direct and through groups", () => {
		expect(buildReviewItems(snapshot, new Set(["role_admin"]), NOW)).toEqual([
			{ userId: "u1", roleId: "role_admin", viaGroupId: null },
			{ userId: "u4", roleId: "role_admin", viaGroupId: "g_ops" },
		]);
	});

	it("counts unique current holders per permission, skipping expired grants", () => {
		const holderIds = holdersByPermission(
			snapshot,
			{
				role_admin: [PERMISSIONS.ROLES.MANAGE],
				role_viewer: [PERMISSIONS.CONTRACTS.VIEW],
			},
			[PERMISSIONS.ROLES.MANAGE, PERMISSIONS.CONTRACTS.VIEW],
			NOW,
		);
		expect(holderIds[PERMISSIONS.ROLES.MANAGE]).toEqual(["u1", "u4"]);
		expect(holderIds[PERMISSIONS.CONTRACTS.VIEW]).toEqual(["u2"]);
		expect(
			uniqueHolderCount(holderIds, [
				PERMISSIONS.ROLES.MANAGE,
				PERMISSIONS.CONTRACTS.VIEW,
			]),
		).toBe(3);
	});

	it("revocation removes the assignment or the group membership", () => {
		const after = snapshotAfterRevocations(snapshot, [
			{ userId: "u1", roleId: "role_admin", viaGroupId: null },
			{ userId: "u4", roleId: "role_admin", viaGroupId: "g_ops" },
		]);
		expect(after.direct.map((d) => d.userId)).toEqual(["u2", "u3"]);
		expect(after.memberships).toEqual([]);
		expect(after.groupRoles).toEqual(snapshot.groupRoles);
	});

	it("blocks closing until every item is decided and applied", () => {
		const pending = summarizeReview([
			{ decision: "keep" },
			{ decision: "pending" },
		]);
		expect(closeBlocker(pending)).toMatch(/needs a decision/);
		const unapplied = summarizeReview([
			{ decision: "revoke", appliedAt: null },
		]);
		expect(closeBlocker(unapplied)).toMatch(/Apply the revocations/);
		const done = summarizeReview([
			{ decision: "revoke", appliedAt: NOW.toISOString() },
			{ decision: "keep" },
		]);
		expect(closeBlocker(done)).toBeNull();
		expect(done).toMatchObject({
			total: 2,
			keep: 1,
			revoke: 1,
			revokeApplied: 1,
		});
	});

	it("ranks sensitive permissions rarest first", () => {
		const ranked = rankReviewedPermissionKeys(
			["calendar.view_own", "contracts.sign", "roles.manage"],
			{
				"calendar.view_own": 40,
				"contracts.sign": 5,
				"roles.manage": 2,
			},
			(key) => key !== "calendar.view_own",
		);
		expect(ranked).toEqual([
			"roles.manage",
			"contracts.sign",
			"calendar.view_own",
		]);
	});

	it("counts permissions held only inside the role under review", () => {
		expect(
			countNarrowlyHeldPermissions(
				["roles.manage", "contracts.sign"],
				{
					"roles.manage": ["u1", "u2"],
					"contracts.sign": ["u1", "u3"],
				},
				new Set(["u1", "u2"]),
			),
		).toBe(1);
		expect(
			holderIdsForRole(
				[
					{ userId: "u1", roleId: "role_admin" },
					{ userId: "u2", roleId: "role_admin" },
					{ userId: "u3", roleId: "role_viewer" },
				],
				"role_admin",
			),
		).toEqual(new Set(["u1", "u2"]));
	});

	it("stops people from reviewing their own access", () => {
		expect(isSelfReview({ userId: "u1" }, ["u1", undefined])).toBe(true);
		expect(isSelfReview({ userId: "u2" }, ["u1", null])).toBe(false);
		expect(isSelfReviewEscalated({ note: SELF_REVIEW_ESCALATION_NOTE })).toBe(
			true,
		);
		expect(isSelfReviewEscalated({ note: null })).toBe(false);
	});

	it("writes CSV evidence that spreadsheets cannot execute", () => {
		expect(csvCell("=SUM(A1)")).toBe(`"'=SUM(A1)"`);
		expect(csvCell('say "hi"')).toBe(`"say ""hi"""`);
		const csv = buildAccessReviewCsv({
			review: {
				name: "Q4 admins",
				status: "closed",
				permissionKeys: [PERMISSIONS.ROLES.MANAGE],
			},
			items: [
				{
					$id: "i1",
					userId: "u4",
					userName: "Dee",
					roleId: "role_admin",
					roleName: "Admin",
					viaGroupId: "g_ops",
					decision: "revoke",
					reviewerId: "u1",
					decidedAt: SOON,
					appliedAt: SOON,
				},
			],
			groupNames: { g_ops: "Ops" },
			reviewerNames: { u1: "Ada" },
		});
		const lines = csv.trim().split("\r\n");
		expect(lines).toHaveLength(2);
		expect(lines[1]).toContain('"Group: Ops"');
		expect(lines[1]).toContain('"revoke"');
		expect(lines[1]).toContain('"Ada"');
	});

	it("builds a PDF", async () => {
		expect(pdfSafeText("a\u2014b \u4e2d")).toBe("a-b ?");
		const bytes = await buildAccessReviewPdf({
			review: { name: "Q4", status: "open", permissionKeys: ["roles.manage"] },
			summary: summarizeReview([{ decision: "keep" }]),
			items: [
				{
					$id: "i1",
					userId: "u1",
					roleId: "role_admin",
					viaGroupId: null,
					decision: "keep",
				},
			],
		});
		expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
	});
});

describe("SCIM mapping", () => {
	it("never lets directory sync assign admin-level roles", () => {
		expect(isRoleBlockedForScim("role_super_admin", [])).toBe(true);
		expect(isRoleBlockedForScim("r", [PERMISSIONS.ROLES.MANAGE])).toBe(true);
		expect(isRoleBlockedForScim("r", [PERMISSIONS.SSO.MANAGE])).toBe(true);
		expect(isRoleBlockedForScim("r", ["platform.elevate"])).toBe(true);
		expect(isRoleBlockedForScim("r", [PERMISSIONS.CONTRACTS.VIEW])).toBe(false);
	});

	it("validates and parses the group mapping", () => {
		expect(
			normalizeGroupRoleMapInput([
				{ scimGroup: "Legal", roleIds: ["role_legal", "role_legal"] },
			]),
		).toEqual({
			ok: true,
			value: [{ scimGroup: "Legal", roleIds: ["role_legal"] }],
		});
		expect(
			normalizeGroupRoleMapInput([
				{ scimGroup: "Legal", roleIds: [] },
				{ scimGroup: "legal", roleIds: [] },
			]).ok,
		).toBe(false);
		expect(parseGroupRoleMap("not json")).toEqual([]);
	});

	it("plans groups, deactivations and invites from the directory", () => {
		const plan = planScimSync({
			scimUsers: [
				{ id: "s1", email: "Ann@Acme.com" },
				{ id: "s2", email: "bob@acme.com", deleted: true },
				{ id: "s3", email: "new@acme.com" },
			],
			scimGroups: [
				{ id: "sg1", displayName: "Legal Team" },
				{ id: "sg2", displayName: "Admins" },
			],
			membersByScimGroup: { sg1: ["s1", "s2"] },
			mappings: [
				{
					scimGroup: "legal team",
					roleIds: ["role_legal", "role_super_admin"],
				},
				{ scimGroup: "Missing", roleIds: ["role_legal"] },
			],
			blockedRoleIds: new Set(["role_super_admin"]),
			orgMembers: [
				{ userId: "u_ann", email: "ann@acme.com" },
				{ userId: "u_bob", email: "bob@acme.com", status: "active" },
			],
			adminUserIds: new Set(["u_ann"]),
		});
		expect(plan.groups).toEqual([
			{
				scimGroupId: "sg1",
				name: "Legal Team",
				roleIds: ["role_legal"],
				blockedRoleIds: ["role_super_admin"],
				memberUserIds: ["u_ann"],
			},
		]);
		expect(plan.deactivateUserIds).toEqual(["u_bob"]);
		expect(plan.notInvitedEmails).toEqual(["new@acme.com"]);
		expect(plan.unmatchedMappings).toEqual(["Missing"]);
	});

	it("keeps the last admin active even if the directory removed them", () => {
		const plan = planScimSync({
			scimUsers: [{ id: "s1", email: "ann@acme.com", deleted: true }],
			scimGroups: [],
			membersByScimGroup: {},
			mappings: [],
			blockedRoleIds: new Set(),
			orgMembers: [{ userId: "u_ann", email: "ann@acme.com" }],
			adminUserIds: new Set(["u_ann"]),
		});
		expect(plan.deactivateUserIds).toEqual([]);
		expect(plan.keptLastAdminUserIds).toEqual(["u_ann"]);
	});
});

describe("Enterprise gate and SSO helpers", () => {
	it("allows SSO and SCIM on the Enterprise plan only", () => {
		expect(canUseEnterpriseSso("enterprise")).toBe(true);
		expect(canUseEnterpriseSso("Enterprise")).toBe(true);
		expect(canUseEnterpriseSso("growth")).toBe(false);
		expect(canUseEnterpriseSso(undefined)).toBe(false);
	});

	it("keeps post-login redirects on this site", () => {
		expect(safeReturnPath("/contracts?x=1")).toBe("/contracts?x=1");
		expect(safeReturnPath("//evil.com")).toBe("/dashboard");
		expect(safeReturnPath("https://evil.com")).toBe("/dashboard");
		expect(safeReturnPath("/\\evil.com")).toBe("/dashboard");
		expect(emailDomain("Ann@Acme.COM")).toBe("acme.com");
		expect(emailDomain("nope")).toBeNull();
	});

	it("calls SSOReady with a bearer key and follows page tokens", async () => {
		const fetchImpl = vi.fn(async (url: string) => {
			const token = new URL(url).searchParams.get("pageToken");
			return new Response(
				JSON.stringify(
					token
						? { scimUsers: [{ id: "s2" }], nextPageToken: "" }
						: { scimUsers: [{ id: "s1" }], nextPageToken: "p2" },
				),
				{ status: 200 },
			);
		});
		const client = createSsoReadyClient({
			apiKey: "ssoready_sk_example",
			baseUrl: "https://sso.example.com/",
			fetchImpl: fetchImpl as unknown as typeof fetch,
		});
		const users = await client.listScimUsers({
			organizationExternalId: "org-a",
		});
		expect(users.map((u) => u.id)).toEqual(["s1", "s2"]);
		const [url, init] = fetchImpl.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(url).toContain("https://sso.example.com/v1/scim/users");
		expect(url).toContain("organizationExternalId=org-a");
		expect((init.headers as Record<string, string>).Authorization).toBe(
			"Bearer ssoready_sk_example",
		);
	});

	it("refuses to call SSOReady without an API key", async () => {
		const client = createSsoReadyClient({ apiKey: "" });
		await expect(client.redeemSamlAccessCode("x")).rejects.toBeInstanceOf(
			SsoReadyConfigError,
		);
	});
});
