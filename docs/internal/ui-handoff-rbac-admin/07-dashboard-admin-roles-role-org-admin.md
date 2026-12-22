# `/dashboard/admin/roles/role_org_admin` (Organization Admin)

Handoff for a UI redesign. Shared tokens: [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md).

This URL is the **role detail** screen for the built-in Organization Admin role (`roleId = role_org_admin`). The same `RoleDetail` component serves every `/dashboard/admin/roles/[roleId]`. Document the live Organization Admin case, and note which parts change for a custom role.

## Purpose

Show one role end to end: identity, permission set, members, and optional contract scope. Organization Admin is a **default (system) role**. Its name, description, and permissions are locked. The path to a custom version is **Clone role**.

Live data (this org, Dec 21, 2026):

- Name: Organization Admin
- Description: "Full access within an organization (no platform break-glass tools)"
- Default Role badge
- 124 permissions across the categories shown in PermissionSelector (this org lists 22 category names)
- It: 14/15, Tickets: 5/6, Platform: 0/6 (platform keys stay off this org role)
- Members: 3 (Remy Ouji, Jimmy Hendricks, Nora Castillo), all Permanent
- Scope: no restriction set

## Who uses it

| Person | What they can do here |
|---|---|
| `roles.view` | Open the page, see permissions and members |
| `roles.manage` | Clone. Edit scope rule (current code). Cannot edit name/permissions on this system role. |
| `users.assign_roles` | Add member, change end date, remove member |
| No `roles.view` | Page guard blocks |

`readOnly = role.isSystemRole || !canManageRoles`. For Organization Admin, `isSystemRole` is true, so the Permissions tab is always read-only.

## Access and files

| Item | Value |
|---|---|
| Route | `/dashboard/admin/roles/role_org_admin` |
| Page | `src/app/(root)/dashboard/admin/roles/[roleId]/page.tsx` |
| UI | `src/app/(root)/dashboard/admin/roles/[roleId]/RoleDetail.tsx` |
| Load role | `GET /api/admin/roles/role_org_admin` |
| Load catalog | `GET /api/admin/permissions?orgId=` |
| Save role (custom only) | `PUT /api/admin/roles/[roleId]` |
| Members | `POST /api/admin/users/[userId]/roles` `{ roleIds, mode: "add"\|"remove", expiresAt? }` |
| Scope | `ScopeRuleEditor` |
| Guard | `roles.view` on `/dashboard/admin/roles` |
| Desktop | laptop required |

Prefetch `/dashboard/admin/roles` on mount. Back goes there.

## How people reach it

- `/settings/roles` → select Organization Admin → **Edit name and description**
- `/dashboard/admin/roles` table row / actions
- Direct URL

## Current layout

1. Full-width padded root
2. Ghost glass **Back**
3. Header: role name (read-only title is the role name, not "Edit role") + **Default Role** badge
4. Subtitle: "Default roles are read-only. Clone this role to make a custom version you can edit."
5. **Clone role** (`primary-btn`, Copy) if `roles.manage`. Goes to `/dashboard/admin/roles/new?cloneFrom=role_org_admin`
6. `SegmentedToggle`: Permissions | Members (count 3) | Scope rule
7. Tab body

Loading: **Loading role…**  
Missing role: centered "Role not found"

### Badge (current)

shadcn `Badge variant="secondary"` restyled as glass: "Default Role". Redesign: CAALM info pill `bg-blue/10 text-blue border-blue/20`.

Custom roles that are editable use title **Edit role** and different subtitle copy. Viewer without manage: "You can view this role. Editing roles needs the Manage Roles permission."

### Tab: Permissions

- Section **Role details**: Name and Description inputs, **disabled**, `disabled:opacity-80`
- Section **Permissions** + lock icon "Read-only view"
- Glass card with PermissionSelector, `disabled={true}`
- Footer: `Selected: 124 permissions across N groups` (live count was 21 groups of selected keys, not the catalog category total)
- **No Save changes** on this system role

Live issue: SoD banner shows as a red **Separation of duties conflict** listing create+approve pairs. Settings treats default roles as warning-only (`enforceSod={false}`). This detail page does not. Redesign should not present Organization Admin as a broken custom role.

Search still works while read-only. Category Select All / switches render disabled.

### Tab: Members

