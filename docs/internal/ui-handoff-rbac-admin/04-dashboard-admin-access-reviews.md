# `/dashboard/admin/access-reviews` (Access reviews)

Handoff for a UI redesign. Shared tokens: [01-shared-design-and-constraints.md](./01-shared-design-and-constraints.md).

## Purpose

Start a periodic certification of **sensitive** access. The review snapshots everyone who currently holds the chosen sensitive permissions. Reviewers later keep or revoke each holder on the detail page, then apply revocations with an audit trail.

This file covers the **list + start** page. Row click and successful start go to `/dashboard/admin/access-reviews/[reviewId]`. Keep the handoff to that detail page.

Analogy: a roll-call sheet. You pick which dangerous keys to check, CAALM prints who holds them, and a reviewer ticks keep or take away.

## Who uses it

Only people with `access_reviews.manage`. The page guard and both list APIs use that same key. There is no view-only mode on this route.

## Access and files

| Item | Value |
|---|---|
| Route | `/dashboard/admin/access-reviews` |
| Page | `src/app/(root)/dashboard/admin/access-reviews/page.tsx` |
| UI | `src/app/(root)/dashboard/admin/access-reviews/AccessReviewsManagement.tsx` |
| Guard | `requireDashboardPathAccess` needs `access_reviews.manage` |
| List | `GET /api/admin/access-reviews` |
| Start | `POST /api/admin/access-reviews` body `{ name, permissionKeys, dueAt? }` |
| Catalog | `GET /api/admin/permissions?orgId=` then keep only keys in `SENSITIVE_PERMISSIONS`. That catalog API needs `roles.view`. The page itself only requires `access_reviews.manage`. |
| Org header | `x-org-id` |
| Desktop | Companion `/dashboard` prefix. Design laptop first. |

## How people reach it

- Chip **Access reviews** on `/settings/roles` (shown only with `access_reviews.manage`)
- Direct URL
- Detail page **Back** returns here

## Current layout

Live empty state (this org, Dec 21, 2026): no reviews yet.

1. Root: `page-container space-y-8 py-6` (centering / max-width issue from 01)
2. Header: title **Access reviews**, subtitle, **Start review**
3. Loading, empty, or table. **No search bar.**
4. Start dialog

### Header copy

- Title: **Access reviews** (`text-3xl font-bold sidebar-gradient-text`)
- Subtitle: "Periodically certify who holds sensitive access. Reviewers keep or revoke each holder, then the revocations apply with an audit trail."
- CTA: Plus + **Start review**, `primary-btn`, `PermissionGate` `access_reviews.manage`

### Loading

`LoadingSpinner` **Loading access reviews…**

### Empty

- `/assets/icons/no-data.svg`, alt "No access reviews found"
- **OOPS!**
- "No access reviews yet. Start one to certify sensitive access."

### Table

Columns:

| Column | Content |
|---|---|
| Name | primary title |
| Status | shadcn Badge: **Open** (`default`) or **Closed** (`secondary`) |
| Permissions reviewed | `permissionKeys.length`, tabular nums |
| Due | `toLocaleDateString()` or `—` |

Entire row is clickable to `/dashboard/admin/access-reviews/[id]`. No row actions, no delete, no filter, no pagination.

A redesign should replace Open/Closed with CAALM pills: Open as info/blue or success/green, Closed as neutral slate. Capitalize. No dots inside the pill.

## Start access review dialog

Opened from **Start review**. Live dialog inspected.

`AppDialog size="form"`

- Icon: `ClipboardCheck`
- Title: **Start access review**
- Description: "Snapshot everyone who currently holds the selected permissions."
- Fields:
  1. **Name**, placeholder "e.g. Q1 sensitive access certification"
  2. **Due date (optional)**, `CaalmDatePicker`, placeholder "No due date"
  3. **Permissions to review**: scroll box `max-h-56`, glass border, checkbox list
- All sensitive catalog items start **checked**
- Empty catalog copy: "No sensitive permissions found in the catalog."
- Footer: Cancel (plain ghost), **Start review** (`primary-btn`)
- Start disabled unless name is non-empty **and** at least one permission is checked
- Pending: **Starting…**
- Success toast: "Access review started", then navigate to the new review detail
- Failure toast: user-facing error
- The start API (`POST /api/admin/access-reviews`) requires a recent step-up session. This dialog currently posts without calling `ensureStepUp()`, so Start can fail with a step-up error unless the admin already confirmed a code. A redesign should open the 6-digit code prompt before Start.

Checkbox labels are the catalog **name** (for example "Approve Contracts", "Manage Roles"), not the raw key.

Sensitive keys (27) from `SENSITIVE_PERMISSIONS`:

`users.assign_roles`, `roles.manage`, `access_reviews.manage`, `sso.manage`, `users.deactivate`, `users.impersonate`, `settings.billing`, `contracts.approve`, `contracts.sign`, `licenses.approve`, `licenses.sign`, `licenses.delete`, `clauses.delete`, `contract_templates.delete`, `approvals.override`, `tickets.delete`, `tickets.assign`, `tickets.resolve`, `it.manage_database`, `it.manage_api_keys`, `it.manage_deployments`, `platform.diagnose`, `platform.manage_schema`, `platform.force_delete`, `platform.view_all_orgs`, `platform.system_settings`, `platform.elevate`

The dialog list is long. It needs a better picker in a redesign (search, select all / none, grouped by area) without changing which keys are eligible.

Due date is optional. Omitting it sends `dueAt: undefined`.

## Downstream detail page (keep the link)

`/dashboard/admin/access-reviews/[reviewId]`:

- Back to this list
- Review name + Open/Closed badge
- Summary: holders, pending, keep, revoke, applied
- Export CSV / PDF
- Table: Holder (avatar + name, **You** badge if self), Role, Via (Direct or Group), Decision
- Open review: Keep / Revoke per row. Self rows are locked.
- Footer: Save decisions, Apply revocations (destructive, step-up), Close review
- Close blocked until every item has a decision **and** revocations are applied
- Apply revocations also needs `users.assign_roles`, plus step-up. Save decisions and Close do not require step-up today.

The list page does not record decisions. After Start, the admin must land on detail.

## States to design

| State | UI |
|---|---|
| Loading | Spinner / skeleton |
| Empty | Empty + Start review |
| Populated | Table of reviews |
| Start dialog | Name, due, permission checks |
| Start blocked | Name empty or zero permissions |
| Catalog fetch failed | Dialog still opens, permission list empty (current fetch swallows errors) |
| List fetch failed | Toast "Failed to fetch access reviews" |

## Functionality that must survive a redesign

1. Entire page requires `access_reviews.manage`
2. List all org reviews
3. Row opens detail
4. Start dialog defaults to all sensitive permissions selected
5. Start requires a name and at least one permission
6. Optional due date
7. After start, open the new review
8. Org header on fetches
9. No silent drop of the snapshot behavior: start still creates a point-in-time holder list on the server
10. Start must satisfy the server step-up check. Prompt for the emailed code if the session is not already confirmed.

## Current UI issues worth fixing in the redesign

- `page-container` centering
- Title not `.h1`
- Open/Closed uses default shadcn Badge
- No search / status filter, even though the list will grow
- Start dialog permission list is a long unsearchable checkbox column
- Empty "OOPS!"
- No skeleton
- Dialog Cancel missing shared Cancel class
- Catalog load errors are silent (`.catch(() => {})`)
- Start posts without a client step-up dialog even though the API requires one

## Verify

Open `/dashboard/admin/access-reviews`. Confirm empty or table, Start review dialog with sensitive permissions pre-checked, and that Start stays disabled until a name is typed.
