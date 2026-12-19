# Self-hosting SSOReady for CAALM SSO and SCIM

Dec 18, 2026 · @developer

## Summary

Run SSOReady on Railway as four Docker image services (auth, api, app, a one-off migrate) plus a Railway Postgres database, on three subdomains such as `sso.caalm.com`, `sso-api.caalm.com` and `sso-admin.caalm.com`. Expect roughly $10 to $20 a month. Vercel and Appwrite can’t run it: SSOReady is long-running Go and Node servers that need Postgres, and Vercel only runs serverless functions.

CAALM needs two values from it, both already in `.env.example` on the Phase 3 branch: `SSOREADY_BASE_URL` (the public api URL, no `/v1`) and `SSOREADY_API_KEY` (an `ssoready_sk_...` key made in the SSOReady app). CAALM’s callback is `https://<caalm-host>/api/auth/sso/callback`.

One thing to know before committing: the SSOReady repo and Docker images have not been updated since 2025-08-28 (latest image tag `sha-c33d0e0`). It still works and is MIT-licensed, but treat it as software you maintain yourself.

## What SSOReady is made of

SSOReady is four containers and one Postgres database. Everything except the database must be reachable over public HTTPS.

| Service | Docker image | Port | Who calls it | Public? |
| --- | --- | --- | --- | --- |
| ssoready-auth | `ssoready/ssoready-auth:sha-c33d0e0` | 8080 | Customers’ identity providers (SAML ACS, SCIM pushes) and browsers | Yes |
| ssoready-api | `ssoready/ssoready-api:sha-c33d0e0` | 8081 | CAALM’s server (`/v1/saml/redirect`, `/v1/saml/redeem`, `/v1/scim/users`, `/v1/scim/groups`) and the app UI in your browser | Yes |
| ssoready-app | `ssoready/ssoready-app:sha-c33d0e0` | 8082 | You, to set up orgs, SAML connections, SCIM directories and API keys | Yes (only you sign in) |
| ssoready-migrate | `ssoready/ssoready-migrate:sha-c33d0e0` | none | Run once per upgrade with `up`; safe to repeat | No |
| ssoready-admin (optional) | `ssoready/ssoready-admin:sha-c33d0e0` | 8083 | Customers’ IT admins, for a self-serve setup page | Skip for now |
| Postgres 15 | managed | 5432 | auth, api, migrate | No |

How a sign-in flows: CAALM’s `/api/auth/sso/start` asks ssoready-api for a redirect URL, the browser goes to the customer’s IdP, the IdP posts back to ssoready-auth, ssoready-auth sends the browser to CAALM’s `/api/auth/sso/callback?saml_access_code=...`, and CAALM redeems that code with ssoready-api. SCIM works the other way round: the IdP pushes users and groups to ssoready-auth, and CAALM’s nightly `rbac-maintenance` cron reads them from ssoready-api.

## Where to host it

Railway is the recommended host because it runs Docker images directly, includes managed Postgres, and handles TLS and custom domains with no server to patch.

| Option | Rough cost | Effort | Fit for CAALM |
| --- | --- | --- | --- |
| Railway (recommended) | $5 Hobby or $20 Pro plan minimum, usage on top; about $10 to $20 a month for this stack | Low: deploy images from the dashboard, add Postgres in one click | Best balance; Pro plan if you want backups and team access |
| Small VM with Docker Compose (DigitalOcean, Hetzner, Lightsail) | $6 to $12 a month | Medium: you patch the OS, run Caddy for TLS, back up Postgres | Cheapest and fully in your control |
| Fly.io | Similar to Railway | Medium: one `fly.toml` per service, Postgres is separate | Fine, more config files |
| Vercel | n/a | n/a | Can’t run it: functions only, no long-running containers |
| Appwrite Functions or Sites | n/a | n/a | Can’t run it either. Appwrite’s managed Postgres could hold the database, but keeping it next to the containers is simpler |