- Title **Members**
- Helper: "People in your organization who have this role. Give someone an end date for temporary access."
- **Add member** if `users.assign_roles`
- Glass card + table: Member (avatar md + primary name), Access ends (`Permanent` or locale date), actions **End date** and **Remove**
- Empty: "Nobody in your organization has this role yet."

Member actions stay available on a system role. Locking permissions does not lock assignment.

**Add member** dialog (`AppDialog`):

- Title **Add member**
- Description: `Give someone the "Organization Admin" role, optionally until a set date.`
- `UserSearchPicker`, excludes current members
- Optional **Access ends** date, past dates disabled, placeholder Permanent
- Helper: "Leave blank for permanent access. Access is automatically removed after this date."
- Confirm **Add member** / **Adding…**, needs a picked user
- Client calls `ensureStepUp()` before POST. The member API also requires step-up.
- Success toast includes the end date if set

**End date** dialog:

- Title **Change end date**
- Description: `When {name}'s access to "Organization Admin" ends.`
- Date picker, helper "Clear the date and save for permanent access."
- Step-up, then POST `mode: "add"` with new `expiresAt`

**Remove** confirm (destructive):

- Title **Remove member**
- "{name} will lose the access this role gives them."
- Facts: Role, Member
- Confirm **Remove member**
- The confirm dialog does not call `ensureStepUp()`. The member API (`POST /api/admin/users/[userId]/roles`) still requires a recent step-up session, so Remove can fail unless a code was confirmed earlier. A redesign should prompt for the code before remove.

### Tab: Scope rule

- Title **Scope rule**
- Helper: "Narrow which contracts this role can see by department, jurisdiction, or confidentiality level."
- `ScopeRuleEditor` with `readOnly={!canManageRoles}` (not tied to system-role lock)
- Live: amber helper, empty departments/jurisdictions, four unchecked classifications, "No restriction set.", **Save rule**

Save rule in the editor does **not** call `ensureStepUp()`. The scope API (`PUT /api/admin/scope-rules`) still requires step-up and `roles.manage`. A redesign should prompt for the code before Save rule. Load uses `roles.view`.

## Custom-role behavior on this same screen (for context)

If `roleId` were a custom role and the user can manage:

- Title **Edit role**
- Name/description editable
- PermissionSelector enabled
- Footer **Save changes** enabled only when name/permissions/description differ from saved
- Save opens ConfirmDialog **Review role changes**: members affected, added/removed counts, lists of keys, Sensitive tags, new SoD conflicts
- Confirm requires step-up (`requireStepUp`)
- Success navigates to `/dashboard/admin/roles`

Keep that path working. This URL happens to be a system role.

## States to design

| State | UI |
|---|---|
| Loading | Spinner |
| Not found | "Role not found" |
| Permissions tab, system role | Read-only fields + selector |
| Members tab | Table + Add / End date / Remove |
| Scope tab | Editor, Save if manage |
| Add member dialog | Picker + optional date |
| End date dialog | Date picker |
| Remove confirm | Destructive |
| Clone | Navigates to clone URL |

## Functionality that must survive a redesign

1. Load role + catalog together
2. System role: lock name, description, permissions; show Default Role; keep Clone
3. Tabs: Permissions, Members (with count), Scope rule
4. Members table with avatars, Permanent vs date
5. Add / end date / remove gated by `users.assign_roles`
6. Step-up on add and end-date save
7. Scope editor load/save. Save needs `roles.manage` and server step-up
8. Clone URL uses `cloneFrom=role_org_admin`
9. Back to `/dashboard/admin/roles`
10. Custom-role save impact dialog still exists on this component
11. Org header on fetches
12. System role PUT stays blocked by the API even if someone restyles the form as editable
13. Add, end date, and remove all go through the member API, which requires step-up

## Current UI issues worth fixing in the redesign

- Default Role uses shadcn Badge, not CAALM pill
- Read-only SoD shown as a blocking red conflict
- Disabled Select All still looks like an action
- Member row actions are always-visible text buttons, not a hover 3-dot menu
- Title uses the role name with `.h1 capitalize` (fine for "Organization Admin")
- Scope remains editable on a role whose permissions are locked. If product wants scope locked too, that is a product change, not a silent redesign change. Today Save rule is visible.
- PermissionSelector hydration warning
- Report issue FAB overlap

## Verify

Open `/dashboard/admin/roles/role_org_admin`. Confirm Default Role, Clone, read-only name, 124 permissions, Members tab with 3 people, Scope tab with no restriction. Clone should open the URL in file 08.
