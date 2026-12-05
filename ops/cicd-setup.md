# NeuroNest CI/CD — one-time setup (owner clicks, in order)

This is the single guided session that turns the Phase 1 files into a working,
owner-gated deployment pipeline. Everything here is a click or a paste in a UI.
**No token, key, account id or credential value is written down in this repo** —
create each secret in its UI and paste it only into the corresponding field.

Time: ~20–30 minutes. Recurring spend afterwards: **USD 0.00** (public repo →
unlimited Actions minutes; Cloudflare Workers static assets → free).

---

## Before you start — confirm two facts

1. The repo `Bloggs254/neuronest` is **public** (a required-reviewer Environment
   needs a public repo on the free plan). If it must stay private, stop and tell
   Orion — we switch the gate to a manual `workflow_dispatch` instead.
2. The Cloudflare plan badge reads **Free** and the worker `neuronest` exists
   with `neuronest.co.ke` already attached (it does — confirmed in the migration).

---

## Part A — Cloudflare token (restricted to the neuronest Worker, nothing account-wide)

**Use the account token builder, not the user token builder.** The screen that
offers only `Workers: Edit` with account-level scope is *My Profile → API Tokens*
(a **user** token). Per-Worker scoping exists only on **account-owned** tokens.

1. `dash.cloudflare.com` → select the account that holds the `neuronest` Worker.
2. Top-right account menu → **Manage Account** → left sidebar → **Account API tokens**.
3. **Create Token** → name it `neuronest-deploy`.
4. Permissions: scope **Specified Workers** → select **`neuronest`** → role **Editor**.
5. Continue to summary and check it names only `neuronest` (not "entire account").
6. **Create Token**, copy the value once (`cfat_` prefix) — it is pasted once, in Part D.

Verify the scope before wiring it in:

    export CLOUDFLARE_API_TOKEN='cfat_...'
    export CLOUDFLARE_ACCOUNT_ID='<your account id>'
    export MBOTE_WORKERS='<real worker name 1> <real worker name 2>'
    sh ops/verify-token-scope.sh

It prints a PASS/FAIL table (token valid, `neuronest` readable, each Mbote Worker
denied, no zone/DNS access) and exits non-zero if any check fails. A Mbote worker
returning 200 means the scope is wrong — stop and rebuild the token.

Verified against Cloudflare's own changelog and docs (2026-09-15 feature;
account-token compatibility matrix lists Workers as supported; account tokens are
generally available on all plans). `wrangler deploy` and `wrangler rollback` need
only **Editor for that Worker**; a new Worker would need product-level Admin,
which this token deliberately lacks, and no Routes permission is needed because
the route and custom domain already exist and the deploy does not change them.

Known unproven link: wrangler reading a `cfat_` account token from
`CLOUDFLARE_API_TOKEN` is not explicitly documented. Test it in one command before
the first release — `npx wrangler deploy --dry-run` with the token set. If wrangler
rejects it, stop and tell Orion; do not fall back to an account-wide user token.

> Why this is safe: a leaked token can deploy or roll back `neuronest` and
> nothing else — it cannot create or delete Workers, cannot touch DNS or Zoho
> records, and cannot reach Mission Control, HeartDesk, OpenDuka or any other
> application.

---

## Part B — machine identities for the agents (the separation-of-duties fix)

An agent must **not** run as a token on your own account. A fine-grained PAT on
`Bloggs254` carries *your* identity, so GitHub would see one actor that could
both push code **and** approve its own production deployment (because the
required reviewer is `Bloggs254`). That is disqualifying. Use a GitHub App (or
separate bot accounts) so each agent has its own identity that **cannot**
impersonate you.

**Preferred — one GitHub App:**

1. GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Name it something bot-like, e.g. `neuronest-ci`.
3. Under **Repository permissions** (fine-grained) set:
   - **Contents → Read & write** (agents push feature branches and open PRs)
   - **Pull requests → Read & write** (agents open/merge PRs)
   - **Metadata → Read-only** (mandatory, auto)
   - **Everything else → No access.** In particular, leave **No access** on:
     **Actions, Environments, Deployments, Secrets, Administration, Workflows,
     Checks, Pages, Issues**.
4. **Install** the App on **`Bloggs254/neuronest` only**.
5. Generate the App's **private key** (or per-agent installation tokens) and give
   each agent (Codex, Orion/Hermes) its own credential **in that agent's secret
   store** — never in this repo, never shared between agents.

**Alternative — one bot account per agent:** create `neuronest-orion-bot`,
`neuronest-codex-bot`, each with a fine-grained PAT scoped to
`Bloggs254/neuronest` with the same two permissions (Contents read/write,
Pull requests read/write) and nothing else.

> Result: the agents can prepare and even merge changes, but (a) none of them is
> `Bloggs254`, so none can satisfy the production required-reviewer, and (b) none
> holds Environments/Deployments/Actions/Workflows/Secrets, so none can edit the
> pipeline or its secrets. **Arm a deploy — yes. Release it — never.**

---

## Part C — the `production` Environment (the approval gate)

1. Repo → **Settings → Environments → New environment** → name it `production`.
2. **Required reviewers →** add **`Bloggs254`** (your personal account) and only
   that account. Leave "Allow administrators to bypass" **off**.
