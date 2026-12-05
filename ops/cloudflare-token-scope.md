# Cloudflare single-Worker token — findings (NeuroNest deploy)

**Result:** a single-Worker token IS creatable today, but only as an **account-owned API
token** (`cfat_`), never through the classic **user** token builder the owner was using. The
owner stopped in the right place: that builder only offers account-wide `Workers Scripts: Edit`.

## 1. The contradiction, reconciled

- **Classic builder** (My Profile → API Tokens → Create Custom Token) makes **user tokens**
  (`cfut_` prefix). It still exposes only the legacy account-level `Workers Scripts: Edit` — this
  is the "reaches the entire account" screen the owner saw. Do NOT create that token.
- **New per-Worker roles** (Editor / Admin / Content Read-Only / Metadata Read-Only) and the
  **"Individual Workers" scope** are available only on **account-owned tokens** (`cfat_` prefix,
  service principals), created at **Manage Account → Account API Tokens** — or via the token API.
- **`com.cloudflare.edge.worker.script` IS a valid resource type** — but only in the NESTED form
  under the account resource. Flat keys (the script tag alone, or "accountid+name" joined) are
  rejected with "Token creation request was rejected"; that is what the community report hit.
  Working shape (permission group id `7e79ec33834341f28dd431ab73884400` = "Individual Workers
  Editor", `<WORKER_TAG>` = the Worker's `tag` from List Workers, not its display name):
      resources: { "com.cloudflare.api.account.<ACCOUNT_ID>":
                     { "com.cloudflare.edge.worker.script.<WORKER_TAG>": "*" } }
- **Authoritative source:** Cloudflare's docs + 2026-09-15 changelog/blog (primary) confirm the
  feature and the dashboard path. The UI the owner saw is the *wrong builder*, not a contradiction.
  The API shape above is corroborated by an independent first-hand test (cfhelp.guide, 3rd-party).

## 2. Click path (page titles and labels)

1. Sign in at `dash.cloudflare.com`, select the account holding the `neuronest` Worker.
2. Account menu (top-right) → **Manage Account**.
3. Left sidebar → **Account API tokens**  (NOT "API Tokens" under My Profile).
4. Click **Create Token**.
5. Token name: e.g. `neuronest-deploy`.
6. Permissions: scope **Specified Workers** (docs also call this "Individual Workers") → select the
   **neuronest** Worker → role **Editor**.
7. Optional: set an expiration date.
8. **Continue to summary** → confirm it names only `neuronest`, not "entire account".
9. **Create Token** → copy once (`cfat_` prefix) into CI secrets.

Prereq: your account role needs "API Token Provisioning" capability or Super Administrator; you can
only grant permissions that are a subset of your own. If no dashboard option shows in your tier,
create it via the API instead: `POST /accounts/{account_id}/tokens` with the nested resource shape.

## 3. Options and blast radius

| Option | Type | Blast radius |
|---|---|---|
| (a) Account token, scope "Specified Workers" → `neuronest`, role Editor | `cfat_` | `neuronest` only; cannot create/delete, cannot touch other Workers or zones/DNS |
| (b) User token "Workers Scripts: Edit" (legacy) | `cfut_` | ALL Workers in the account (read/write/delete script content) |
| (c) Separate Cloudflare account for Mbote (or NeuroNest) | n/a | full isolation; extra billing/config overhead |
| (d) Dashboard-only deploys (`wrangler login` per human) | OAuth | no CI token; manual deploys |

Per-Worker tokens ARE available on personal (non-Enterprise) accounts — account-owned tokens are
"generally available for all accounts". Option (a) is the least-privilege CI path; (b)/(c)/(d) are
facts for the owner to weigh, not recommendations.

## 4. Wrangler

- `wrangler deploy` (existing Worker) and `wrangler rollback` both work with per-Worker **Editor**.
- `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` are the standard CI env vars.
- Extra permission only if the deploy ADDS/CHANGES/REMOVES a Route or Custom Domain → also
  `Zone > Workers Routes > Write` for each affected zone. If the route/domain already exists and the
  deploy doesn't change it, Editor alone suffices.
- Creating a NEW Worker (script does not exist yet) needs product-level **Admin** — a per-Worker
  Editor cannot create. The `neuronest` Worker must already exist (it does).

## 5. Verification script

`ops/verify-token-scope.sh` — read-only (GET only), prints a PASS/FAIL table, exits non-zero on any FAIL.

    export CLOUDFLARE_API_TOKEN='cfat_...'
    export CLOUDFLARE_ACCOUNT_ID='<32-hex>'
    export NEURONEST_WORKER='neuronest'             # default: neuronest
    export MBOTE_WORKERS='mbote-supply mbote-demo'  # default: the two Mbote apps — SET REAL NAMES
    sh ops/verify-token-scope.sh

Checks: token verify OK (account endpoint, then user endpoint); `neuronest` Worker readable (200);
each Mbote Worker DENIED (401/403 = pass, 200 = fail, 404 = warn); no zone/DNS list (0 zones = pass).

## 6. Mbote isolation

The two Mbote apps (private operational pilot = Worker + D1; public investor demo = separate
showcase) are distinct Worker scripts. Under option (a) the token's policy resource list contains
ONLY `neuronest`, so the Mbote Workers are out of scope by construction and the token is denied
(403) on them. The script proves it empirically: 200 on `neuronest` vs 401/403 on each Mbote name,
plus zero zone visibility. Any Mbote name returning 200 means the scope is wrong (FAIL).

## Sources (accessed 2026-12-05)

- Workers roles and permissions — https://developers.cloudflare.com/workers/authorization/workers/ (roles, scopes, Wrangler table, Routes note)
- Changelog 2026-09-15: "Grant teammates and agents access to specific Workers" — https://developers.cloudflare.com/changelog/post/2026-09-15-granular-worker-permissions/ (Account API Tokens path, "Specified Workers")
- Account API tokens — https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/ (updated 2026-10-23; "Manage account > Account API tokens"; provisioning prereq; "generally available for all accounts")
- Token formats — https://developers.cloudflare.com/fundamentals/api/get-started/token-formats/ (`cfat_`/`cfut_`; user-token verify endpoint)
- API: Verify Token (account-owned) — https://developers.cloudflare.com/api/resources/accounts/subresources/tokens/methods/verify/
- Wrangler system environment variables — https://developers.cloudflare.com/workers/wrangler/system-environment-variables/
- Blog: granular authorization launch (2026-09-15) — https://blog.cloudflare.com/workers-granular-authorization
- Third-party first-hand test of the per-Worker token API shape — https://cfhelp.guide/learn/workers-assets-release/ (nested resource key; permission group id `7e79ec33834341f28dd431ab73884400`)
