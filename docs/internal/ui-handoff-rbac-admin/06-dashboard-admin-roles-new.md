# `/dashboard/admin/roles/new` (Create role)

Handoff for a UI redesign. Shared tokens: [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md).

Clone mode of this same screen is documented in [08-dashboard-admin-roles-new-clone-from-role-org-admin.md](./08-dashboard-admin-roles-new-clone-from-role-org-admin.md). This file is the blank create flow (`cloneFrom` absent).

## Purpose

Create a **custom** role: name, optional description, and a permission set. Admins can start from a job-shaped template, then fine-tune switches.

A new role is like a new job title. Until someone is assigned, it grants nothing. After save, the admin is sent to `/dashboard/admin/roles` (the older list), not `/settings/roles`.

## Who uses it

| Person | Access |
|---|---|
| `roles.view` | Can open the page (guard is `/dashboard/admin/roles`) |
| `roles.manage` | Sees the form |
| `roles.view` without manage | Sees: "You don't have permission to create roles." |

Create still requires step-up on the client before POST. The API re-checks manage + step-up.

## Access and files

| Item | Value |
|---|---|
| Route | `/dashboard/admin/roles/new` |
| Page | `src/app/(root)/dashboard/admin/roles/new/page.tsx` |
| UI | `src/app/(root)/dashboard/admin/roles/new/CreateRole.tsx` |
| Templates | `src/constants/role-templates.ts` |
| Catalog | `GET /api/admin/permissions?orgId=` |
| Create | `POST /api/admin/roles?orgId=` body `{ name, description, orgId, permissionKeys }` |
| Desktop | `/dashboard/admin/roles` is in `DESKTOP_OVERRIDE_PREFIXES` (laptop required) |

Page reads `searchParams.cloneFrom`. If present, the same component runs in clone mode.

## How people reach it

- **Create role** on `/settings/roles`
- **Create role** on `/dashboard/admin/roles`
- Direct URL

Back button always goes to `/dashboard/admin/roles`.

## Current layout

1. Root: `w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6` (full width, good)
2. Ghost glass **Back** (ArrowLeft)
3. Title **Create role** (`.h1 capitalize`, so it displays **Create Role**)
4. Subtitle: "Define a name and description, then choose permissions from your organization's catalog."
5. If no manage permission: centered denial copy, form hidden
6. Else three sections + sticky-feeling footer:
   - Role details
   - Start from a template
   - Permissions
   - Footer summary + Create role

Loading: spinner **Loading permissions…**

### Section: Role details

- Title: **Role details**
- Helper: "These fields identify the role for admins and in assignment pickers."
- Two columns on `md:`:
  - **Name \*** placeholder "e.g. Project manager"
  - **Description** placeholder "Short summary of what this role is for"
- Inputs: `border-white/40 bg-white/40`

### Section: Start from a template

- Title: **Start from a template**
- Helper: "Pick a job-shaped starting point, then fine-tune permissions below."
- Grid: 1 col, `sm:2`, `lg:3`
- Each template is a `<button>` card: name, description, permission count in `#0f5384`
- Selected: `border-[#0f5384] ring-1 ring-[#0f5384]/30`
- Idle: `border-white/40 bg-white/40`, hover `border-blue-300 bg-blue-50`
- Default selected: **Blank role**

Templates (counts from current `ROLE_TEMPLATES`):

| Id | Name | Permissions | Description |
|---|---|---|---|
| blank | Blank role | 0 | Start with no permissions and add only what you need. |
| viewer | Viewer | 7 | Read-only oversight for calendars, contracts, and licenses. |
| contract_reviewer | Contract reviewer | 10 | Review contracts without final approve or sign powers. |
| executive | Executive | 20 | Final business approver for executive workflow steps; not org admin. |
| department_manager | Department manager | 25 | Team calendar, contract review/approve, and user invite. |
| content_creator | Content creator | 11 | Create and publish internal news without billing or user admin. |
| it_operator | IT operator | 17 | Monitoring, runbooks, and incidents, not contract approve. |

Clicking a template:

- Sets `templateId`
- Replaces the selected permission set with that template's keys
- If not blank, fills name/description **only when those fields are still empty**

Fine-tuning switches after a template does not clear the selected template highlight.

### Section: Permissions

- Title: **Permissions**
- Helper: "Permissions control what actions users assigned to a role can perform within the system. Only toggled items will be granted."
- Glass card, `PermissionSelector` in `max-h-[70vh]` scroller
- Selector disabled while saving
- SoD enforcement is on (default). Conflicts show as a red banner. The Create button stays enabled. The API rejects a custom role whose keys include a conflict pair, and returns that message. The page shows it as a toast and stays on the form.

### Footer

`border-t border-slate-200 pt-6`

- Left: `Selected: {n} permission(s) across {g} group(s)`
- Right: **Create role** (`primary-btn`, Save icon)
- Disabled when saving or name is blank
- Saving label: **Creating role…**
- Empty name on click (if it got through): toast "Role name is required"
- Success toast: "Role created successfully", then `/dashboard/admin/roles`

Zero permissions is allowed. Name is the only required field.

## Create sequence

1. Validate name
2. `ensureStepUp()`
3. If cancelled, stop
4. POST role
5. Toast + navigate to roles list

No confirm-impact dialog on create (unlike edit on role detail). Members affected is zero.

## States to design

| State | UI |
|---|---|
| Loading catalog | Spinner |
| No manage | Denial sentence |
| Blank start | Template Blank selected, 0 permissions |
| Template applied | Name/description filled if empty, switches on |
| Dirty permissions | Footer counts update |
| Saving | Button "Creating role…", selector disabled |
| Step-up open | Code dialog over the page |
| Create error | Toast, stay on page |

## Functionality that must survive a redesign

1. Guard `roles.view`; form needs `roles.manage`
2. Load full permission catalog
3. Name required, description optional
4. Seven templates, Blank default
5. Template fills empty name/description only
6. PermissionSelector search, category select-all, sensitive badges, SoD banner
7. Footer counts
8. Step-up then POST
9. Success returns to `/dashboard/admin/roles`
10. Back returns to `/dashboard/admin/roles`
11. Org id on catalog and create. The API ignores body `orgId` and uses the caller's org.
12. Server step-up on POST
13. Server blocks granting a permission the signed-in admin does not hold
14. Server rejects SoD conflict pairs on the new custom role

## Current UI issues worth fixing in the redesign

- Title capitalize turns "Create role" into "Create Role"
- Form fields sit on the page background, not in a glass card (only Permissions is a card)
- Template cards are custom buttons, not `interactive-glass-card`
- Input borders white/glass
- Long permission accordion; Report issue FAB overlaps chevrons
- Hydration warning in PermissionSelector
- After create, user lands on the older roles list, not Settings
- No unsaved-change guard if they hit Back

## Verify

Open `/dashboard/admin/roles/new`. Confirm Blank role selected, Create disabled until a name is typed, picking Viewer fills 7 permissions (and name if empty), Save asks for step-up.
