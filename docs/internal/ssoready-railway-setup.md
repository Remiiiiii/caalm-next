# Self-hosting SSOReady on Railway for CAALM SSO and SCIM

Step-by-step setup, as completed and verified on production on 2026-12-19. Each step has a pass check: don't start the next step until it passes.

## What you end up with

| Piece | Where | Notes |
| --- | --- | --- |
| SSOReady auth service | `https://sso.caalmsolutions.com` (Railway custom domain, port 8080) | Customers' identity providers send SAML and SCIM here |
| SSOReady API | `https://sso-api.caalmsolutions.com` (Railway custom domain, port 8081) | CAALM's server and the admin app call this |
| SSOReady admin app | `https://ssoready-app-production.up.railway.app` (Railway domain, port 8082) | Only you sign in, with Google |
| Postgres | Railway database service | Holds every customer's SAML and SCIM setup: back it up |
| CAALM | `SSOREADY_BASE_URL`, `SSOREADY_API_KEY` in Vercel | Settings per org at `/dashboard/admin/sso` |

All SSOReady images are pinned to tag `sha-c33d0e0`, the latest published (2025-08-28). Upstream hasn't been updated since then.

Cost: Railway Hobby plan, $5/month minimum including $5 of usage. Expect about $5 to $10 a month. Hobby allows 2 custom domains, so auth and API get them and the admin app uses Railway's address.

## Things to keep in your password manager

Never paste these into chat, tickets or code.

- `SAML_STATE_SIGNING_KEY` (64 hex characters, Step 2)
- `PAGE_ENCODING_VALUE` (64 hex characters, Step 2)
- Google OAuth Client ID (Step 4; the client secret is not needed)
- `SSOREADY_API_KEY` (`ssoready_sk_...`, Step 10, shown once)

With these four values and a database backup, you can rebuild everything on any host.

---

## Step 1: Railway account, Hobby plan and database

- [ ] Sign in at railway.com (GitHub sign-in is easiest).
- [ ] Avatar → **Account Settings → Plans** → choose **Hobby** and add a card.
- [ ] Workspace **Usage** page → turn on **Usage Limits**, hard limit **$15**.
- [ ] Dashboard → **New → Empty Project**. Rename it `ssoready` under project **Settings**.
- [ ] In the project: **Create → Database → PostgreSQL**.

**Pass:** the Postgres box shows **Active**, and its **Variables** tab lists `DATABASE_URL`.

## Step 2: Generate two secret keys

Run this twice in a terminal (Mac Terminal, or Git Bash on Windows):

```bash
openssl rand -hex 32
```

PowerShell 7 alternative:

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower()
```

- [ ] Save the first as **SSOReady SAML_STATE_SIGNING_KEY**.
- [ ] Save the second as **SSOReady PAGE_ENCODING_VALUE**.

**Pass:** each is exactly 64 characters, only 0–9 and a–f, and the two are different.

## Step 3: Admin app service and its web address

The admin app goes first because Google needs its address in Step 4.

- [ ] **Create → Docker Image** → `ssoready/ssoready-app:sha-c33d0e0`.
- [ ] Rename the service `ssoready-app`. **Then check Settings → Source → Source Image still reads the full `ssoready/ssoready-app:sha-c33d0e0`.** Renaming once cut it to `ssoready-app`, which fails with "could not be pulled from the registry".
- [ ] **Variables → Raw Editor**, paste, then **Update Variables**:

```
APP_SERVE_HOST=0.0.0.0
APP_SERVE_PORT=8082
APP_APP_URL=https://placeholder
APP_PUBLIC_API_URL=https://sso-api.caalmsolutions.com
APP_API_URL=https://sso-api.caalmsolutions.com/internal/connect
```

- [ ] Click **Deploy** (or **Commit** if Railway shows pending changes) and wait for **Active**.
- [ ] **Settings → Networking**: the `...up.railway.app` address appears only after the first deploy. Use the pencil icon to set its port to **8082**. Don't use **Add TCP Proxy**; that's for raw database connections.
- [ ] Change `APP_APP_URL` to `https://` + that address, then deploy again.

**Pass:** the box is Active and the address opens an SSOReady page. Railway's "Application failed to respond" means the port is wrong.

## Step 4: Google sign-in client for the admin app

Create a **new** client in its own Google Cloud project. Don't reuse CAALM's own Google client: its consent screen is published, so anyone with a Google account could then sign in to your SSOReady admin.

