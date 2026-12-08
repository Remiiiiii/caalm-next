# Ask CAALM Feedback Dashboard — Functionality Spec

Nov 29, 2026 · Draft

Mockup (layout only): https://claude.ai/artifact/CGGPK45iEaqn1WNQJwUmsR

## 1. Purpose

Give IT and engineering one place to see how Ask CAALM's answers are being rated, why answers miss, and which conversations to look at, so they can find and fix bad answers.

This spec covers **what the page does and the data rules behind it**. It does not set colors, spacing or component choices; those follow `global-style-guide.mdc` and the IT route rules.

## 2. Who uses it

| Person | What they need |
|---|---|
| IT / engineering (primary) | Spot answer-quality problems, read the comments, open the conversation behind a bad rating |
| Org admin (secondary) | See whether the assistant is getting better over time |

Regular users never see this page. It is read-only for everyone: nobody can edit or delete feedback from it.

## 3. How feedback is stored today

Verified in the code on this branch.

- `POST /api/assistant/feedback` (`src/app/api/assistant/feedback/route.ts`) writes **one audit-log row per submission** through `logAuditEvent`. There is no feedback table.
- Fields on that row:

| Field | Value |
|---|---|
| `target_type` | `"assistant_feedback"` (this is how feedback rows are found) |
| `target_id` | `messageId`, else `conversationId`, else `"unknown"` |
| `event_title` | `"Assistant feedback: up"` or `"Assistant feedback: down"` |
| `action` | `"create"` |
| `module` | `"system"` |
| `user_id`, `user_name`, `user_email`, `orgId` | the person who rated |
| `$createdAt` | when it was submitted |
| `metadata` (JSON string) | `source: "ai_assistant"`, `rating` (`up` / `down`), `reasons` (string array, down only), `comment` (≤ 500 chars, optional), `conversationId`, `messageId` |

- Reason values come from `FEEDBACK_REASONS` in `CaalmAssistantSheet.tsx`: `wrong_info`, `incomplete`, `confusing`, `off_topic`, `other`. Thumbs down requires at least one.
- When feedback is sent:
  - **Thumbs up**: sent right away on click, fire-and-forget (no error shown if it fails).
  - **Thumbs down**: the click alone sends **nothing**. A row is written only when the person also submits the "What went wrong?" form with at least one reason.
- `logAuditEvent` failures are swallowed (`.catch(() => undefined)`), so a failed write is silent.

## 4. Problems to fix before (or with) the dashboard

These come from the current code. Without them, some numbers on the page would be wrong or some links would go nowhere.

| # | Problem | Effect on the dashboard | Fix |
|---|---|---|---|
| P1 | A just-received answer has a temporary client ID (`local-a-<timestamp>` in `useCaalmAssistant.ts`). The real message `$id` only appears after the history reloads. Feedback given right after an answer stores the temporary ID. | "Open conversation" can find the conversation but not the exact message that was rated. | Return the saved assistant message `$id` in the chat API response and use it as the message's `id` on the client. |
| P2 | Clicking thumbs up twice, or up then down, sends a new row each time. Nothing marks a rating as replaced. | Counts would double-count a person changing their mind. | Dashboard rule: count only the **latest rating per (`user_id`, `messageId`)** (see §6). Optional: also stop the client from re-sending the same rating. |
| P3 | A thumbs-down click without the form is never recorded. | "Thumbs down" really means "thumbs down **with reasons submitted**." | Label it that way on the page (§6). Optional later: send a reason-less `down` on click and allow reasons to be added after. That needs the route's "at least one reason" rule relaxed. |
| P4 | `logAuditEvent` trims `metadata` that would go over 2,000 characters and keeps only a few core fields, which drops `rating`, `reasons` and `comment`. Feedback rows normally stay under the limit (the comment is capped at 500), but it isn't guaranteed. | A trimmed row has no rating and can't be counted. | Skip rows with no `rating` and count them as "unreadable" in the server log. Long term: move feedback to its own table (§11, D3). |
| P5 | Admins can't read other people's conversations: `getConversationForUser` only returns a conversation to its owner. | "Open conversation" can't work for a reviewer as-is. | Add a read-only, org-scoped reader for reviewers (§8), after the privacy decision in §11, D1. |

## 5. Route and access

