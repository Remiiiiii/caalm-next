# `/dashboard/admin/sso` (Single sign-on & SCIM)

Handoff for a UI redesign. Shared tokens: [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md).

## Purpose

Connect the organization's identity provider so people sign in with company SSO, and so SCIM can keep CAALM groups in sync with directory groups. Map each directory group to CAALM roles. Enterprise plan only.

SSO (single sign-on): people with listed email domains must sign in through the company IdP (identity provider). CAALM stops sending them an email sign-in code, except break-glass accounts.

SCIM (system for cross-domain identity management): the directory can add/remove people and groups. **Run directory sync now** pulls that state into CAALM.

## Who uses it

Only `sso.manage`. Page guard and APIs use that key. No read-only visitor mode.

Even with the permission, the form is disabled when the org is not entitled (`entitled === false`).

## Access and files

| Item | Value |
|---|---|
| Route | `/dashboard/admin/sso` |
| Page | `src/app/(root)/dashboard/admin/sso/page.tsx` |
| UI | `src/app/(root)/dashboard/admin/sso/SsoSettings.tsx` |
| Guard | `sso.manage` |
| Load | `GET /api/admin/sso` (`x-org-id`) and `GET /api/admin/roles?orgId=` (`roles.view`). If the org is not entitled, the SSO GET returns `connection: null` and empty `breakGlassEmails`. |
| Save | `PUT /api/admin/sso` (step-up on server) |
| Sync | `POST /api/admin/sso/sync` (step-up on server) |
| Desktop | Companion `/dashboard` prefix. Design laptop first. |

## How people reach it

- Chip **SSO & SCIM** on `/settings/roles` if `sso.manage`
- Direct URL
- There is no Back button on this page. It is a settings form, not a drill-in.

## Current layout

Live session (Growth trial, Dec 21, 2026): not entitled, SSOReady not configured, all fields disabled, both warning banners visible.

1. Root `page-container space-y-8 py-6`
2. Title **Single sign-on & SCIM**
3. Subtitle: "Let your identity provider sign people in and keep your groups in sync. Enterprise plans only."
4. Optional entitlement banner
5. Optional SSOReady-not-configured banner
6. Glass card: connection fields + switches
7. Section **Group to role mapping**
8. Footer bar: Sync (left) and Save (right)
9. Optional last-sync result card

### Warning banners

Both use amber (`border-amber-200 bg-amber-50 text-amber-800`) + `AlertTriangle`. Redesign should map to CAALM orange.

1. Not entitled: "SSO and SCIM provisioning need the Enterprise subscription tier. Upgrade to turn this on for your organization."
2. Server missing: "The SSOReady server isn't configured in this environment (SSOREADY_API_KEY). Settings can be saved but sign-in and sync won't work until it is."

Note: client `disabled = saving || !entitled`. Missing SSOReady does **not** disable the form. Copy says settings can still be saved.

### Connection card

Glass card, `CardContent space-y-5 p-6`.

Grid `md:grid-cols-2`:

| Field | Id | Placeholder | Notes |
|---|---|---|---|
| SSOReady organization ID | `sso-org-id` | `org_...` | |
| SSOReady external ID (optional) | `sso-external-id` | none | |

Full width:

- **Email domains**, placeholder "acme.com, acme.io"
- Helper: "People who sign in with one of these email domains are sent to your identity provider."
- Domains are a comma-separated string in the UI, parsed to a trimmed string array on save

Switches in a row:

- **SSO sign-in enabled**
- **SCIM provisioning enabled**

Helper copy (12px slate-500):

- "While SSO sign-in is on, people with these email domains must sign in through your identity provider. CAALM won't send them an email sign-in code."
- Break-glass: if `breakGlassEmails.length > 0`, list them and say each use is audited. Else: "No emergency accounts are set up. To add one for when your identity provider is down, contact CAALM support."

Break-glass emails are **display only**. This page cannot add them.

Disabled inputs use `disabled:opacity-80`.

### Group to role mapping

Section title `text-xl font-semibold sidebar-gradient-text`: **Group to role mapping**

Helper: "Map each identity-provider group to the roles its members receive. Admin-capable roles can never be mapped here."

Glass card:

- Empty: centered "No group mappings yet."
- Each mapping row: nested glass panel
  - Label **Identity provider group**, input placeholder "e.g. legal-team"
  - Trash icon, `aria-label="Remove mapping"`
  - Wrap of role checkboxes (`role.name`)
- **Add mapping**: ghost glass button, Plus icon. Appends `{ scimGroup: "", roleIds: [] }` locally. Not saved until Save settings.

