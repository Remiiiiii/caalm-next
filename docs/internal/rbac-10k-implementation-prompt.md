Implement all three phases of "Fastest Path to $10k Value" from `@docs/internal/rbac-enterprise-gap-analysis.md` to bring CAALM's RBAC (role-based access control) system to enterprise grade.

## How to run this
- Work strictly **one phase at a time** on its own branch, and open a separate PR (pull request) for each phase.
- **Stop after each phase**, run its checks, open the PR (do **not** merge it), and wait for my go-ahead before starting the next phase.
- Use `graft ask` first to inspect existing code before editing, and keep every diff as small and clean as possible.

## Repo rules (mandatory on every phase)
- **Strict RBAC:** Check actual permissions only via `requirePermission` / `authorize()`. Never add role-name bypasses (like `=== "Super Admin"`).
- **Audit logs:** Log every create, update, delete, assignment, and export using `logAuditEvent` with actor, `orgId`, target, and before/after diffs.
- **User-facing errors:** Return plain human language via `toUserFacingErrorMessage` (never raw `error.message` or vendor JSON).
- **UI & design system:** Follow `.cursor/rules/global-style-guide.mdc` and `design-system/caalm/MASTER.md` (`glass-card` + `glass-card-cap`, `CaalmDataTable`, `btn-primary` / `delete-btn` with Lucide icons, `AppDialog` / `ConfirmDialog`, `text-slate-700` darkest text, `bg-white/50` glass dropdowns, desktop-first 1024px+, no em dashes in UI copy or comments).
- **Database changes:** Apply schema changes to production (`685ed87c0009d8189fc7`) first using Appwrite MCP tools with **alphanumeric-only `$id`s** (human label in `name`), then run `node scripts/sync-demo-database-schema.mjs --apply` and confirm zero diffs on a dry run. Seed any new permissions and `role_permissions` in **both** prod and `caalm-demo`.
- **Env files:** Only add placeholders to `.env.example` / `.env.demo.example`. Never overwrite `.env.local` without asking.

---

## Phase 1: Lock the doors (security & compliance fixes)
1. **Tenant isolation & system-role protection (`src/app/api/admin/roles/route.ts`, `src/app/api/admin/roles/[roleId]/route.ts`, `src/lib/rbac/roles.ts`):**
   - On `GET`, `PUT`, and `DELETE` for `[roleId]`, verify `role.orgId` matches the caller's verified `orgId` (return 404/403 otherwise).
   - Reject `PUT` and `DELETE` on shared system roles (`isSystemRole === true`) so org admins cannot mutate global defaults.
   - On `POST /api/admin/roles`, ignore unverified `body.orgId` and always use the caller's verified `orgId` (never allow creating `orgId: null` global roles from the org admin endpoint).
2. **Block privilege escalation:**
   - On `POST` and `PUT` for roles (and role assignment in `src/app/api/admin/users/[userId]/roles/route.ts`), verify the caller already holds every permission they are granting (accounting for `permissionSatisfied` implications). Reject with 403 if not.
3. **Audit role CRUD:**
   - Call `logAuditEvent` on role create, update (with added/removed permission keys), and delete.
4. **Fix pagination & reliability bugs:**
   - Replace the hardcoded `Query.limit(200)` in `getUserPermissionsImpl` (`src/lib/rbac/permissions.ts`) and `getRolePermissions` (`src/lib/rbac/roles.ts`) with full pagination loops.
   - Make `deleteRole` (`src/lib/rbac/roles.ts`) paginate when deleting `role_permissions` rows so no orphans remain.
   - Make `assignPermissionsToRole` (`src/lib/rbac/roles.ts`) diff-based (insert new rows, delete only removed rows) instead of delete-all-then-insert so a mid-flight failure never wipes a role.
   - Add `requireStepUpForSession` to `POST /api/admin/users/[userId]/roles`.
   - Replace the raw `error.message` response in `DELETE /api/admin/roles/[roleId]` with `toUserFacingErrorMessage`.
   - Fix `alt="No contracts found"` to `alt="No roles found"` in `src/app/(root)/dashboard/admin/roles/RolesManagement.tsx`.
5. **Last-admin lockout protection:**
   - Prevent removing the last assignment of an admin role (or removing `users.assign_roles` / `roles.manage` from the last role holding it in an org).
