# SOC 2 gap analysis checklist (Vanta / Drata intake)

Internal prep doc. Not a SOC 2 report, not legal/compliance advice — use this to walk into a Vanta or Drata
onboarding call (or their self-serve gap analysis) already knowing where CAALM stands. Status column is
pulled from `security-questionnaire-starter.md` (last synced 2026-10-05) — re-verify before using externally.

Legend: ✅ Shipped/likely pass · ⚠️ Partial / needs evidence · ❌ Gap · ❓ Needs verification (ask vendor/infra)

---

## 0. Scoping decisions (answer before the tool asks)

- [ ] **Trust Services Criteria**: Security (mandatory) + Confidentiality (recommended — CAALM stores contracts,
      licenses, audit evidence). Availability/Processing Integrity/Privacy: decide per customer contracts;
      likely not needed for v1.
- [ ] **Report type**: Type I (design, point-in-time) first, or go straight for Type II (operating
      effectiveness over 3–12 months)? Most enterprise buyers eventually want Type II.
- [ ] **Audit period start date**: Type II clock doesn't start until controls are *in place*, not just
      documented — don't start it before closing the ❌ items below.
- [ ] **In-scope systems**: Next.js app (Vercel), Appwrite (auth/DB/storage), Stripe (billing). Confirm no
      other data stores (e.g. local dev seeds, scripts, cron jobs) touch customer data outside this list.
- [ ] **Named control owner** inside CAALM (even part-time) — Vanta/Drata assign evidence tasks to a person,
      not a team.

---

## 1. Company / entity-level controls

| Item | Status | Notes / evidence needed |
|---|---|---|
| Written information security policy | ❌ | Platform generates a template; needs review + sign-off |
| Code of conduct / acceptable use policy | ❌ | Template from platform |
| Org chart / defined security roles | ⚠️ | Informal — needs a named owner (see §0) |
| Risk assessment process (documented, recurring) | ❌ | Formal risk register not in place |
| Background checks for employees w/ data access | ❓ | Verify current hiring process covers this |
| Security awareness training (onboarding + annual) | ❌ | Platform usually provides this as a module |

## 2. Access control (CC6 series — heaviest-weighted criteria)

| Item | Status | Notes / evidence needed |
|---|---|---|
| RBAC in product | ✅ | Shipped — permissions stored in DB, no role-name bypasses |
| Org-scoped data isolation | ✅ | CI-enforced (`pnpm test:api-authz`); seeds two orgs, fails if filter dropped |
| 2FA for user accounts | ✅ | Session-bound setup/verify/disable; writes audit rows |
| **API route permission coverage** | ⚠️ **Gap, shrinking** | **~65 of originally 119 routes still unguarded** on the authz baseline; CI ratchet forbids growth but doesn't guarantee zero — this is the single most audit-relevant open item |
| SSO/SAML for customer orgs | ❌ | Not self-serve; Enterprise-only via future custom agreement |
| Internal infra access (Vercel/Appwrite/Stripe dashboards) | ❓ | Who has prod console access? Is it MFA-enforced? Least-privilege? Needs inventory |
| Offboarding checklist (access revocation on termination) | ❓ | Needs a documented, enforced process — common Vanta checklist item |
| Periodic access reviews (quarterly/semi-annual) | ❌ | Not established |

## 3. Change management

| Item | Status | Notes / evidence needed |
|---|---|---|
| Version control (git) with PR review | ✅ | GitHub, PR-based workflow already in use |
| CI tests gating merges | ✅ | `test:api-authz` ratchet, Playwright, vitest |
| Documented change management policy | ❌ | Needs a written policy describing the above as a *control*, not just practice |
| Production deploy approval/trail | ❓ | Vercel deploy history exists — confirm it's retained and tied to PRs |

## 4. Risk management / vendor management

| Item | Status | Notes / evidence needed |
|---|---|---|
| Subprocessor inventory (Appwrite, Vercel, Stripe, + any AI/LLM API) | ❌ | Needs a documented list with each vendor's own SOC 2/compliance status |
| Vendor SOC 2 reports collected | ❓ | Request Appwrite Cloud's, Vercel's, Stripe's SOC 2 reports — you inherit their posture |
| Data processing agreements (DPAs) with subprocessors | ❓ | Confirm these exist/are signed |
| Formal risk register | ❌ | Not in place |

## 5. Data management

| Item | Status | Notes / evidence needed |
|---|---|---|
| Encryption in transit | ✅ | HTTPS/TLS |
| Encryption at rest | ⚠️ | "Provider default" (Appwrite Cloud) — **not independently documented**; get this in writing from Appwrite's own compliance docs |
| Data retention / deletion policy | ❌ | Not documented — needed for Confidentiality criteria |
| Data classification (what's "sensitive" in CAALM: contracts, licenses, PII in users/orgs) | ❌ | Not formalized |
| Customer data deletion on offboarding (workspace/org deletion flow) | ❓ | Verify this exists and is tested |

## 6. Logging and monitoring

| Item | Status | Notes / evidence needed |
|---|---|---|
| Application audit log | ✅ | Shipped; production mock defaults off |
| Infra-level logging (Vercel/Appwrite request logs, retention) | ❓ | Confirm retention period, who can access, whether it's tamper-evident |
| Alerting on security-relevant events (failed logins, permission changes) | ❓ | Partial via audit log — confirm alerting, not just logging |
| IT portal / fleet telemetry | ❌ | Explicitly "Not configured" per internal doc — fine to leave out of SOC 2 scope if not sold as a monitoring feature |

## 7. Business continuity / availability

| Item | Status | Notes / evidence needed |
|---|---|---|
| Backup policy | ⚠️ | "Follow Appwrite project backup policy" — not CAALM's own documented RPO/RTO |
| Documented RPO/RTO | ❌ | Needed if Availability is in scope |
| Disaster recovery test | ❌ | Not performed |
| Incident response policy (written) | ❌ | Currently informal/internal-only, not published |
| Incident response plan tested (tabletop exercise) | ❌ | Not performed |

## 8. Penetration testing / vulnerability management

| Item | Status | Notes / evidence needed |
|---|---|---|
| Penetration test | ❌ | Explicitly "Not completed" — schedule before claiming any SOC 2 posture to prospects |
| Dependency / vulnerability scanning (e.g. Dependabot, Snyk) | ❓ | Confirm what's running on the repo today |
| Bug bounty / responsible disclosure policy | ❌ | Not in place; optional but increasingly expected |

---

## What this tells you about sequencing

The platform's automated gap analysis (Vanta/Drata connect read-only to Appwrite/Vercel/GitHub/Stripe) will
re-surface most of §2, §5, §6 automatically once connected — **do that connection first**, before writing any
policy, since it's free signal. The items no tool can discover for you, and that need a human to just go do
them, are the ❌ rows in §4 (vendor SOC 2 reports), §7 (incident response + RPO/RTO writing), and §8
(scheduling the pen test) — those are the actual next actions, not more analysis.