- [ ] console.cloud.google.com → **New Project** `CAALM SSOReady`.
- [ ] **Google Auth Platform → Get started**: app name `CAALM SSOReady Admin`, your support and contact email, Audience **External**.
- [ ] **Audience → Test users** → add your own Google email. Leave the app in **Testing**; that limits sign-in to you.
- [ ] **Clients → Create client**: type **Web application**, name `SSOReady Admin`, **Authorized JavaScript origins** = `https://ssoready-app-production.up.railway.app` (no trailing slash). Leave redirect URIs empty.
- [ ] Save the **Client ID** (`...apps.googleusercontent.com`). The client secret isn't needed: SSOReady only reads a client ID.
- [ ] Railway → ssoready-app → **Variables** → add `APP_GOOGLE_OAUTH_CLIENT_ID` = the Client ID → **Deploy**.

**Pass:** the Client ID is saved, and ssoready-app is Active again.

## Step 5: Create the database tables (one-time migration)

The migration image has no shell, so its start command can't read Railway variables. You paste the real database address once, then delete the service.

- [ ] Postgres → **Variables** → copy `DATABASE_URL`.
- [ ] **Create → Docker Image** → `ssoready/ssoready-migrate:sha-c33d0e0`. Check that the Source Image name is complete.
- [ ] **Settings → Deploy → Custom Start Command** (type over the grey `npm run start` placeholder):

```
/migrate -d postgresql://postgres:PASSWORD@postgres.railway.internal:5432/railway?sslmode=disable up
```

Use your copied address in place of the example. Add `?sslmode=disable up` straight after the address yourself. There should be exactly three spaces: after `/migrate`, after `-d`, and before `up`.

- [ ] **Settings → Deploy → Restart Policy** = **Never**.
- [ ] **Deploy**, then **Deployments → View Logs**.
- [ ] Once it passes, delete the service (**Settings → Delete Service**, type its name, **Commit**). This removes the plain-text password from the start command. Recreate it the same way when upgrading SSOReady.

**Pass:** the logs show migrations applied (or "no change"), with no "connection refused", "SSL", "password authentication failed" or "unknown driver".

## Step 6: Auth service

- [ ] **Create → Docker Image** → `ssoready/ssoready-auth:sha-c33d0e0`. Rename it `ssoready-auth` and check the Source Image name is complete.
- [ ] **Variables → Raw Editor** (use your Step 2 keys):

```
AUTH_SERVE_ADDR=0.0.0.0:8080
AUTH_DB=${{Postgres.DATABASE_URL}}?sslmode=disable
AUTH_BASE_URL=https://sso.caalmsolutions.com
AUTH_DEFAULT_AUTH_URL=https://sso.caalmsolutions.com
AUTH_SAML_STATE_SIGNING_KEY=PASTE_SAML_STATE_SIGNING_KEY
AUTH_PAGE_ENCODING_VALUE=PASTE_PAGE_ENCODING_VALUE
```

- [ ] Check that `AUTH_DB` shows `Postgres.DATABASE_URL` in **purple**, meaning Railway found the service. If it doesn't, edit the value, type `${{` and pick the database service and `DATABASE_URL` from the dropdown, then add `?sslmode=disable` on the end. The reference must match the database box's name exactly.
- [ ] **Deploy** and wait for **Active**. The domain buttons appear only after the first deploy.
- [ ] **Settings → Networking**: set the `...up.railway.app` address's port to **8080**. The auth image advertises 8081, but it listens on 8080.
- [ ] **+ Custom Domain** → `sso.caalmsolutions.com`, port **8080**. Leave the DNS records for Step 8.

**Pass:** the logs have no "panic", "connection refused", "password authentication failed" or "invalid hex", and `https://<auth up.railway.app address>/internal/health` loads a blank page.

## Step 7: API service

- [ ] **Create → Docker Image** → `ssoready/ssoready-api:sha-c33d0e0`. Rename it `ssoready-api` and check the Source Image name is complete.
- [ ] **Variables → Raw Editor** (use the **same** keys as auth, plus the Google Client ID):

```
API_SERVE_ADDR=0.0.0.0:8081
API_DB=${{Postgres.DATABASE_URL}}?sslmode=disable
API_DEFAULT_AUTH_URL=https://sso.caalmsolutions.com
API_SAML_STATE_SIGNING_KEY=PASTE_SAML_STATE_SIGNING_KEY
API_PAGE_ENCODING_VALUE=PASTE_PAGE_ENCODING_VALUE
API_GOOGLE_OAUTH_CLIENT_ID=PASTE_GOOGLE_CLIENT_ID
```

