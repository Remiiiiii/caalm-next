# Enterprise RBAC Research & CAALM Gap Analysis

**Date:** December 18, 2026  
**Goal:** Compare leading enterprise RBAC (role-based access control) design and functionality against CAALM's current implementation, and identify the gaps preventing CAALM's roles and permissions feature from justifying a $10,000+ enterprise value estimation.

---

## 1. What Enterprise Buyers Expect for $10k+ RBAC

RBAC (role-based access control) is how a company decides who can see, edit, approve, or delete things inside an app. Think of it like a keycard system in an office building: an intern's card opens the lobby, while a director's card opens the vault.

When companies pay $10,000+ for an enterprise tier, they are not just buying checkboxes. They are buying **safety, speed at scale, and proof for auditors**. Across leading platforms in 2026:

* **[Ironclad](https://support.ironcladapp.com/hc/en-us/articles/43930488386199-Access-Policies)** (the closest CLM, or contract lifecycle management, peer) uses reusable **Access Policies** assigned to **Groups**, not just one person at a time. Rules can narrow access by region, department, or sensitivity (for example, hiding executive contracts from everyone else).
* **[Stripe](https://docs.stripe.com/get-started/account/teams/custom-roles)** groups low-level permissions into plain-English **jobs** (like "process refunds") and lets admins start from a template, then dial individual permissions down from write to read.
* **[Datadog](https://docs.datadoghq.com/getting_started/access_for_enterprises/permissions/)** locks built-in roles so nobody breaks them, lets admins **clone** them into custom roles, supports **bulk-assigning** new permissions, and lets custom roles **auto-update** from a managed template when new product features ship.
* **[GitHub Enterprise](https://docs.github.com/en/enterprise-cloud@latest/admin/managing-accounts-and-repositories/managing-roles-in-your-enterprise/identify-role-requirements)** delegates specific admin jobs (like an "auditor" who can only view audit logs, or a "security manager") and warns accounts to keep at least **two owners** so a company never gets locked out.
* **[Vercel](https://vercel.com/docs/rbac/access-roles)** splits **team-wide roles** (affects everything) from **project-level roles** (affects only one project), so contractors and contributors never see the whole workspace.
* **DocuSign CLM & Ironclad** both ship **SCIM** (system for cross-domain identity management) and **SSO** (single sign-on) so when HR fires someone in Okta or Microsoft Entra, their access disappears automatically everywhere.

---

## 2. What CAALM Already Has (Strong Foundation)

CAALM is ahead of most early-stage apps under the hood. You do not need to start over:

* **Database-driven, deny-by-default model:** ~122 permission keys in `src/constants/permissions.ts`, checked through a central `authorize()` function (`src/lib/rbac/authorize.ts`).
* **Step-up verification:** Creating, editing, and deleting roles requires extra verification via `requireStepUpForSession`.
* **SoD (separation of duties):** `src/lib/rbac/sod-rules.ts` blocks risky combos like creating and approving contracts on the same custom role, and checks across multiple roles when assigning to a user.
* **Permission implications:** `src/lib/rbac/permission-implications.ts` knows that `contracts.view_all` includes `contracts.view_department` and `contracts.view_own`.
* **Job-shaped role templates:** 7 starter templates in `src/constants/role-templates.ts` (Viewer, Contract reviewer, Executive, Department manager, Content creator, IT operator, and Blank role).
* **Read-only impersonation:** Admins can view the app as another user without being able to change data, with a countdown banner and `IMPERSONATION_READ_ONLY` guard.
* **Multi-role API & assignment audit log:** `src/app/api/admin/users/[userId]/roles/route.ts` supports multiple roles per user and writes audit events via `logAuditEvent`.

---

## 3. The Gaps Keeping CAALM Below $10k Value

### Tier 1: Security & Compliance Deal-Breakers

Enterprise buyers walk away if these are missing:

1. **Cross-tenant and global system-role edits:** In `src/app/api/admin/roles/[roleId]/route.ts`, `GET`, `PUT`, and `DELETE` never verify that the role's `orgId` matches the caller's organization. Even worse, `PUT` lets an org admin edit a **shared system role** (`isSystemRole === true`), which could change permissions for *every* organization in CAALM. Also, `POST /api/admin/roles` accepts `orgId` from the request body without checking that the caller belongs to that org (or `null`, which makes a role global).
2. **Privilege escalation:** `POST` and `PUT` on roles never check if the admin actually holds the permissions they are adding. Anyone with `users.assign_roles` can build a role containing every permission in the app and assign it to themselves.
3. **Missing audit log on role changes:** Assigning a role to a user is logged, but **creating, editing, or deleting a role** in `src/app/api/admin/roles/**` is **not** logged at all. An auditor (such as for SOC 2, a standard security audit) will ask "who gave the Viewer role delete access last Tuesday?" and CAALM will have no answer.
4. **44 grandfathered unguarded API routes:** `src/lib/rbac/api-authz-baseline.json` lists 44 API (application programming interface) routes without detectable permission checks (including `reports/[reportId]/pdf`, `contracts/get-details`, `dashboard/auth-users`, `invite/revoke`, and `search/*`). Buyers run security reviews and will flag these.
5. **No SSO / SCIM provisioning:** There is no SAML (security assertion markup language) or SCIM group-to-role sync. Enterprise IT (information technology) teams will not manually add and remove 500 employees one by one.
6. **Silent 200-permission cutoff:** Both `getUserPermissionsImpl` (`src/lib/rbac/permissions.ts:238`) and `getRolePermissions` (`src/lib/rbac/roles.ts:431`) use `Query.limit(200)` with no pagination. Once a user has multiple roles totaling over 200 permission rows, extra permissions are silently dropped.

### Tier 2: Missing Enterprise Capabilities

These are the features that justify the $10k price tag:

1. **No user groups or team-based access:** Roles are only attached to individual users (`user_roles`). Enterprises assign permissions to groups (like "Legal EMEA" or "Sales Approvers") so moving a person between teams updates their access automatically.
2. **No scoped / attribute-based rules:** CAALM's `src/lib/rbac/data-scope.ts` only supports three fixed levels for contracts (`all_org`, `department`, `own`). Buyers want flexible rules like "can view contracts only when department is HR" or "hide confidential / M&A contracts."
3. **One overloaded admin permission:** `users.assign_roles` is the single key for viewing roles, creating roles, editing roles, deleting roles, *and* assigning roles. There is no way to make a read-only auditor or a "role viewer" who cannot edit roles.
4. **No temporary / JIT (just-in-time) access:** `user_roles` has no `expiresAt` field. Companies often need to give a contractor or backup approver access for 7 days and have it turn off automatically.
5. **No periodic access reviews:** Enterprise buyers need a button to run a quarterly review ("Manager, confirm these 12 people still need Contract Approve access") and export a signed report for auditors.
6. **No "last admin" lockout protection:** Nothing prevents an org from removing its last owner or removing `users.assign_roles` from the only role that has it.

### Tier 3: Admin UX & Reliability Gaps

These are the friction points that make admins hesitate to trust the system:

1. **No impact preview before saving:** Editing a role in `RoleDetail.tsx` immediately saves changes without saying "This will change access for 24 people" or showing a before/after diff.
2. **No "effective permissions" view:** `expandEffectivePermissions` is already built in `src/lib/rbac/permission-implications.ts`, but **nothing in the UI (user interface) calls it**. Admins cannot click a user and ask "why can Sarah delete this contract?" (which role or implied permission gave it to her).
3. **No Clone / Duplicate or Compare:** `RoleActionsMenu` only has Edit and Delete. Admins cannot duplicate a default role to tweak one permission, and cannot compare two roles side by side in a matrix.
4. **No members list or safe-delete workflow:** If a role has users assigned, deleting it just throws an error. Admins cannot see *who* is in the role from `RoleDetail.tsx` or pick a replacement role in one step.
5. **No new-feature permission sync:** Like Datadog's managed templates, when CAALM adds a new permission, admins have no way to see "new permissions added since last visit" or auto-inherit them into custom roles.
6. **Smaller reliability bugs spotted in code:**
   * `assignPermissionsToRole` (`src/lib/rbac/roles.ts:317`) deletes all old rows and then inserts new ones. If an insert fails halfway, the role loses its permissions.
   * `deleteRole` (`src/lib/rbac/roles.ts:270`) deletes `role_permissions` without a `Query.limit`, so roles with over 25 permissions leave orphan rows behind.
   * `POST /api/admin/users/[userId]/roles` does not require step-up verification (unlike role create/edit/delete).
   * `DELETE /api/admin/roles/[roleId]` returns raw `error.message` to the browser (breaks the user-facing error rule).
   * `RolesManagement.tsx:393` empty-state image says `alt="No contracts found"` instead of roles.

---

## 4. Fastest Path to $10k Value (In Order)

1. **Phase 1: Lock the doors (blocks enterprise rejection).** Enforce `orgId` ownership on `/api/admin/roles/[roleId]`, make system roles read-only (clone to customize), block privilege escalation (admin can only grant permissions they hold), add `logAuditEvent` with before/after diffs to role CRUD, paginate past 200 permissions, and fix the 44 unguarded baseline routes.
2. **Phase 2: Make admins love it (high visible value, low effort).** Split `users.assign_roles` into `roles.view`, `roles.manage`, and `users.assign_roles`. Add Clone role, a Members tab with bulk-reassign-on-delete, an impact preview ("affects X users" + diff) on save, and wire up the already-built `expandEffectivePermissions` so admins can inspect any user's effective access.
3. **Phase 3: Unlock the $10k+ enterprise contract.** Add user groups, expiring (`expiresAt`) role assignments, quarterly access review campaigns with CSV/PDF export, scoped rules (department/sensitivity/confidentiality), and SSO/SCIM group-to-role sync.

---

## References

* [Ironclad: Access Policies](https://support.ironcladapp.com/hc/en-us/articles/43930488386199-Access-Policies)
* [Stripe: Custom roles](https://docs.stripe.com/get-started/account/teams/custom-roles)
* [Datadog: Permissions and Feature Access](https://docs.datadoghq.com/getting_started/access_for_enterprises/permissions/)
* [GitHub Enterprise: Identifying the roles required by your enterprise](https://docs.github.com/en/enterprise-cloud@latest/admin/managing-accounts-and-repositories/managing-roles-in-your-enterprise/identify-role-requirements)
* [Vercel: Access Roles](https://vercel.com/docs/rbac/access-roles)