Mapping edits are local until Save. Removing a row does not confirm.

The role checkbox list currently shows **every** org role from `GET /api/admin/roles`. The helper says admin-capable roles cannot be mapped. The form does not hide them.

On Save, the server rejects a mapping when the role is blocked for directory sync:

- Role id `role_super_admin`
- Role holds `users.assign_roles`, `roles.manage`, or `sso.manage`
- Role holds any `platform.*` key

Reject copy: `"{role name}" can manage access, so directory sync cannot assign it. Assign it to people by hand.`

Organization Admin is blocked because it can assign roles and manage roles. A redesign may mark blocked roles in the picker. Saving a blocked role must still fail.

Sync result also includes `blockedRoleIds` when a saved mapping later became blocked. That field is not shown today.

### Footer

`border-t border-slate-200 pt-6`, row on `sm:`

- Left: **Run directory sync now** (RefreshCw). Disabled when `syncing || !entitled || !scimEnabled`. Label while running: **Syncing…**
- Right: **Save settings** (`primary-btn`, Save). Disabled when `saving || !entitled`. Label **Saving…**

Save and Sync both call `ensureStepUp()` first. If the user cancels the code, nothing is sent.

### Last sync result

Shown only after a successful sync in this session (not persisted on reload).

Glass card, ShieldCheck + **Last sync result**

Grid of counts:

- Groups synced
- Members added
- Members removed
- Roles changed
- Deactivated
- Kept last admin
- Not invited
- Skipped for SoD

If `unmatchedMappings.length > 0`: amber text "Unmatched groups: a, b"

`blockedRoleIds` is on the result type but **not rendered**.

## Save payload

```json
{
  "ssoreadyOrganizationId": "trimmed or null",
  "ssoreadyExternalId": "trimmed or null",
  "domains": ["acme.com", "acme.io"],
  "enabled": true,
  "scimEnabled": true,
  "groupRoleMap": [{ "scimGroup": "legal-team", "roleIds": ["..."] }]
}
```

Success toast: "SSO settings updated", then reload.

Server also checks, and the UI must keep showing the plain error:

- Domains are lowercased, a leading `@` is stripped, must look like a real domain, at most 20
- A domain already used by another org is rejected
- Turning SSO or SCIM on needs `ssoreadyOrganizationId` or `ssoreadyExternalId`
- Turning SSO on needs at least one email domain
- Entitlement is Enterprise tier (`subscriptionTier === enterprise`)

## States to design

| State | UI |
|---|---|
| Page loading | Full-page spinner **Loading SSO settings…** |
| Not entitled | Banner, form disabled, Save/Sync disabled |
| Entitled, SSOReady missing | Banner, form enabled, sign-in/sync will not work until configured |
| Entitled, configured | Form enabled |
| SCIM off | Sync disabled even if entitled |
| Saving | Save disabled, "Saving…" |
| Syncing | Sync disabled, "Syncing…" |
| Sync success | Result card |
| Mapping empty | Empty line + Add mapping |

## Functionality that must survive a redesign

1. Gate `sso.manage`
2. Load connection, entitlement, serverConfigured, breakGlassEmails, and role options
3. Disable editing when not entitled
4. Parse domains from a comma-separated field
5. SSO and SCIM switches
6. Show break-glass emails, do not edit them here
7. Add / edit / remove group-to-role mappings locally
8. Save requires step-up, PUT, toast, reload
9. Sync requires step-up, only when entitled and SCIM on, show result
10. Keep both warning banners and their meaning
11. Org header on admin calls
12. Save still rejects admin-capable and platform roles in a mapping
13. Domain and enablement validation stays on the server, with plain errors in the toast

## Current UI issues worth fixing in the redesign

- `page-container` centering
- Title not `.h1`
- Amber banners instead of CAALM orange
- No Back or breadcrumb to `/settings/roles`
- Role mapping is a long wrap of checkboxes, hard to scan when many roles exist
- Admin-capable roles are not visually blocked in the picker
- Input borders are white/glass
- No skeleton
- Last sync result disappears on refresh
- `blockedRoleIds` unused in the UI
- Footer Sync is a ghost glass button, Save is primary. Keep that hierarchy.

## Verify

Open `/dashboard/admin/sso` as `sso.manage`. On a non-Enterprise org, confirm both banners (if SSOReady is also unset), disabled fields, disabled Save and Sync. On an entitled org, confirm fields enable, Add mapping adds a row, Save asks for step-up.
