# Shared design, shell, and constraints

Read this before restyling any RBAC admin page. Page files assume these tokens and widgets.

## App shell (do not restyle)

Every route in this handoff renders inside `src/app/(root)/layout.tsx`:

- Left sidebar (CAALM logo, Dashboard tree, Storage, signed-in user)
- Top header (Ask CAALM, avatar, notifications, mail, logout)
- Soft wave / fabric background behind a frosted content pane
- Bottom-right **Report issue** pill
- Toast region (`Notifications alt+T`)

The redesign is the **page body** only.

## Page width

CAALM pages should be full content width:

```
w-full px-4 sm:px-6 lg:px-8 xl:px-12
```

Do not wrap the page in `max-w-*` or `mx-auto`.

**Current mismatch (important):** groups, access reviews, SSO, and `/dashboard/admin/roles` use `className="page-container"`. In `src/app/globals.css` that class is defined twice. The later rule wins:

- `mx-auto flex w-full max-w-7xl flex-col items-center gap-8`

That centers children and caps width. On groups, the search field sits in the middle of the page because the parent is a centered column. Settings roles, create role, clone, and role detail use the explicit full-width padding instead.

A redesign should switch list/form pages to the full-width container so they match Settings, Contracts, and Licenses.

## Color and type

| Token | Value | Use |
|---|---|---|
| Brand blue | `#0f5384` | Links, table primary titles, focus rings |
| Teal | `#078FAB` | Focus on inputs, progress |
| Gradient text | `.sidebar-gradient-text` (`#12477d` to `#03afbf`) | Page titles, section titles, card titles |
| Body | `text-slate-700` (`#334155`) | Darkest allowed text |
| Secondary | `text-slate-600` | Subtitles |
| Muted | `text-slate-500` | Captions, placeholders |
| Font | Poppins (`font-poppins` on body) | All UI, including IDs |
| Page title (standard) | `.h1 capitalize sidebar-gradient-text` | 34px / 42px / 700 at `lg` |
| Section title | `text-xl font-semibold sidebar-gradient-text` | Used today on create / detail |
| Card title | `.h5 sidebar-gradient-text` | 16/24, weight 600 |
| Caption | `.caption text-slate-500` | 12/16 |

Groups, access reviews, and SSO currently use `text-3xl font-bold sidebar-gradient-text` (30px) instead of `.h1` (34px). `.h1` also applies `capitalize`, so "Create role" renders as "Create Role" and "Clone role" as "Clone Role".

## Glass cards

Every card / table shell:

```tsx
<Card className="glass-card overflow-hidden">
  <div className="glass-card-cap" />
  <CardContent>...</CardContent>
</Card>
```

CSS today:

- Fill: `rgba(255, 255, 255, 0.55)`
- Blur: `12px`
- Border: `1px solid rgba(255, 255, 255, 0.5)`
- Shadow: `0 8px 32px 0 rgba(31, 38, 135, 0.15)`
- Cap: absolute top bar, height `1rem`, `#d6d7d8` at 0.7 opacity
- Cap sibling gets `margin-top: 1rem`

Do not invent a flat white card (`bg-white` + `border-slate-200`).

Some list tables add extra classes on top of `glass-card`: `border border-white/40 bg-white/30 shadow-lg backdrop-blur`. Prefer the shared `.glass-card` tokens.

## Buttons

| Kind | Class | Notes |
|---|---|---|
| Primary | `btn-primary` or `primary-btn` | Teal-to-navy gradient, pill, height `1.65rem`, Lucide icon `h-4 w-4` + label |
| Delete | `delete-btn` | Solid error, icon + label |
| Ghost secondary | glass ghost: `bg-white/20 backdrop-blur border border-white/40` | Back, Compare, Sync |
| Dialog Cancel | `variant="ghost"` + `DIALOG_CANCEL_BTN_CLASS` from `@/components/ui/dialog-cancel` | Several dialogs today use plain ghost without this class. Redesign should apply the shared Cancel. |

Primary buttons sit on the right of a header row when they are the page CTA.

## Inputs

Style guide wants `border-[0.25px] border-slate-300` (or `.glass-form-control`). These admin pages currently use `border-white/40 bg-white/40`. A redesign should move fields to the style-guide border so they stay visible on glass.

