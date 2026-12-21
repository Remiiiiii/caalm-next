# `/dashboard/admin/roles/new?cloneFrom=role_org_admin` (Clone Organization Admin)

Handoff for a UI redesign. Shared tokens: [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md).

This is the **same page and component** as [06-dashboard-admin-roles-new.md](./06-dashboard-admin-roles-new.md) (`CreateRole`). The query string switches it into clone mode. Document the differences. Shared create-role layout still applies.

## Purpose

Make an editable **custom** copy of Organization Admin without changing the built-in role. The clone starts with that role's description and permission keys. The admin renames it, adjusts keys, and saves a new custom role.

Built-in roles stay locked. Cloning is the supported way to customize them. Analogy: photocopy a locked job description, then mark up the photocopy.

## Who uses it

Same as create:

- Page guard: `roles.view` via `/dashboard/admin/roles`
- Form: `roles.manage`
- Without manage: "You don't have permission to create roles."

## Access and files

| Item | Value |
|---|---|
| Route | `/dashboard/admin/roles/new?cloneFrom=role_org_admin` |
| Page | `src/app/(root)/dashboard/admin/roles/new/page.tsx` |
| UI | `CreateRole` with `cloneFromRoleId="role_org_admin"` |
| Source load | `GET /api/admin/roles/role_org_admin` (+ `x-org-id`) |
| Catalog | `GET /api/admin/permissions?orgId=` |
| Save | `POST /api/admin/roles` (creates a **new** role, does not update Organization Admin) |

`cloneFrom` may be a string or string array. The page uses the first value, trimmed. Empty becomes create mode.

## How people reach it

- **Clone role** on `/dashboard/admin/roles/role_org_admin`
- Clone action on `/dashboard/admin/roles` list
- Direct URL with any role id. This handoff is specifically `role_org_admin`.

Back still goes to `/dashboard/admin/roles`.

## Live clone result (this org)

After the source fetch finished:

- Title: **Clone Role** (`.h1 capitalize`)
- Subtitle: Copy icon + `Starting from "Organization Admin". Rename it and adjust permissions, then save as a new custom role.`
- Name field: **Organization Admin (copy)** (`cloneRoleName`)
- Description: "Full access within an organization (no platform break-glass tools)"
- Permissions: **Selected: 124 permissions across 21 groups**
- Create role button: enabled (name is filled)
- Templates: **Blank role still looks selected**

Until the source fetch returns, the page can briefly look like blank create: empty name, 0 permissions, generic create subtitle. Design a loading state for "loading the role to clone" so the admin does not think the clone failed.

If the source fetch fails: toast "Could not load the role to clone". Form stays in whatever state it had (often empty). Title still says Clone role because `cloneFromRoleId` is set.

## What clone copies and what it does not

Copied:

- Source name, rewritten to `{name} (copy)`
- Source description
- Source permission keys

Not copied:

- Members
- Scope rule
- System-role flag (the new role is custom)
- Role id

Saving does not change Organization Admin.

## Layout vs blank create

Same three sections: Role details, Start from a template, Permissions, footer.

Differences:

| Piece | Blank create | Clone Organization Admin |
|---|---|---|
| H1 | Create role | Clone role |
| Subtitle | Catalog sentence | Starting from "Organization Admin"… |
| Name | empty | Organization Admin (copy) |
| Description | empty | source description |
| Permissions | 0 | 124 |
| Templates | Blank selected, 0 keys | Blank still highlighted, but keys are the clone set |
| Save button label | Create role | Create role (unchanged) |

The template grid is a trap in clone mode: Blank looks active even though 124 keys are on. Clicking Viewer **replaces** the cloned permission set with the 7 Viewer keys. Name stays "Organization Admin (copy)" because the name field is no longer empty.

A redesign should make clone origin obvious (chip, banner, or selected "Cloned from Organization Admin" card) and should not leave Blank looking like the source of truth.

## Save sequence

Same as create:

1. Name required (prefilled, so usually passes)
2. Step-up
3. POST new custom role with current name, description, selected keys
4. Toast "Role created successfully"
5. Navigate to `/dashboard/admin/roles`

SoD: Organization Admin includes create and approve pairs. The cloned custom role shows a red **Separation of duties conflict** banner because custom roles enforce SoD. Saving those same keys is rejected by `POST /api/admin/roles`. The admin must turn off one side of each pair before Create can succeed. Show the banner. Do not hide it. Do not auto-strip the clone keys unless product asks.

## States to design

| State | UI |
|---|---|
| Catalog loading | Full page spinner |
| Catalog ready, clone fetch pending | Clone title, form not yet filled (today). Prefer a clone-specific loading line. |
| Clone loaded | Prefilled name/description/keys, starting-from subtitle |
| Clone fetch failed | Error toast |
| Template clicked after clone | Permission set replaced |
| SoD conflicts | Red banner on custom clone |
| Saving | Creating role… |
| No manage | Denial copy |

## Functionality that must survive a redesign

1. `cloneFrom=role_org_admin` loads that role
2. Name becomes `Organization Admin (copy)`
3. Description and permission keys copy from the source
4. Save creates a new role via POST, never PUT on `role_org_admin`
5. Members and scope are not copied
6. Step-up before create
7. Templates remain available but must not silently look like they produced the clone
8. Back and success still return to `/dashboard/admin/roles`
9. Failed source load shows a plain error toast
10. Create still requires step-up and is rejected if the cloned keys still contain a SoD pair
11. The new role cannot include a permission the signed-in admin does not hold

## Current UI issues worth fixing in the redesign

- Brief empty form while clone loads
- Blank template stays selected after clone
- Clone still says **Create role** on the save button (acceptable if the title says Clone)
- SoD banner will fire on this clone because Org Admin holds conflicting pairs
- Same create-page issues as file 06 (input borders, FAB overlap, hydration)

## Verify

Open `/dashboard/admin/roles/new?cloneFrom=role_org_admin`. Wait for load. Confirm title Clone Role, name Organization Admin (copy), 124 permissions, starting-from subtitle. Confirm Organization Admin detail is unchanged. Confirm Create role is enabled.