3. **Deployment branches → Selected branches → `main`** — set this, do not leave
   it on "All branches". This is a hard control, not a formality: an environment
   secret can only be read by a job whose ref is allowed by this policy, so a
   workflow on any other branch cannot reach the Cloudflare token even if someone
   approves it.
4. **Environment secrets** live on the environment, not the repo (Part D).

This is what pauses the deploy job in a "waiting" state and shows you the
**Review deployments → Approve and deploy** button. Nothing is uploaded until
you click it.

---

## Part D — the Cloudflare secret, inside the `production` environment

1. Repo → **Settings → Environments → `production` → Environment secrets → Add secret**.
2. Name = `CLOUDFLARE_API_TOKEN`, value = the token from Part A.

The secret is **environment-scoped, not repo-scoped**. Only a job that declares
`environment: production` can read it, and only from `main` (Part C, step 3) —
which is exactly the one job you approve. `ci.yml`, pull requests and any other
branch never see it, so there is nothing to steal from a workflow run that you
have not approved.

That same approval now covers deploy, verification **and** the immediate rollback
if verification fails: they are steps in one job, not a chain that could call a
second dispatcher. The manual `Rollback` workflow also declares the environment,
so it carries the same credential rules.

**Also add the account identifier as an environment secret, not a variable:**

1. Repo → **Settings → Environments → `production` → Environment secrets → Add secret**.
2. Name = `CLOUDFLARE_ACCOUNT_ID`, value = your Cloudflare account ID.
3. If `CLOUDFLARE_ACCOUNT_ID` already exists under **Settings → Secrets and
   variables → Actions → Variables**, delete it once the secret is in place and the
   pull request that reads the secret has merged. Do not delete it first: the
   workflows in production read it as a variable today.

It is an identifier rather than a credential, but as a secret GitHub masks it
everywhere in the log, including step environment dumps. As a variable it was
printed in clear, which is why it moved.

`wrangler` cannot discover the account in CI, so deploy, rollback and verification
all pass `secrets.CLOUDFLARE_ACCOUNT_ID`. Without it the deploy fails with an
account error rather than publishing anything.

*(Phase 2 only)* Add a second secret `CLOUDFLARE_PREVIEW_API_TOKEN` scoped to the
`neuronest-preview` worker, once you decide to turn previews on.

---

## Part E — branch protection on `main` (sequential merges, no merge queue)

Personal-account repos do **not** get the merge queue, so we serialise merges the
mechanically-equivalent way.

1. Repo → **Settings → Rules → Rulesets → New ruleset** (target `main` / default branch).
2. Turn on:
   - **Require a pull request before merging**
   - **Require status checks to pass** → add **`CI / test`** and **`CI / build`**
   - **Require branches to be up to date before merging** ← this is the rule that
     stops two agents merging on top of each other: a second PR can only merge
     after it is rebased on the first.
   - **Require review from Code Owners** ← pairs with `.github/CODEOWNERS`, so
     *you* must approve any change to the workflow files or the verifier.
   - **Block force pushes** and **Restrict deletions**
3. **Bypass list: empty** (no bypass actors — not even the owner; emergency
   changes go through a PR like everything else).
4. **Do NOT enable a merge queue** (not available on personal accounts; the
   "up to date" rule is the serialiser instead).

Branch naming: each agent pushes only under its own prefix (`codex/*`, `orion/*`,
`release/*`, `backup/*`, `dependabot/*`). No bare topic branches on `main`.

---

## Part F — first merge and first deploy (prove the loop once)

1. Orion places these files on a branch and opens a PR.
2. You review (you are the CODEOWNER for the workflow files) and merge.
3. That merge runs **CI** (test + build + clean-rebuild check) and then arms the
   **Deploy** workflow, which pauses waiting for your approval.
4. Go to the run → **Review deployments → Approve and deploy**. `wrangler deploy`
   runs, then the verifier checks the live site, then the audit ledger and the
   `last-known-good` pointer are recorded.

From now on your only recurring action per release is that single
**Approve and deploy** click. No PowerShell, no per-release `wrangler deploy`,
no per-release token. Set a six-month reminder to rotate the Cloudflare token and
the App key.

---

## Part G — turn deployment on, only after the token check passes

The pipeline ships **inert**. `deploy.yml` carries a kill switch:

    if: ${{ vars.DEPLOY_ENABLED == 'true' && ... }}

An absent variable is false, so merging the pipeline arms nothing and a Deploy
run is skipped, not queued. Deployments exist only after you take this step.

1. Run **Actions → Verify token → Run workflow → Run workflow** and approve the
   environment deployment when it pauses.
2. Read the run summary. It must end **RESULT: PASS** — `neuronest` reachable,
   both Mbote Workers denied, no zone access, wrangler authenticated.
3. Only then: **Settings → Secrets and variables → Actions → Variables →
   New repository variable**, name `DEPLOY_ENABLED`, value `true`.
4. The next successful CI run on `main` arms a Deploy run that waits for your
   approval.

To take deployment offline again at any time, set `DEPLOY_ENABLED` to `false`
(or delete it). Nothing else changes, and no release is in flight when a run is
skipped.

---

## What you should NOT do now

- Do not add a merge queue (not available; see Part E).
- Do not add any other secret to the repo.
- Do not put any account id, token or key value into any file in this repo —
  refer to them by name only, always.