For a $10k+ enterprise sale, put the SSOReady database on a plan with automatic backups. It stores every customer’s SAML certificates and SCIM directory, and losing it means every customer re-does their IdP setup.

The Docker Compose file for the VM option is at the end of the deployment section.

## Secrets and environment variables

You need three generated secrets and one Google OAuth client. The hostnames below are examples; swap in your own domain everywhere.

Generate the secrets once and store them in your password manager:

```bash
openssl rand -hex 32   # SAML_STATE_SIGNING_KEY, same value in auth and api
openssl rand -hex 32   # PAGE_ENCODING_VALUE, same value in auth and api
openssl rand -hex 24   # Postgres password (only on a VM; Railway makes its own)
```

The app UI needs a sign-in method. The simplest is a Google OAuth client: in Google Cloud Console, create an OAuth client of type Web application, with Authorized JavaScript origin `https://sso-admin.caalm.com`. Only you sign in there.

| Variable | Service | Example value | Notes |
| --- | --- | --- | --- |
| `AUTH_SERVE_ADDR` | auth | `0.0.0.0:8080` | Listen address inside the container |
| `AUTH_DB` | auth | `postgres://user:pass@host:5432/ssoready` | Railway: reference the Postgres URL |
| `AUTH_BASE_URL` | auth | `https://sso.caalm.com` | Public URL; IdPs see it in ACS and SCIM URLs |
| `AUTH_DEFAULT_AUTH_URL` | auth | `https://sso.caalm.com` | Same as above |
| `AUTH_SAML_STATE_SIGNING_KEY` | auth | 64 hex chars | Must equal the api value |
| `AUTH_PAGE_ENCODING_VALUE` | auth | 64 hex chars | Defaults to all zeros; set it |
| `API_SERVE_ADDR` | api | `0.0.0.0:8081` |  |
| `API_DB` | api | same database URL |  |
| `API_DEFAULT_AUTH_URL` | api | `https://sso.caalm.com` | Tells the api where auth lives |
| `API_SAML_STATE_SIGNING_KEY` | api | 64 hex chars | Must equal the auth value |
| `API_PAGE_ENCODING_VALUE` | api | 64 hex chars | SSOReady’s own `.env.example` misnames this `API_PAGE_ENCODING_SECRET`; the code reads `_VALUE` |
| `API_GOOGLE_OAUTH_CLIENT_ID` | api | `...apps.googleusercontent.com` | Your Google client ID |
| `APP_SERVE_HOST` / `APP_SERVE_PORT` | app | `0.0.0.0` / `8082` |  |
| `APP_APP_URL` | app | `https://sso-admin.caalm.com` | Must match the Google origin |
| `APP_PUBLIC_API_URL` | app | `https://sso-api.caalm.com` | Shown to you as the API base URL |
| `APP_API_URL` | app | `https://sso-api.caalm.com/internal/connect` | Your browser calls this, so it must be public |
| `APP_GOOGLE_OAUTH_CLIENT_ID` | app | same Google client ID |  |

Leave the Sentry, Segment, PostHog, Resend, Microsoft, Cloudflare and Fly.io variables unset. They are optional, and the Sentry and analytics keys in SSOReady’s sample files report to SSOReady’s own accounts.

## Step-by-step deployment

The Railway steps take about an hour. Every step needs your Railway, DNS and Google accounts, so you run them.

### On Railway