6. **Shrink `src/lib/rbac/api-authz-baseline.json` (44 routes):**
   - Audit all 44 routes. Add `requirePermission` (or `CRON_SECRET` / webhook verification) to every protected route, and move only genuinely public/token endpoints to `src/lib/rbac/api-authz-allowlist.ts` with a written reason. Remove fixed routes from the baseline.

**Phase 1 verify:** `pnpm run test:api-authz` + unit tests for tenant isolation, privilege escalation, diff-based permission updates, pagination >200 rows, and last-admin lockout.

---

## Phase 2: Admin UX & visibility
1. **Split `users.assign_roles`:**
   - Add granular `roles.view` and `roles.manage` permissions in `src/constants/permissions.ts` (keep `users.assign_roles` strictly for assigning roles to users). Update `Role` endpoints and UI gates, and seed assignments in both prod and `caalm-demo`.
2. **Clone role & read-only default roles:**
   - Update `RolesManagement.tsx` and `RoleDetail.tsx` so default/system roles are read-only with a **Clone role** action that opens `/dashboard/admin/roles/new` pre-filled with the role's permissions (and a Clone action in `RoleActionsMenu` for all roles).
3. **Members tab & safe delete:**
   - Add a Members tab on `RoleDetail.tsx` listing users assigned to the role (with `Avatar` component) and allowing removal.
   - When deleting a custom role that still has members, prompt the admin to pick a replacement role and reassign all members in one flow before deleting.
4. **Impact preview & diff before saving:**
   - On `RoleDetail.tsx`, before committing permission edits, show a `ConfirmDialog` stating how many users are affected (`memberCount`) along with the added and removed permissions (highlighting sensitive permissions and SoD warnings).
5. **Effective permissions inspector:**
   - Wire up the existing `expandEffectivePermissions` helper (`src/lib/rbac/permission-implications.ts`) in the user management / profile view so admins can inspect any user's effective permissions and see **which role or implied permission** granted each one.
6. **Role comparison view:**
   - Add a side-by-side matrix view to compare permissions across selected roles (with filter for "differences only").

**Phase 2 verify:** `pnpm run test:api-authz`, targeted unit tests, and Playwright / browser check on `/dashboard/admin/roles`, `/dashboard/admin/roles/new`, `/dashboard/admin/roles/[roleId]`, and the effective permissions view.

---

## Phase 3: Enterprise governance & provisioning
Before writing code for Phase 3, confirm with me which SSO/SCIM provider approach we are using (e.g. Appwrite OIDC/SAML vs WorkOS) so we do not add unapproved packages or infrastructure.

1. **User groups:**
   - Add org-scoped groups (`groups`, `group_members`, `group_roles` tables with alphanumeric `$id`s) so admins can assign roles to groups (e.g. "Legal", "Sales Approvers") and `getUserPermissions` evaluates the union of direct roles and group roles (including SoD checks).
2. **Temporary / JIT (just-in-time) access:**
   - Add an optional `expiresAt` timestamp to `user_roles` (and group membership). Enforce `expiresAt` in `getUserPermissions` and `getUserRoles`, add an expiry picker in the assignment UI, and add a scheduled cleanup/audit log entry when temporary access expires.
3. **Scoped / attribute-based access rules:**
   - Extend `src/lib/rbac/data-scope.ts` beyond fixed `all_org` / `department` / `own` so roles/groups can carry record-level conditions (such as department list, region, or sensitivity/confidentiality exclusion like M&A or executive contracts).
4. **Periodic access reviews:**
   - Add org-scoped access review campaigns where admins snapshot current role holders (e.g. for sensitive permissions), assign reviewers to approve or revoke each person's access, apply revocations with audit logs, and export a CSV/PDF evidence report.
5. **SSO / SCIM group-to-role sync:**
   - Implement the approved SAML/OIDC SSO and SCIM user/group provisioning flow, mapping identity provider groups to CAALM groups/roles and auto-deactivating deprovisioned users (blocking Super Admin auto-assignment via SCIM).

**Phase 3 verify:** Schema sync dry-run shows zero diffs against `caalm-demo`, `pnpm run test:api-authz`, targeted unit tests (group union, expiry cutoff, scoped rules, access review revocation, SCIM mapping), and end-to-end smoke check.
