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

## Part A — Cloudflare token (worker-scoped, nothing account-wide)

1. Cloudflare dashboard → **My Profile → API Tokens → Create Token**.
2. Pick the **"Edit Cloudflare Workers"** template (or "Create custom token" and
   mirror it).
3. Set permissions to exactly this and nothing more:
   - **Account · Workers Scripts → Edit** (this is the only write: it allows
     `wrangler deploy`, `versions upload/deploy`, `rollback`).
   - **Account · Account Settings → Read**
   - **User · User Details → Read**
   - **User · Memberships → Read**
4. **Resource scope:** narrow it to the `neuronest` worker. If the UI only offers
   an account-level "Workers Scripts" scope, that is the floor — but make sure the
   token has **no Zone/DNS, no KV, no R2, no D1, no Workers Routes, no SSL**
   permission. (This is what "the token cannot touch DNS, Zoho records or any
   other app" means, structurally.)
5. **Create**, then **copy the token value** — you paste it once in Part D.

> Why so narrow: this token is the only thing in the pipeline that can publish.
> Keeping it scripts-only means a leaked token can deploy/roll back a Worker but
> can never change a DNS record, a route, or another application.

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
3. **Deployment branches → Selected branches → `main`** (or leave "All branches"
   if the UI makes that simpler — the workflow itself only runs on `main`).

This is what pauses the deploy job in a "waiting" state and shows you the
**Review deployments → Approve and deploy** button. Nothing is uploaded until
you click it.

---

## Part D — the Cloudflare secret (repo-level)

1. Repo → **Settings → Secrets and variables → Actions → New repository secret**.
2. Name = `CLOUDFLARE_API_TOKEN`, value = the token from Part A.

The secret is repo-level (not environment-scoped) on purpose: the `deploy` job is
still gated by the Part C required reviewer, while `rollback` — which only moves
production *backward* to an already-approved version — stays fast and does not
wait for a human. Only `deploy.yml` and `rollback.yml` reference this secret;
`ci.yml` never does. Neither workflow can be edited without a code-owner review
(Part F), and no agent identity holds the `Workflows` permission.

**Also add the account identifier as a plain variable, not a secret:**

1. Repo → **Settings → Secrets and variables → Actions → Variables → New repository variable**.
2. Name = `CLOUDFLARE_ACCOUNT_ID`, value = your Cloudflare account ID (an
   identifier, not a credential — it appears in dashboard URLs).

`wrangler` cannot discover the account in CI, so both deploy and rollback pass it
through `vars.CLOUDFLARE_ACCOUNT_ID`. Without it the deploy fails with an account
error rather than publishing anything.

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

## What you should NOT do now

- Do not add a merge queue (not available; see Part E).
- Do not add any other secret to the repo.
- Do not put any account id, token or key value into any file in this repo —
  refer to them by name only, always.
