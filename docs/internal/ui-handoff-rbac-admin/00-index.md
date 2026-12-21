# RBAC admin pages: UI and functionality handoff

Date: Dec 21, 2026

This folder is a handoff for a UI design agent. Each file describes one live CAALM page: what it does, who can open it, how it looks today, and what a redesign must keep.

Read **01** first. Then open the page file you are restyling.

## Files

| File | Route |
|---|---|
| [00-index.md](./00-index.md) | This map |
| [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md) | Shell, tokens, shared widgets, redesign rules |
| [02-dashboard-admin-groups.md](./02-dashboard-admin-groups.md) | `/dashboard/admin/groups` |
| [03-settings-roles.md](./03-settings-roles.md) | `/settings/roles` |
| [04-dashboard-admin-access-reviews.md](./04-dashboard-admin-access-reviews.md) | `/dashboard/admin/access-reviews` |
| [05-dashboard-admin-sso.md](./05-dashboard-admin-sso.md) | `/dashboard/admin/sso` |
| [06-dashboard-admin-roles-new.md](./06-dashboard-admin-roles-new.md) | `/dashboard/admin/roles/new` |
| [07-dashboard-admin-roles-role-org-admin.md](./07-dashboard-admin-roles-role-org-admin.md) | `/dashboard/admin/roles/role_org_admin` |
| [08-dashboard-admin-roles-new-clone-from-role-org-admin.md](./08-dashboard-admin-roles-new-clone-from-role-org-admin.md) | `/dashboard/admin/roles/new?cloneFrom=role_org_admin` |

## How these pages fit together

Think of access like a keycard office:

1. **Roles** are job titles. Each title holds a list of permissions (keys).
2. **`/settings/roles`** is the org admin's map of every role, who has it, and which keys it holds.
3. **`/dashboard/admin/roles/new`** stamps a new custom role. Add `?cloneFrom=role_org_admin` to copy Organization Admin, then edit the copy.
4. **`/dashboard/admin/roles/role_org_admin`** is the detail page for the built-in Organization Admin role. It is read-only for name, description, and permissions. Clone is the way to customize it.
5. **Groups** bundle people so they all get the same roles at once.
6. **Access reviews** are periodic audits: who holds sensitive keys, keep or revoke.
7. **SSO / SCIM** lets the company's identity provider (Okta, Entra, and similar) sign people in and sync groups.

Entry path for most admins today:

- Sidebar **My Roles & Permissions** shows **View My Access** (`/settings/permissions`) for everyone.
- **Roles & Permissions** (`/settings/roles`) is in the Settings nav group (`requiresElevated: true`) and needs `roles.view`.
- From `/settings/roles`, chip links go to Groups, Access reviews, and SSO & SCIM.
- `/dashboard/admin/roles` is a second roles list (Default / Custom tables, Compare). Create, clone, and role detail go Back to that list, not to `/settings/roles`.

## Hard rules for the redesign

1. Keep every behavior, API call, permission gate, and confirmation in these docs. Restyle layout, density, empty states, and chrome.
2. Use CAALM tokens from `01`. Do not invent a new palette, font, or card style.
3. These screens sit inside the authenticated app shell (sidebar, header, wave background, Report issue button). Do not restyle that shell.
4. Copy stays plain English. No em dash in UI copy.
5. Darkest body text is `text-slate-700`. No black text.
6. Product is desktop-first. Role admin routes (`/dashboard/admin/roles*`) already force a laptop via `DESKTOP_OVERRIDE_PREFIXES`. Groups, access reviews, and SSO currently sit under the `/dashboard` companion prefix, so they can still open on a phone. A redesign should still be designed for laptop first.
7. Do not add a second workflow engine. Access reviews stay the existing certify / keep / revoke flow.

## Source of truth in code

| Area | File |
|---|---|
| Style guide | `.cursor/rules/global-style-guide.mdc` |
| Tokens / CSS | `src/app/globals.css` |
| Permissions catalog | `src/constants/permissions.ts` |
| Page guards | `src/lib/rbac/dashboard-access-policy.ts` |
| Shared permission editor | `src/components/admin/PermissionSelector.tsx` |
| Shared scope editor | `src/components/admin/ScopeRuleEditor.tsx` |
| Shared people picker | `src/components/admin/UserSearchPicker.tsx` |

Live inspection for this handoff used localhost with a Super Admin session on Dec 21, 2026. Counts below (roles, members, empty lists) reflect that org at that moment.
