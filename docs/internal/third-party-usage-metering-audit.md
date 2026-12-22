# Third-party usage metering & credit abstraction — Phase 1 audit

TODO 16.1. Source: PR #318 body (no `third-party-usage-metering.md` spec
or `todo.txt` exists in this repo or any sibling worktree — checked both
`caalm-next` and `caalm-next-to-do-roadmap`). Phase 2's credit-abstraction
design was built from the PR's own Who/What/Why/How, not a separate spec.

Every integration below is verified against actual imports/config in this
repo (`grep` for the SDK import or env var use), not assumed. "Tier/limit"
is whatever the code itself encodes — none of these have a hardcoded plan
tier in-repo, because tiers live in each vendor's own billing dashboard,
not in CAALM's code. Where no limit exists in code, that's stated plainly
instead of guessed.

| Provider | Where used | Billing unit | Tier/limit found in code |
|---|---|---|---|
| Anthropic (Claude) | `src/lib/assistant/claudeChat.ts`, `src/lib/audit-lab/voice/grade.ts` | tokens | None — model is hardcoded (`claude-sonnet-5-5`), no token budget enforced |
| Google Gemini | 10 files under `src/lib/ai/`, `src/lib/assistant/`, `src/lib/playbook/`, `src/lib/news/ai/` — each creates its own `GoogleGenerativeAI` client, no shared factory | tokens | None |
| Twilio | `src/lib/services/twilioService.ts` | per-SMS request | None — 160-char truncation only, not a cost cap |
| Mailgun | 19 files (email sending across notifications/invites) | per-email request | None |
| ElevenLabs | 5 files (voice synthesis, Audit Lab) | characters | None |
| Replicate | 1 file (`replicateApiToken`/`replicateModel` in `appwrite/config.ts`, marked "deprecated — kept for reference") | per-request | None; effectively unused |
| Imagine Art | 3 files (AI image generation) | per-request | None |
| Synthesia | 2 files (video generation) | minutes | None |
| Adobe PDF Services | 11 files (`ADOBE_PDF_CLIENT_SECRET`) | per-document operation | None |
| Context.dev | 1 file (readiness screenshot crawl) | per-request | None |
| Google Places | 1 file (`GOOGLE_PLACES_API_KEY`) | per-request | None |
| OpenWeather | 4 files (`OPENWEATHER_API_KEY`) | per-request | None; vendor's own free tier covers current use |

Integrations checked and **excluded** as out of scope for cost metering
(transactional/auth, not a variable per-call cost CAALM pays to scale):
Stripe (payment processing fees, not usage credits), GitHub (rate-limited,
not paid per call), HubSpot/LinkedIn/Microsoft/Google OAuth (identity,
not metered usage), PagerDuty/Opsgenie (seat-based).

## Phase 2 scope actually shipped in this PR

- `src/lib/metering/third-party-usage.ts`: the credit-abstraction library
  — a provider registry (`THIRD_PARTY_RATES`) covering every metered
  integration above, `creditsFor()`, and `recordThirdPartyUsage()`, which
  persists one event per call into a new `third_party_usage_events`
  Appwrite collection.
- Unit tests for the conversion math and the record path.

## Wiring status (updated after this PR's second pass)

`recordThirdPartyUsage()` is now called from every real SDK call site for
every metered provider: Anthropic, Google Gemini (all 10 files, including
both call sites inside `runAssistantTurn.ts`), Twilio, Mailgun (one shared
hook in `mailgunService.sendEmail()` covers all 19 callers), ElevenLabs,
Imagine Art, Adobe PDF, Context.dev, Google Places, and OpenWeather.
`orgId` is threaded from the nearest available source (session/request,
`ctx.orgId` in assistant tools, or an existing `orgId` field on the record
being processed) everywhere that was cheap to do; call sites with no org
context yet (pre-signup flows, unauthenticated public routes, a type with
no `orgId` field) fall back to `"default_organization"` by design — see
`recordThirdPartyUsage`'s own fallback convention, matching
`audit-logger.ts`. Replicate stays unwired (dead code) and Synthesia stays
unwired (not actually integrated, comments only).

## Explicitly not done in this PR (follow-up)

- **Creating the `third_party_usage_events` collection in prod Appwrite.**
  The `appwrite-caalm` MCP server is not connected in this environment
  (`CONNECTION_CLOSED`), and schema changes must go through Appwrite MCP
  tools, never a one-off script. Collection shape needed:
  `orgId` (string, indexed), `provider` (string), `unitType` (string),
  `units` (float), `credits` (float), `metadata` (string, optional).
  Run `appwrite-schema-sync`'s task once that connection is back.