SSOReady's own `.env.example` misnames the page key as `API_PAGE_ENCODING_SECRET`. The code reads `API_PAGE_ENCODING_VALUE`.

- [ ] Check `API_DB` is purple, then **Deploy**.
- [ ] **Networking**: Railway address port **8081**. **+ Custom Domain** → `sso-api.caalmsolutions.com`, port **8081**.

**Pass:** `https://<api up.railway.app address>/internal/health` loads blank. A plain "Not Found" on the bare address is fine; it means the API is answering.

## Step 8: DNS at Hostinger

- [ ] In each service's **Networking**, open its custom domain to see the records Railway wants: a **CNAME**, and possibly a **TXT** `_railway-verify...` record.
- [ ] hPanel → **Domains → caalmsolutions.com → DNS / Nameservers**. Confirm the domain uses Hostinger's nameservers; if it doesn't, add the records wherever the nameservers point. Check there are no existing `sso` or `sso-api` records.
- [ ] Add a CNAME with name `sso` pointing to auth's Railway value.
- [ ] Add a CNAME with name `sso-api` pointing to the API's Railway value.
- [ ] Add any TXT records. For the name, enter only the part before `.caalmsolutions.com`.

**Pass:** both domains show a green check in Railway, and both of these load blank with no certificate warning:
- `https://sso.caalmsolutions.com/internal/health`
- `https://sso-api.caalmsolutions.com/internal/health`

## Step 9: First sign-in to the SSOReady admin

- [ ] Open `https://ssoready-app-production.up.railway.app` in a fresh tab and choose **Sign in with Google** with your test-user account.
- [ ] Click through the "hasn't been verified" warning; that's expected in Testing mode.

**Pass:** the SSOReady dashboard loads.

If it fails:
- `origin_mismatch`: the JavaScript origin in Google doesn't exactly match the app address.
- `access_denied` or "not completed verification": your account isn't on the test users list.
- Endless spinner or "failed to fetch": the app can't reach `sso-api.caalmsolutions.com`; check Step 8.

## Step 10: Production environment and API key

- [ ] **Environments** → open the existing one, or create `Production`.
- [ ] **Redirect URL** = `https://www.caalmsolutions.com/api/auth/sso/callback`. Leave "OAuth Redirect URI" and "Custom auth.ssoready.com domain" as **Not configured**: the custom auth domain is a feature of SSOReady's hosted cloud, and your instance already defaults to `sso.caalmsolutions.com`.
- [ ] Further down the environment page, under **API Keys → Create API key**, copy the `ssoready_sk_...` secret into your password manager immediately. It's shown once.

**Pass:** the Redirect URL is saved and the key is stored.

## Step 11: CAALM environment variables (Vercel)

