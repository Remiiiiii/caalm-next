# `/settings/roles` (Roles & Permissions)

Handoff for a UI redesign. Shared tokens: [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md).

## Purpose

One screen for every role in the organization: what it can do, and who has it. An admin can scan the list, open a role, toggle permissions on a **custom** role, and jump to Groups, Access reviews, SSO, or the full role editor.

This is the main RBAC home. `/dashboard/admin/roles` is a second, older list. Create / clone / detail Back buttons still return to that older list.

## Who uses it

| Person | Need |
|---|---|
| Admin with `roles.view` | See all roles, members, permission counts |
| Admin with `roles.manage` | Create role, edit custom role permissions, follow Edit name and description |
| Anyone without `roles.view` | Redirected to `/settings/permissions` |
| Signed-out | Redirected to `/sign-in` |

System (Default) roles are always read-only here. Custom roles are editable only with `roles.manage`.

## Access and files

| Item | Value |
|---|---|
| Route | `/settings/roles` |
| Page | `src/app/(root)/settings/roles/page.tsx` |
| UI | `src/components/settings/RbacDashboard.tsx` |
| Helpers | `src/lib/rbac/rbac-dashboard.ts` |
| Roles API | `GET /api/admin/roles?include=details` (+ `orgId`) |
| Permissions API | `GET /api/admin/permissions` (+ `orgId`) |
| Save API | `PUT /api/admin/roles/[roleId]` with `{ name, description, permissionKeys }` (same as role detail) |
| Nav | Settings group, "Roles & Permissions", `roles.view`, `requiresElevated: true` |
| Desktop | `/settings/*` is desktop-required (not a companion phone route) |

Page chrome is the Settings-style header: `w-full px-4 sm:px-6 lg:px-8 xl:px-12`, title `.h1 capitalize sidebar-gradient-text` **Roles & Permissions** (renders "Roles & Permissions"). Subtitle: "Every role in your organization, what it can do, and who has it, in one place".

## How people reach it

- Settings nav: **Roles & Permissions**
- Direct URL
- Sidebar **My Roles & Permissions** currently lists only **View My Access** in the live Super Admin session. The elevated Roles item lives with other Settings links.

## Current layout (top to bottom)

Live snapshot: 6 roles (1 custom), 39 role assignments. First selected role after sort was **Content Creator**.

1. Outbound chip row
2. Summary line + **Create role**
3. Optional load-error banner with Retry
4. Two-column grid at `lg`: left roles card (`5fr`), right detail card (`7fr`)
5. Below `lg` the columns stack

### Chip row

Glass chips (`rounded-lg border border-white/40 bg-white/20 px-3 py-1.5 text-sm text-slate-600`):

| Chip | Href | Extra gate |
|---|---|---|
| Groups | `/dashboard/admin/groups` | always if page is visible |
| Access reviews | `/dashboard/admin/access-reviews` | `access_reviews.manage` |
| SSO & SCIM | `/dashboard/admin/sso` | `sso.manage` |

### Summary + CTA

- While loading: "Loading roles"
- Else: `{n} roles ({custom} custom), {assignments} role assignments`
- **Create role** (`btn-primary`, Plus icon) links to `/dashboard/admin/roles/new` if `roles.manage`

### Left card: Roles

- Title **Roles** (`h5 sidebar-gradient-text`)
- Caption: "Select a role to see its members and permissions"
- Search: placeholder "Search roles or members", `aria-label` same, leading Search icon, `h-10`. Filters name, description, or member name.
- Loading: `CaalmDataTableSkeleton columns={3} rows={6}`
- Empty search: `CaalmDataTableEmpty`
- Table columns: Role, Permissions, Members

Role cell:

- Name in `DATA_TABLE_PRIMARY_TITLE`
- Pill: **Default** (`bg-blue/10 text-blue border-blue/20`) or **Custom** (`bg-slate-100 text-slate-600 border-slate-200`)

Permissions cell: count, `tabular-nums`

Members cell: up to 4 stacked avatars, then `+N`. Tooltip shows the person's name. Zero members: "None".

Row click / Enter / Space selects the role. Selected row: `bg-blue/10` plus 2px `#0f5384` left bar.

Sort: Default roles first, then name A to Z. After load, keep the current selection if it still exists, else select the first role.

At ~1200px content width the left table is tight: "Content Creator" wraps, "Members" header clips.

### Right card: selected role

Header:

- Role name (`h5 sidebar-gradient-text`, truncate)
- Default / Custom pill
- Description, or "No description for this role"
- Link **Edit name and description** + external-link icon, goes to `/dashboard/admin/roles/[roleId]`

**Members (n)**

- Caption: people assigned in this org. Link **User management** to `/dashboard/user-management`
- Empty: "Nobody has this role yet."
- Else grid `grid-cols-2 xl:grid-cols-3` of glass chips with `Avatar showName`

**Permissions (draft size of catalog length)**

- Default role copy: "Default roles are read-only. Open the role and clone it to make an editable copy."
- Custom + manage: "Toggle what everyone with this role can do. Saving asks for a confirmation code."
- Custom, no manage: "You can view this role. Editing roles needs the Manage Roles permission."
- `PermissionSelector` in a `max-h-[55vh]` scroller
- `disabled` when saving, system role, or no manage
- `enforceSod={!selected.isSystemRole}` so default roles get a warning, custom roles get a conflict

**Save footer** (custom + manage only)

- Left: "Unsaved: {describePermissionChange}" or "No unsaved changes"
- **Discard** (`DIALOG_CANCEL_BTN_CLASS`) resets draft to saved keys
- **Save permissions** (`btn-primary`, Save icon)
- Both disabled when not dirty or saving
- Inline save error banner if the PUT fails

Switching roles resets the draft to that role's saved keys and clears save error.

## Save flow (custom role)

1. Admin toggles permissions (draft only)
2. **Save permissions**
3. Step-up dialog:
   - Title: **Confirm permission change**
   - Description: "Enter the 6-digit code we emailed you to update {role}."
   - Facts: Role, Change ("2 added, 1 removed"), Members affected
   - Confirm: **Confirm and save**
4. If step-up cancelled, stop. No write.
5. PUT role with existing name/description and new `permissionKeys`
6. Success toast: "Permissions saved" / `{role}: {change}.`
7. Reload list

Name and description are **not** edited on this page. That happens on the role detail page.

## States to design

| State | UI |
|---|---|
| Loading | Summary "Loading roles", table skeleton, right skeleton |
| Load error | Red banner, Retry, cards may be empty |
| No roles | Empty table copy "No roles yet" |
| Search miss | "No roles match your search" |
| Default role selected | Read-only selector, no save footer |
| Custom role, clean | Footer "No unsaved changes", Save disabled |
| Custom role, dirty | Unsaved summary, Discard + Save enabled |
| Saving | Buttons disabled, Save label "Saving…" |
| Save error | Red text under the selector, draft kept |

## Functionality that must survive a redesign

1. Gate: signed in + `roles.view`, else redirect
2. Load roles with members (`include=details`) and the permission catalog
3. Search roles by name, description, or member
4. Select a role; keyboard Enter/Space
5. Show member avatars and permission counts
6. Permission edits only for custom roles with `roles.manage`
7. Discard restores saved keys
8. Save requires step-up, then PUT, then reload
9. Chips to Groups / Access reviews / SSO (permission-gated)
10. Create role and Edit name and description keep their current URLs
11. Org id stays on API calls
12. Default vs Custom pills stay visible

## Current UI issues worth fixing in the redesign

- Two-column layout is cramped with the sidebar open. Role names wrap. Members column clips.
- Report issue FAB overlaps accordion chevrons on the right card
- Search on the left is a hand-rolled Input, not `SearchField`
- Left search border is white/glass
- Chip links look like secondary glass buttons with no icons
- Default roles still render Select All / switches, just disabled. A cleaner read-only treatment would help.
- Back from create/detail still lands on `/dashboard/admin/roles`, not this page. A redesign of this page cannot change those other files unless asked, but the IA is split.

## Relationship to other role URLs

| URL | What it is |
|---|---|
| `/settings/roles` | This dashboard |
| `/dashboard/admin/roles` | Older list (Default / Custom tables, Compare, clone, delete) |
| `/dashboard/admin/roles/new` | Create |
| `/dashboard/admin/roles/new?cloneFrom=...` | Clone |
| `/dashboard/admin/roles/[roleId]` | Full editor: name, members, scope, clone |

Keep those URLs. This page should stay the overview, not swallow the detail editor unless product asks.

## Verify

Open `/settings/roles`. Confirm chips,  counts, role table, selected Default role is read-only, a Custom role can go dirty and Discard, Create role opens `/dashboard/admin/roles/new`, Edit name and description opens `/dashboard/admin/roles/[id]`.