Search fields should use `SearchField` from `@/components/ui/search-field`. Today several pages hand-roll `Input` with a placeholder.

Date fields use `CaalmDatePicker`.

Boolean on/off uses shadcn `Switch`. Multi-option view switches use `SegmentedToggle` (sliding white thumb, selected text `#0f5384`).

## Data tables

Use `@/components/ui/caalm-data-table`:

- Shell: `CaalmDataTable`
- Header row: `DATA_TABLE_HEADER_ROW` (light grey band)
- Header cell: `DATA_TABLE_HEADER_CELL`
- Clickable row: `DATA_TABLE_BODY_ROW_CLICKABLE`
- Primary title: `DATA_TABLE_PRIMARY_TITLE` (`font-semibold text-navy-blue`)
- Body text: `DATA_TABLE_BODY_TEXT`
- Actions header: no visible "Actions" label, `sr-only` only
- Empty: `CaalmDataTableEmpty`
- Loading inside a card: `CaalmDataTableSkeleton`, not a branded spinner

Page-level first fetch may still use `LoadingSpinner` (`size="lg"`). Style guide prefers a skeleton that mirrors the layout. Prefer skeletons in a redesign.

## Badges

Do not use unstyled shadcn `Badge` variants as the final look. Use:

```
inline-block px-2 py-0.5 text-xs rounded-full border
```

| Meaning | Classes |
|---|---|
| Default / info | `bg-blue/10 text-blue border-blue/20` |
| Custom / inactive | `bg-slate-100 text-slate-600 border-slate-200` |
| Success | `bg-green/10 text-green border-green/20` |
| Warning | `bg-orange/10 text-orange border-orange/20` |
| Danger | `bg-red/10 text-red border-red/20` |

`/settings/roles` already uses this pill pattern (`Default` / `Custom`). Role detail and access reviews still use shadcn `Badge variant="default" | "secondary"`.

## Dialogs

Use `AppDialog` (forms) or `ConfirmDialog` (confirms / destructive). Do not invent a third chrome.

- Form width: `size="form"` (`max-w-[520px]`)
- Confirm width: `max-w-[460px]`
- Overlay: light blur, header wash `bg-[#eefcfe]/60` (or `bg-red/5` if destructive)
- Pending: disable buttons and close, show "Saving…" / "Creating…"
- Errors: keep the dialog open, plain language via `toUserFacingErrorMessage`

## People

Always render `Avatar` from `@/components/ui/avatar` (photo, else initials). Do not show a bare name where a face is expected, except beside the avatar in a table or picker.

## Warnings

Amber banners today: `border-amber-200 bg-amber-50 text-amber-800`. Style guide prefers CAALM orange pills (`bg-orange/10 text-orange border-orange/20`) over Tailwind amber. Map warnings to CAALM orange on redesign.

Error banners: `border-red/20 bg-red/5 text-red`.

## Empty state (current)

Groups, access reviews, and the older roles list use:

- Illustration `/assets/icons/no-data.svg` at 250x250
- Heading **OOPS!**
- One sentence

A redesign can replace "OOPS!" with a calmer empty state, as long as the action (Create group / Start review) stays reachable.

## Loading

Today most of these pages blank to a branded spinner with a label (`Loading groups…`, `Loading role…`). Prefer a layout-matching skeleton.

## Permissions (no role-name bypass)

Access is permission keys, never `if (role === "Super Admin")`.

| Key | Used for |
|---|---|
| `roles.view` | Open groups list, roles list, role detail, create role page |
| `roles.manage` | Create/delete groups, create/clone/edit roles, save scope on groups |
| `users.assign_roles` | Add/remove role members, change member end dates |
| `access_reviews.manage` | Entire access reviews tree |
| `sso.manage` | Entire SSO page |

Step-up (emailed 6-digit code) is required by the APIs for: SSO save, SSO sync, create role, save role permissions, add / change / remove role member, save scope rule, start an access review, and apply access-review revocations.

The client does **not** always open the code dialog first. Today the page calls `ensureStepUp()` before SSO save, SSO sync, create role, and add / change member. Start review, remove member, and Save rule post without a local prompt, so those writes fail unless a recent code is still valid. A redesign should keep the server check and should prompt for the code on every write that needs it.