1. Create a Railway project called `ssoready`. Add a PostgreSQL database to it.
2. Run the migrations once. Add a service from Docker image `ssoready/ssoready-migrate:sha-c33d0e0`, set its start command to `/migrate -d ${{Postgres.DATABASE_URL}} up`, deploy, and wait for the log to finish without errors. Then remove or pause that service. Re-run it on every upgrade.
3. Add a service from image `ssoready/ssoready-auth:sha-c33d0e0`. Set the `AUTH_*` variables from the table above, with `AUTH_DB=${{Postgres.DATABASE_URL}}`. Under Networking, add the custom domain `sso.caalm.com` on port 8080.
4. Add a service from image `ssoready/ssoready-api:sha-c33d0e0`. Set the `API_*` variables, with `API_DB=${{Postgres.DATABASE_URL}}`. Add the custom domain `sso-api.caalm.com` on port 8081.
5. Add a service from image `ssoready/ssoready-app:sha-c33d0e0`. Set the `APP_*` variables. Add the custom domain `sso-admin.caalm.com` on port 8082.
6. At your DNS provider, add the three CNAME records Railway shows you. Wait until each domain shows a valid certificate.
7. Check health: `https://sso.caalm.com/internal/health` and `https://sso-api.caalm.com/internal/health` should both return HTTP 200.
8. Open `https://sso-admin.caalm.com` and sign in with Google. This creates your SSOReady account. Nobody else needs to sign in here.

Railway plans: the Free plan allows 3 services per project, sleeps idle services, and gives custom domains only during the 30-day trial, so it can’t hold this stack for real use. The Hobby plan allows 2 custom domains: put `sso.caalm.com` (auth) on a custom domain because customers’ identity providers store it, and use Railway’s own `*.up.railway.app` domain for the app UI and, if needed, the api.

If a service can’t reach Postgres with an SSL error, append `?sslmode=disable` to the database URL. Railway’s private network is not TLS.

### Set up SSOReady for CAALM

1. In the app, open the default environment (or create one called Production). Set its **Redirect URL** to `https://<your-caalm-host>/api/auth/sso/callback`. CAALM’s callback reads the `saml_access_code` that SSOReady adds.
2. In that environment, create an **API key**. Copy the `ssoready_sk_...` secret now; it is shown once.
3. For each enterprise customer, create an **Organization**. Set its External ID to the customer’s CAALM `orgId`, and add their email domains.
4. Inside that organization, add a **SAML connection** (for sign-in) and, if they want provisioning, a **SCIM directory**. Each gives you values to hand to the customer’s IT team.

### VM alternative: Docker Compose

On a small Ubuntu VM with Docker installed, point the three DNS names at the VM, put the secrets in a `.env` file next to this file, run `docker compose --profile tools run --rm migrate`, then `docker compose up -d`. Caddy gets TLS certificates on its own.

```yaml
services:
  postgres:
    image: postgres:15
    restart: always
    environment:
      POSTGRES_USER: ssoready
      POSTGRES_PASSWORD: ${PG_PASSWORD}
      POSTGRES_DB: ssoready
    volumes: ["pgdata:/var/lib/postgresql/data"]

  migrate:
    image: ssoready/ssoready-migrate:sha-c33d0e0
    command: ["-d", "postgres://ssoready:${PG_PASSWORD}@postgres:5432/ssoready?sslmode=disable", "up"]
    depends_on: [postgres]
    profiles: ["tools"]

  auth:
    image: ssoready/ssoready-auth:sha-c33d0e0
    restart: always
    environment:
      AUTH_SERVE_ADDR: 0.0.0.0:8080
      AUTH_DB: postgres://ssoready:${PG_PASSWORD}@postgres:5432/ssoready?sslmode=disable
      AUTH_BASE_URL: https://sso.caalm.com
      AUTH_DEFAULT_AUTH_URL: https://sso.caalm.com
      AUTH_SAML_STATE_SIGNING_KEY: ${SAML_STATE_SIGNING_KEY}
      AUTH_PAGE_ENCODING_VALUE: ${PAGE_ENCODING_VALUE}
    depends_on: [postgres]

  api:
    image: ssoready/ssoready-api:sha-c33d0e0
    restart: always
    environment:
      API_SERVE_ADDR: 0.0.0.0:8081
      API_DB: postgres://ssoready:${PG_PASSWORD}@postgres:5432/ssoready?sslmode=disable
      API_DEFAULT_AUTH_URL: https://sso.caalm.com
      API_SAML_STATE_SIGNING_KEY: ${SAML_STATE_SIGNING_KEY}
      API_PAGE_ENCODING_VALUE: ${PAGE_ENCODING_VALUE}
      API_GOOGLE_OAUTH_CLIENT_ID: ${GOOGLE_OAUTH_CLIENT_ID}
    depends_on: [postgres]

  app:
    image: ssoready/ssoready-app:sha-c33d0e0
    restart: always
    environment:
      APP_SERVE_HOST: 0.0.0.0
      APP_SERVE_PORT: "8082"
      APP_APP_URL: https://sso-admin.caalm.com
      APP_PUBLIC_API_URL: https://sso-api.caalm.com
      APP_API_URL: https://sso-api.caalm.com/internal/connect
      APP_GOOGLE_OAUTH_CLIENT_ID: ${GOOGLE_OAUTH_CLIENT_ID}

  caddy:
    image: caddy:2
    restart: always
    ports: ["80:80", "443:443"]
    command: >
      sh -c 'printf "sso.caalm.com {\n reverse_proxy auth:8080\n}\nsso-api.caalm.com {\n reverse_proxy api:8081\n}\nsso-admin.caalm.com {\n reverse_proxy app:8082\n}\n" > /etc/caddy/Caddyfile && caddy run --config /etc/caddy/Caddyfile'
    volumes: ["caddydata:/data"]

volumes:
  pgdata:
  caddydata:
```

