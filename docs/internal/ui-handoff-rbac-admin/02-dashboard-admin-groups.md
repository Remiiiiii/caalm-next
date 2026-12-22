# `/dashboard/admin/groups` (User groups)

Handoff for a UI redesign. Shared tokens: [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md).

## Purpose

Let an org admin put people in a named group and later grant roles to the whole group. Membership plus group-granted roles **union** into each person's access. Think of a group as a team badge: everyone on the team gets the same extra keys, on top of roles assigned to them directly.

This file covers the **list** page only. Row click and successful create both go to `/dashboard/admin/groups/[groupId]` (members, roles granted, scope). That detail page is out of this file's scope but the list must keep linking to it.

## Who uses it

| Person | Need |
|---|---|
| Org admin / Super Admin with `roles.view` | See groups, member counts, how many roles each group grants |
| Same person with `roles.manage` | Create a group, delete a group |
| Viewer with `roles.view` only | See the list. No Create button. No delete icon. |

No `roles.view`: page guard blocks the route.

## Access and files

| Item | Value |
|---|---|
| Route | `/dashboard/admin/groups` |
| Page | `src/app/(root)/dashboard/admin/groups/page.tsx` |
| UI | `src/app/(root)/dashboard/admin/groups/GroupsManagement.tsx` |
| Guard | `requireDashboardPathAccess("/dashboard/admin/groups")` needs `roles.view` |
| List API | `GET /api/admin/groups` (`roles.view`) |
| Create API | `POST /api/admin/groups` (`roles.manage`) body `{ name, description }` |
| Delete API | `DELETE /api/admin/groups/[groupId]` |
| Org header | `x-org-id` when `orgId` is set |
| Desktop | Under `/dashboard` companion prefix. Not in `DESKTOP_OVERRIDE_PREFIXES`. Design for laptop first. |

## How people reach it

- Chip **Groups** on `/settings/roles`
- Direct URL
- After delete, stay on this list
- Group detail **Back** returns here

There is no dedicated sidebar item named Groups.

## Current layout (top to bottom)

Live empty state (this org, Dec 21, 2026): no groups yet.

1. Page root: `page-container space-y-8 py-6` (see 01: this currently centers and caps width)
2. Header row: title + subtitle on the left, **Create group** on the right (`sm:` row)
3. Search field, `max-w-md`, currently visually centered because of `page-container` `align-items: center`
4. Loading, empty, or glass table card
5. Create dialog (`AppDialog`)
6. Delete confirm (`ConfirmDialog`, destructive)

### Header copy

- Title: **User groups** (`text-3xl font-bold sidebar-gradient-text`)
- Subtitle: "Group people together and grant roles once, to the whole group. Membership and group-granted roles union into everyone's access."
- CTA: Lucide `Plus` + **Create group**, `primary-btn`, wrapped in `PermissionGate` for `roles.manage`

### Search

- Placeholder: "Search groups by name..."
- Client filter: `name` case-insensitive contains
- Description is not searched
- Classes: `max-w-md border-white/40 bg-white/40`
- Not the shared `SearchField`

### Loading

`LoadingSpinner size="lg"` label **Loading groups…**, `min-h-[200px] py-16`

### Empty

- Image `/assets/icons/no-data.svg` 250x250, alt "No groups found"
- **OOPS!**
- If catalog empty: "No groups yet. Create one to get started."
- If search misses: "No groups match your search"

### Table (when rows exist)

Glass card, cap, `CardContent p-6`. Columns:

| Column | Content |
|---|---|
| Name | `DATA_TABLE_PRIMARY_TITLE` |
| Description | body text, or `—` if blank. Cell `max-w-md` |
| Members | `memberCount`, `tabular-nums` |
| Roles granted | `roleIds.length`, `tabular-nums` |
| Actions | trash icon button, only if `roles.manage`. `aria-label={`Delete ${group.name}`}` |

Row click: `router.push(/dashboard/admin/groups/${id})`. Trash click stops propagation and opens delete confirm.

`source` is on the row type (`manual` vs SCIM) but **not shown** in the table. A redesign may surface it if it stays honest.

No pagination. No sort. No bulk select. No status filter.

## Create group dialog

`AppDialog size="form"`

- Icon: `UsersRound`
- Title: **Create group**
- Description: "Groups let you grant access to many people at once."
- Fields:
  - Name, placeholder "e.g. Legal reviewers"
  - Description, placeholder "Short summary of who belongs in this group"
- Footer: **Cancel** (plain ghost) and **Create group** (`primary-btn`, disabled until name has non-space text)
- Pending label: **Creating…**
- Success toast: "Group created"
- Then navigate to the new group's detail page
- Failure toast: user-facing error

Name is the only required field.

## Delete group dialog

`ConfirmDialog variant="destructive"`

- Title: **Delete group**
- Description: `"${name}" will be removed. Members keep any roles assigned to them directly.`
- Summary rows: Group (lead), Members count
- Confirm: **Delete group** / **Deleting…**
- Success toast: "Group deleted", then refetch list

Deleting a group does not strip roles people hold directly. Group-granted roles go away with the group.

## States to design

| State | What the user sees |
|---|---|
| Loading | Spinner (prefer skeleton) |
| Empty catalog | Empty illustration + Create (if allowed) |
| Search miss | Empty illustration, search field still visible |
| Populated | Table |
| Create open | Dialog |
| Delete open | Confirm |
| Fetch error | Destructive toast, table may stay empty |
| No manage permission | List only |

## Functionality that must survive a redesign

1. Fetch groups for the current org on mount
2. Search by name only
3. Row opens group detail
4. Create requires `roles.manage`, posts name + description, then opens the new detail page
5. Delete requires `roles.manage`, confirms, refetches
6. View-only users never see Create or Delete
7. Toasts stay plain language
8. `x-org-id` stays on every admin fetch

## Current UI issues worth fixing in the redesign

- `page-container` centers the search field
- Search is not `SearchField`
- Input borders are white/glass, not slate-300
- Empty "OOPS!" is louder than other CAALM lists
- Title is 30px bold, not `.h1`
- Delete is a naked trash icon, not the 3-dot overflow pattern used on Contracts
- No skeleton
- Group source (manual vs directory) is hidden
- Dialog Cancel does not use `DIALOG_CANCEL_BTN_CLASS`

## Downstream detail page (keep the link)

`/dashboard/admin/groups/[groupId]` has Back, group name, and tabs **Members**, **Roles**, **Scope rule**. After create, land there so the admin can add people and grant roles. The list page does not edit membership.

## Verify

Open `/dashboard/admin/groups` as an admin with `roles.view`. Confirm header, search, empty or table, Create (if `roles.manage`), and that a row opens group detail.