- [ ] Vercel → **caalm-next → Settings → Environment Variables**, for **Production and Preview**:
  - `SSOREADY_BASE_URL` = `https://sso-api.caalmsolutions.com` (no trailing `/v1`; if unset, CAALM falls back to SSOReady's hosted cloud)
  - `SSOREADY_API_KEY` = the `ssoready_sk_...` key, marked **Sensitive**
- [ ] Redeploy, because new variables only apply to new deployments.

**Pass:** at `https://www.caalmsolutions.com/dashboard/admin/sso`, the amber note "The SSOReady server isn't configured in this environment" is gone.

## Step 12: Connect a customer organization

Repeat this for each enterprise customer.

- [ ] The CAALM org must be on the Enterprise tier. If `/dashboard/admin/sso` shows the amber "need the Enterprise subscription tier" note, open Appwrite (project **caalm-nyc**) → **organizations** table → that org's row, and set `subscriptionTier` to `enterprise`.
- [ ] SSOReady admin → **Production → Create organization**: display name, External ID blank, **Domains** = the customer's email domain(s). Copy the `org_...` ID.
- [ ] CAALM `/dashboard/admin/sso`: paste the **SSOReady organization ID**, enter the same **Email domains**, turn on SSO and (if wanted) **SCIM provisioning enabled**, then **Save settings**. Confirm your identity if prompted.

**Pass:** after a reload, the settings are still there with no amber warnings.

## Step 13: SSO sign-in test with DummyIDP

DummyIDP is a free test identity provider. Use fake data only: anyone with the app link can edit it and sign in as any user listed there.

- [ ] SSOReady → the org → **Create SAML connection**. Check that its **ACS URL** starts with `https://sso.caalmsolutions.com`.
- [ ] dummyidp.com → **Get started**. Put SSOReady's **ACS URL** and **SP Entity ID** into DummyIDP. Put DummyIDP's **IDP Entity ID**, **IDP Redirect URL** and **IDP Certificate** (the whole file, BEGIN and END lines included) into the SSOReady SAML connection.
- [ ] In DummyIDP **Users**, set a user's email to an **existing** CAALM member of that org. CAALM never creates accounts at sign-in.
- [ ] In a private window, open `https://www.caalmsolutions.com/sign-in`. Until a "Sign in with SSO" button exists, start the sign-in from the browser console (F12):

```js
fetch('/api/auth/sso/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'YOUR_EMAIL'})}).then(r=>r.json()).then(d=>{console.log(d);if(d.redirectUrl)location.href=d.redirectUrl})
```

- [ ] On DummyIDP, choose **Proceed as** that user.

**Pass:** you land in CAALM signed in, and the audit log shows "Signed in with single sign-on".

Failures redirect to `/sign-in/sso?error=<reason>`. That page doesn't exist yet, so it shows a 404, but the reason in the address tells you what went wrong:

| Reason | Meaning |
| --- | --- |
| `missing_code` | SSOReady's Redirect URL doesn't point at `/api/auth/sso/callback` |
| `failed` | Wrong `SSOREADY_API_KEY` or `SSOREADY_BASE_URL`; check the Vercel logs for `[sso/callback]` |
| `not_enabled` | The org isn't on Enterprise, SSO is switched off, or the org ID doesn't match |
| `wrong_domain` | The email domain isn't in the org's CAALM domains |
| `no_account` | Everything else worked, but there's no CAALM user with that email in the org |
| `inactive` | The CAALM user is suspended or inactive |

## Step 14: SCIM directory sync test

Don't delete the directory user that has your own email. Users deleted in the directory are deactivated and signed out in CAALM on the next sync.

- [ ] SSOReady → the org → **Create SCIM directory**. Copy the **SCIM Base URL** (it starts with `https://sso.caalmsolutions.com/v1/scim/`) and **generate a bearer token**.
- [ ] Paste both into DummyIDP's SCIM settings and save. DummyIDP pushes its users straight away; editing any user forces another push.
- [ ] Check SSOReady's directory **SCIM Users** list, and its **SCIM Request Logs**. "Bad email domain" means a user's email isn't on the org's domains; that's a safety check, not a fault.
- [ ] CAALM `/dashboard/admin/sso` → **Run directory sync now**.

**Pass:** the sync finishes with no error and **Deactivated: 0**. Directory users without a CAALM account are counted under **Not invited**; CAALM reports them and never creates accounts. Matched members aren't counted at all. Apart from manual runs, the sync happens nightly through `/api/cron/rbac-maintenance` at 02:00 UTC.

## After testing: clean up

- [ ] Delete the test SAML connection and SCIM directory in SSOReady. Deleting the directory also cancels its token.
- [ ] Turn off SSO and SCIM for the test org in CAALM.
- [ ] Put the org's `subscriptionTier` back if you changed it only for the test.

## Operating notes

- **Backups:** Railway's pricing doesn't confirm automatic backups on Hobby. Run a scheduled `pg_dump` of the SSOReady database to object storage, or move to the Pro plan before customers depend on it.
- **Upgrades:** change the image tag on all three services and rerun the Step 5 migration service.
- **If you stop paying Railway:** services stop at the end of the billing cycle, and volumes can be deleted after about 30 days with no recovery. Export with `pg_dump` first. Keep the `sso.caalmsolutions.com` domain when moving hosts, so customers' identity-provider settings keep working.
- **SCIM delay:** removals reach CAALM at the nightly sync or a manual run, which means up to 24 hours.
- **Still to build:** a "Sign in with SSO" entry point and a `/sign-in/sso` page for error messages.

## Sources

- [Self-Hosting SSOReady](https://ssoready.com/docs/self-hosting-ssoready)
- [Using DummyIDP to test SAML and SCIM](https://ssoready.com/docs/dummyidp)
- [ssoready/ssoready source](https://github.com/ssoready/ssoready) (commit `c33d0e0`)
- [Railway pricing](https://railway.com/pricing) and [Railway start command docs](https://docs.railway.com/deployments/start-command)