Run migrations on the VM with `docker compose --profile tools run --rm migrate`. Back up the `pgdata` volume nightly, for example with a `pg_dump` cron job to object storage.

## Connect CAALM

CAALM reads two environment variables and one settings row per customer org. Nothing in the code needs to change.

1. In Vercel, on the CAALM project, add these for Production and Preview, then redeploy:
   - `SSOREADY_BASE_URL=https://sso-api.caalm.com` (the api host, no trailing `/v1`; if unset, CAALM falls back to SSOReady’s hosted cloud)
   - `SSOREADY_API_KEY=ssoready_sk_...` (the key from the app)
2. Confirm the server sees them: `GET /api/admin/sso` as a user with `sso.manage` returns `serverConfigured: true`.
3. Make sure the customer’s CAALM org is on the Enterprise tier. SSO and SCIM are refused for every other tier.
4. Save the org’s SSO settings with `PUT /api/admin/sso` (needs `sso.manage` and a recent step-up). There is no settings screen yet, so call it from the browser console or an API client while signed in:

```json
{
  "ssoreadyExternalId": "<the CAALM orgId you used as External ID>",
  "domains": ["customer.com"],
  "enabled": true,
  "scimEnabled": true,
  "groupRoleMap": [{ "scimGroup": "CAALM Managers", "roleIds": ["<role id>"] }]
}
```

You can pass `ssoreadyOrganizationId` (the `org_...` id SSOReady shows) instead of the External ID. Domains must match both the SSOReady organization and the person’s email, or the callback refuses the sign-in.

5. SCIM changes reach CAALM through the nightly `/api/cron/rbac-maintenance` job (02:00 UTC, already in `vercel.json`). To pull them right away, call `POST /api/admin/sso/sync`.

## End-to-end test with DummyIDP

DummyIDP is a free test identity provider made by the SSOReady team. It tests both SAML sign-in and SCIM in about 15 minutes. Use only fake data: anyone with a DummyIDP app link can edit it.