- **Route:** `/dashboard/it/assistant-feedback` (IT area, per the roadmap's TODO 8 location). Follow `it-routes-buttons.mdc` and `it-routes-dropdowns-and-header.mdc`.
- **Navigation:** a link from the IT section's nav, and from the assistant troubleshooting page (roadmap TODO 8) for people with access.
- **Permission:** `audit.view` (`PERMISSIONS.AUDIT.VIEW`), because the data lives in the audit log. See §11, D2 if you want a dedicated permission instead.
- **Org scoping:** every query filters on the signed-in user's `orgId`. Nobody sees another org's feedback.
- No access → the page's normal 403 handling, with no data sent to the browser.

## 6. Counting rules (used by every number on the page)

1. **Feedback row:** an audit-log row where `target_type = "assistant_feedback"`, `orgId` = the viewer's org, and `$createdAt` is inside the selected date range.
2. **Unreadable rows:** a row whose metadata can't be parsed or has no `rating` is left out of every number (P4).
3. **One rating per person per answer:** group rows by (`user_id`, `messageId`) and keep only the newest (P2). Rows with no `messageId` aren't grouped and each counts once.
4. **Previous period:** the same length, ending right before the selected range starts (e.g. 30 days → the 30 days before that). It uses the same rules.

| Number | Definition |
|---|---|
| Answers rated | Count of ratings after rule 3 |
| Helpful rate | `up ÷ (up + down)`, shown as a percentage with 1 decimal. Shown as "—" when there are 0 ratings |
| Thumbs down (with reasons) | Count of `down` ratings. Subtitle: the most-picked reason and its count |
| Left a comment | Count of ratings with a non-empty `comment`. Subtitle: % of all ratings |
| Change vs previous period | Answers rated: % change. Helpful rate: change in points. Shown as "New" when the previous period had 0 ratings |
| Reason share | For each reason: count of `down` ratings that include it ÷ count of `down` ratings. A rating can have several reasons, so shares can add up to more than 100%. The page says so |
| Helpful rate by week | Helpful rate per calendar week (Mon–Sun, org's time zone, else UTC) for the last 12 weeks, whatever range is picked. A week with 0 ratings shows a gap, not 0% |

## 7. Page behavior

### 7.1 Controls

- **Date range:** 7, 30 (default) or 90 days. Changes the tiles, reasons, table and export. Not the 12-week chart.
- **Table filter:** All (default) / Not helpful / With comment. Changes only the table and its count line.
- **Person filter (optional, v1.1):** pick one person.
- Range and filter are kept in the URL query (`?range=30&filter=down`) so a view can be shared and survives a reload.

### 7.2 Recent feedback table

- Columns: When, Person, Rating (Helpful / Not helpful), Reasons, Comment, Open conversation.
- Newest first, 25 per page, with paging. The footer says "Showing X–Y of Z."
- Reasons show as labels ("Wrong info"), not raw values. An unknown value shows as-is.
- "When" shows in the viewer's local time. Hover shows the full timestamp.
- A comment longer than about two lines is cut off with "Show more"; it expands in place.
- **Comments are plain text.** Never render them as HTML or Markdown.

### 7.3 Open conversation

- Opens a read-only side sheet: the conversation title, then its messages in order, with the rated message highlighted and scrolled into view.
- If the rated message can't be found (P1, or deleted), show the conversation with a line saying "We couldn't find the exact answer that was rated."
- If the conversation itself is gone, show "This conversation was deleted." in place of the sheet.
- Disabled, with a tooltip explaining why, when the row has no `conversationId`.

### 7.4 Export CSV

- Exports the rows that match the current range and table filter, after rule 3 of §6.
- Columns: `submitted_at` (ISO 8601 UTC), `user_name`, `user_email`, `rating`, `reasons` (`;`-separated labels), `comment`, `conversation_id`, `message_id`.
- Guard against CSV formula injection: prefix a cell starting with `=`, `+`, `-` or `@` with `'`.
- Writes an audit event (`action: "export"`, `target_type: "assistant_feedback_export"`), like other exports.
- Requires `audit.export` in addition to view access. Without it, the button is hidden.

### 7.5 States

| State | What the page shows |
|---|---|
| Loading | Skeletons for the tiles, chart, reasons and table |
| No feedback in range | Tiles show 0 or "—". Chart and reasons show "No ratings in this period." Table shows "No feedback matches this filter." |
| Load failed | A message that says what failed and offers Retry (per `user-facing-errors.mdc`). No raw error text |
| Partial data (some rows unreadable) | The numbers count only readable rows. Nothing is shown to the user. The server logs how many rows were skipped |

## 8. API

Each route checks the session, `audit.view`, and the org (per `api-route-authz.mdc`), and adds the route to the API authorization test matrix.

| Route | Returns |
|---|---|
| `GET /api/it/assistant-feedback/summary?range=30` | Tiles, change vs previous period, reason shares, 12-week series |
| `GET /api/it/assistant-feedback?range=30&filter=all&page=1` | One page of table rows plus the total count |
| `GET /api/it/assistant-feedback/export?range=30&filter=all` | CSV file (also needs `audit.export`) |
| `GET /api/it/assistant-feedback/conversations/[id]` | Read-only conversation and messages for the side sheet. Org-checked, not owner-checked. Depends on §11, D1 |

Implementation notes:

- Query the audit-log table with `Query.equal("target_type", "assistant_feedback")`, `Query.equal("orgId", …)`, and a `$createdAt` range. Check that `target_type` and `orgId` are indexed. If not, add the index.
- The counting rules need all rows in the range, so the summary reads them in pages (500 per call) on the server. At expected volume (hundreds to low thousands per org per quarter) that's fine. Past about 20,000 rows in a range, move to §11, D3.
- Put the counting logic in a pure function (`src/lib/assistant/feedback-stats.ts`) that takes rows and returns the numbers, so it can be unit-tested without the database.

## 9. Not in this version

- Changing or deleting feedback, or replying to the person who left it.
- A review status ("seen", "fixed") on feedback. That needs somewhere to store it (§11, D3).
- Showing the question and answer text inline in the table. The side sheet covers that.
- Alerts when the helpful rate drops.
- Feedback from anywhere other than Ask CAALM.

## 10. Acceptance criteria

- [ ] Only people with `audit.view` can load the page or its API routes. Others get 403, and no feedback data reaches the browser.
- [ ] Every number only includes the viewer's org.
- [ ] A person who rates the same answer up, then down, counts once, as down.
- [ ] Helpful rate, thumbs down, comments and reason shares match §6 on a known test data set.
- [ ] Reason shares can add up to more than 100%, and the page says why.
- [ ] Changing the range updates tiles, reasons, table and export, but not the 12-week chart.
- [ ] Range and filter survive a reload and a shared link.
- [ ] Comments containing HTML or script show as plain text.
- [ ] Open conversation shows the right conversation, highlights the rated answer when it can be found, and says so when it can't.
- [ ] Export matches the table's rows, guards against formula injection, needs `audit.export`, and writes an export audit event.
- [ ] Empty, loading and error states match §7.5.
- [ ] P1 is fixed: feedback given right after an answer stores the saved message `$id`.

## 11. Open decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | May reviewers read other people's assistant conversations? | (a) Yes, read-only, every read logged. (b) Only the rated answer and the question before it. (c) No; the dashboard shows the comment only | (b). It's enough to judge the answer and exposes the least. Each read writes an audit event |
| D2 | Which permission gates the page? | `audit.view`, `it.view_analytics`, or a new `assistant.feedback_view` | `audit.view` for v1, since the data is in the audit log. Add a dedicated permission if non-auditors need it |
| D3 | Keep reading feedback from the audit log, or give it its own table? | Audit log only / own table with an audit event as well | Audit log for v1. Move to a table when review status (§9) or volume (§8) calls for it. That also fixes P4 |
| D4 | Record a thumbs-down click with no form? | Keep as today (P3) / record it and let reasons be added later | Keep as today for v1. Revisit if few people finish the form |

## 12. Test plan

- **Unit** (`feedback-stats.test.ts`): de-duplication, previous-period math, divide-by-zero, reason shares over 100%, weekly gaps, unreadable rows, unknown reason values, CSV escaping.
- **API authorization:** add the four routes to `tests/rbac/api-authz-matrix.test.ts`, covering no session, wrong permission, and other-org data.
- **Playwright smoke:** load the page as an allowed user, switch range and filter, open a conversation, and export.