Org scope: client sends `x-org-id` (or `orgId` query) from `OrganizationContext`. APIs re-check org.

## Shared widget: PermissionSelector

File: `src/components/admin/PermissionSelector.tsx`

Used on: `/settings/roles`, create role, clone role, role detail.

Layout:

1. Search input: "Search permissions by name, key, or category…"
2. Optional SoD (separation of duties) banner
3. Accordion, one item per category, A to Z
4. Each header: category name, `n/total` count badge, Select All / Deselect All text button, category Switch
5. Expanded rows: permission name, optional red **Sensitive** badge, description, raw key in 10px slate, grant Switch on the right

Categories in this org (22): Ai, Approvals, Audit, Audit Lab, Calendar, Clauses, Constituents, Contract Templates, Contracts, Donations, Events, Funding, Gifts, Integrations, It, Licenses, News, Platform, Proposals, Settings, Tickets, Users.

SoD pairs (conflict if both are on the same custom role):

- `contracts.create` + `contracts.approve`
- `contracts.create` + `contracts.sign`
- `contracts.edit` + `contracts.approve`
- `events.invite` + `events.approve`
- `licenses.create` + `licenses.approve`
- `licenses.create` + `licenses.sign`
- `licenses.edit` + `licenses.approve`

`enforceSod` defaults to true, so the banner is a red **Separation of duties conflict**. `/settings/roles` passes `enforceSod={!isSystemRole}` so default roles show an orange warning instead. Role detail does **not** pass that flag, so Organization Admin currently shows a red conflict list even though the role is read-only and built-in. A redesign should treat default roles as warning-only, matching Settings.

Known bug: Next.js reports a hydration mismatch in `PermissionSelector` around the Select All control (`PermissionSelector.tsx` lines 218 and 227). Not a visual spec item, but it is live.

## Shared widget: ScopeRuleEditor

File: `src/components/admin/ScopeRuleEditor.tsx`

Used on role detail (and group detail). Fields:

- Amber helper: leave blank for unrestricted contract access. Scope only narrows. It never grants keys the role lacks.
- Departments (comma-separated, placeholder `Legal, Finance`)
- Jurisdictions (comma-separated, placeholder `US, EU`)
- Excluded confidentiality: Public, Internal, Confidential, Restricted
- Footer: "No restriction set." or a narrowing warning, plus **Save rule**

Load: `GET /api/admin/scope-rules?subjectType=role&subjectId=...`  
Save: `PUT /api/admin/scope-rules`

On `/dashboard/admin/roles/role_org_admin`, scope is editable when the viewer has `roles.manage`, even though name and permissions are locked. Members still follow `users.assign_roles`.

## Shared widget: UserSearchPicker

Debounced search (`GET /api/users/search?q=`), min 2 characters. Result row: avatar, name, email. After pick: avatar, name, email, **Change**. Exclude IDs already on the role.

## Related routes the redesign must not break

| Route | Role |
|---|---|
| `/dashboard/admin/roles` | Older roles list. Create/clone/detail Back buttons go here. |
| `/dashboard/admin/roles/compare` | Side-by-side role compare |
| `/dashboard/admin/groups/[groupId]` | Group members, granted roles, scope |
| `/dashboard/admin/access-reviews/[reviewId]` | Keep / revoke holders, export, close |
| `/settings/organization` | Embeds the older `RolesManagement` list |
| `/dashboard/it/team/roles` | IT copy of `RolesManagement` |
| `/dashboard/user-management` | Assign roles to people |
| `/settings/permissions` | Signed-in user's own access (read-only) |

## Redesign checklist (all pages)

- [ ] Full-width page shell, no `page-container` centering
- [ ] `.h1 capitalize sidebar-gradient-text` page titles
- [ ] Glass cards with cap
- [ ] CAALM pills, not raw shadcn Badge
- [ ] Style-guide input borders
- [ ] `SearchField` for search
- [ ] Table empty / skeleton patterns
- [ ] Shared dialog Cancel class
- [ ] Keep permission gates, step-up, org headers, and API contracts
- [ ] Keep user-facing error copy plain
- [ ] Leave room so Report issue FAB does not cover accordion chevrons or table actions