1. Pick a test CAALM org on the Enterprise tier, and a test domain. DummyIDP users have emails on a domain it gives you, so use that domain.
2. In SSOReady, create an Organization with External ID = the test org’s `orgId` and that domain. Add a SAML connection and a SCIM directory.
3. Go to [dummyidp.com](https://dummyidp.com) and click Get started. Copy its IdP metadata URL into the SSOReady SAML connection. Copy the ACS URL and SP Entity ID from SSOReady into DummyIDP. Both should start with `https://sso.caalm.com`.
4. Copy the SCIM base URL and bearer token from the SSOReady SCIM directory into DummyIDP and save. DummyIDP pushes its users right away; they should appear under the directory in SSOReady.
5. In CAALM, create (invite) one of the DummyIDP users as a member of the test org. CAALM never creates accounts at sign-in, it only matches existing ones.
6. Save the org’s settings with `PUT /api/admin/sso` as shown above, mapping a DummyIDP group to a non-admin role.
7. Test sign-in: there is no SSO sign-in page yet, so call \`POST /api/auth/sso/start\` with \`{"email": "\<that user’s email>"}\` and open the \`redirectUrl\` it returns. You should land on DummyIDP, pick the user, and come back signed in to CAALM. The audit log should show “Signed in with single sign-on”.
8. Test SCIM: call `POST /api/admin/sso/sync`. The mapped group should appear in CAALM with the mapped role. Remove the user from DummyIDP, sync again, and confirm the CAALM user is deactivated and signed out.

If sign-in fails, CAALM redirects to `/sign-in/sso?error=<reason>`:

| Error | Likely cause |
| --- | --- |
| `missing_code` | SSOReady’s Redirect URL doesn’t point at `/api/auth/sso/callback` |
| `failed` | Wrong `SSOREADY_API_KEY` or `SSOREADY_BASE_URL`; check Vercel logs for `[sso/callback]` |
| `not_enabled` | Org isn’t Enterprise, or `enabled` is false, or the External ID doesn’t match |
| `wrong_domain` | The email domain isn’t in the CAALM `domains` list |
| `no_account` | No CAALM user with that email in this org |
| `inactive` | The CAALM user is suspended or inactive |

A 503 from `/api/auth/sso/start` means `SSOREADY_API_KEY` is not set on that deployment.

## Risks and where you need to act

You need to do the provisioning yourself; I have no access to your Railway, DNS, Google Cloud or Vercel accounts.

- [ ] Create the Railway project, Postgres and the four services (or the VM)
- [ ] Add the three DNS records
- [ ] Create the Google OAuth client for the SSOReady app
- [ ] Generate and store the two shared secrets
- [ ] Create the SSOReady API key and set `SSOREADY_BASE_URL` and `SSOREADY_API_KEY` in Vercel
- [ ] Run the DummyIDP test

Risks to weigh before selling SSO:

- **No upstream updates since 2025-08-28.** Pin the image tag, watch for security advisories on its Go and Node dependencies yourself, and keep a fallback in mind (SSOReady’s hosted cloud uses the same API, so only `SSOREADY_BASE_URL` would change).
- **CAALM has no SSO screens yet.** The Phase 3 PR adds the APIs but no sign-in-with-SSO page, no `/sign-in/sso` error page (the callback redirects there on failure), and no SSO settings screen. Customers can’t use SSO until those exist. I haven’t changed the PR; this is a follow-up for the next phase.
- **The SSOReady database is critical.** Back it up daily. Losing it breaks every customer’s SAML and SCIM setup.
- **SCIM lag.** Deprovisioning reaches CAALM only when the nightly job or a manual sync runs, so a removed employee keeps access for up to 24 hours. Enterprise buyers often ask for faster; a more frequent cron would close that.

## Sources

- [Self-Hosting SSOReady](https://ssoready.com/docs/self-hosting-ssoready)
- [Using DummyIDP to test SAML and SCIM end-to-end](https://ssoready.com/docs/dummyidp)
- [ssoready/ssoready on GitHub](https://github.com/ssoready/ssoready) (source read at commit `c33d0e0` for service config, ports and routes)
- [Railway pricing](https://railway.com/pricing)
- CAALM branch `claude/rbac-phase-3-governance`: `src/lib/sso/*`, `src/app/api/auth/sso/*`, `src/app/api/admin/sso/*`, `.env.example`
