# Phase 1 safeguards — the owner's final conditions, answered

Every claim below is either enforced by a workflow file in this repo and covered
by a test in `tests/workflows.test.mjs`, or taken from vendor documentation
read on 2026-12-05 and cited. Nothing here is asserted from memory.

Run `node --test tests/*.test.mjs` to reproduce: **112 tests, 0 failures**, of
which 18 are CI/CD policy tests.

---

## 1. The Cloudflare credential now lives inside the protected Environment

**Changed.** In the first build the token was a repo-level secret. That is now
wrong, and it has been reversed.

- `CLOUDFLARE_API_TOKEN` is an **environment secret on `production`**.
- `deploy.yml` is **one job** (`deploy`) that declares `environment: production`
  and contains the whole sequence: guard, deploy, verify, immediate rollback,
  recovery verification, audit line.
- Because verification and rollback are steps in the *same approved job*, the
  credential is never handed to a second job, a second workflow or a dispatcher.
- `ci.yml` and `preview.yml` never reference the token at all.
- Manual `rollback.yml` also declares `environment: production`, so it obeys the
  same rules and cannot be run from a branch other than `main`.

**Credential reach, in one line:** the token is readable only by a job that
declares `production`, running on `main`, after you press approve.

**Tested by:** `deploy.yml is a single environment-gated job...` and
`the production credential is never referenced outside an environment-gated job`.

---

## 2. No agent can create or modify a workflow to reach the credential or skip your approval

Five independent barriers, each of which has to fail for that to happen:

1. **The push is rejected by GitHub.** A fine-grained token or GitHub App without
   the `Workflows` permission cannot create or update any file under
   `.github/workflows/`. This is server-side; it is not something our YAML can
   grant away. The agents hold `Contents: read/write` and `Pull requests:
   read/write` only — `Workflows` is explicitly absent.
2. **A workflow on another branch cannot read the secret.** Environment secrets
   are only exposed to jobs whose ref is allowed by the environment's deployment
   branch policy, which we set to `main` only. A rogue workflow on
   `some-branch` that declares `environment: production` simply gets no secret.
3. **A run on `main` still needs you.** The `production` Environment has you as
   the sole required reviewer with administrator bypass **off**; a job that
   declares the environment pauses until you approve that specific run.
4. **Merging such a change needs a code owner — once the ruleset is applied.**
   `.github/CODEOWNERS` assigns `.github/workflows/**` and
   `scripts/post-release-verify.py` to you. CODEOWNERS is inert on its own: it only
   bites when a `main` ruleset requires code-owner review. Checked against the
   live repository on 2026-12-05: `main` is currently **unprotected**
   (`protected: false`, no required reviews, no required status checks), so this
   barrier is designed but not yet switched on. Setup Part E creates the ruleset;
   until it exists, barrier 4 does not exist either.
5. **Even with the token, the blast radius is one Worker.** Per-Worker Editor on
   `neuronest` cannot create or delete Workers, cannot touch DNS or Zoho records,
   and cannot reach Mission Control, HeartDesk, OpenDuka or any other
   application.

**Residual risk, stated plainly:** if *you* approve a run whose diff you did not
read, it runs with the token. The approval screen shows the commit and the run;
that click is the control, which is why the deploy workflow has no manual SHA
input (see 4).

**Tested by:** `CODEOWNERS covers the pipeline files`, `no workflow grants write
scope it does not need`, and the least-privilege permissions test.

---

## 3. Simplest secure bot identity — one GitHub App, not extra accounts

**Recommendation: a single GitHub App (`neuronest-ci`), installed on
`Bloggs254/neuronest` only.**

- Permissions: **Contents → Read & write**, **Pull requests → Read & write**,
  **Metadata → Read-only**. Everything else **No access** — specifically
  `Workflows`, `Actions`, `Environments`, `Deployments`, `Secrets`,
  `Administration`.
- Why an App rather than a bot account: no extra account to create or maintain,
  no yearly PAT expiry to remember, and installation tokens are short-lived
  (one hour) and scoped to this one repository. A bot account means a second
  identity, a long-lived credential, and a rotation chore for you every year.
- Why not a PAT on your account: GitHub would see one actor. That actor could
  push code and, because you are the required reviewer, could satisfy the
  approval on its own deployment. Separation of duties would be theatre.
- One App can serve both Codex and Orion: each agent stores its own installation
  token locally (Hermes' secret store, not this repo). If you prefer one identity
  per agent, install the same App twice with separate keys — still no new
  accounts.

**Cost:** USD 0.00. No subscription, no seat, no paid tier.

---

## 4. The approval binds to the exact commit, and later commits need a new one

- `deploy.yml` has **no `workflow_dispatch` and no SHA input**. It can only be
  armed by a CI run on `main`, and it deploys
  `github.event.workflow_run.head_sha` — the commit that run tested.
- The GitHub approval screen names that run and that commit. Approving it
  approves nothing else.
- The **stale-SHA guard** fails closed if `main` has moved since the run was
  armed: nothing is published, and a fresh CI run plus a fresh approval is
  required for the newer commit.
- Every release therefore has its own approval; there is no standing authorisation
  and no reusable "deploy any commit" button.
- `concurrency: production-deploy` with `cancel-in-progress: false` means a
  second release waits rather than racing, and a release can never overtake the
  one you approved.

**Tested by:** `deploy.yml cannot be pointed at an arbitrary commit` and
`deploy job serialises production deploys and never cancels them`.

---

## 5. The first automated release carries every outstanding improvement

`orion/cicd-phase1` sits **directly on top of `main`**, two commits ahead and
zero behind. `main` already contains, and this release therefore publishes:

- the rebuilt Mbote showcase — browser frame, bounded phone frame (240–300 px,
  never upscaled), capability cards, flow steps (`2d5ce2d`, `f2037ac`, `750063d`);
- the context-aware synthetic-data caption — `#B8B6CC` on dark, `#3F3D57` on
  light, applied in `assets/css/site.css` (`2a67485`);
- the duplicate OpenDuka card removal (`c6f504b`);
- the approved v2 content, About and Contact sections, and the held-back enquiry
  form, unchanged.

The content contract in `ops/content-contract.json` asserts all of it after
deploy — including "each work card appears exactly once", which is the check the
duplicate card would have tripped.

---

## 6. The current production version is the rollback target, and recovery is proven

- Seed file: `ops/last-known-good.json` → **`1119958a-1080-43e9-8fa0-555c465c1e65`**
  (commit `bbef8e6`), the version verified 22/22 after the v2 publication.
- Before the first release the ledger is empty, so `deploy.yml` reads that seed
  and carries it as the rollback target. The first automated release is therefore
  recoverable even though the pipeline is brand new.
- Recovery is not assumed: after `wrangler rollback <version> --yes`, the same
  job re-runs the full verifier and records `recovery_result`. The run still
  fails overall — a release that needed a rollback is a failure, not a success.
- The rollback pointer only ever moves forward to a version that passed
  verification, so it cannot drift onto a broken release.

**Proof, and a deliberate choice for you:** the honest way to prove recovery is
to rehearse it once. The last step of the setup session rolls production back to
`1119958a`, verifies the site, then releases forward again. That costs about two
minutes of the previous version being live and converts "should work" into
"worked".

---

## 7. Actual plan limits, token permissions and recurring cost

Verified against vendor docs today, not assumed.

| Thing | Reality | Consequence |
|---|---|---|
| Merge queue | Available for **public repos owned by organisations**; not for personal-account repos | Why we use required checks + "branches must be up to date" instead |
| Environments + required reviewers | Available on **public repositories on every plan**, Free included | The approval gate works on Free |
| Rulesets (branch protection) | Available in **public repos on GitHub Free** | `main` protection costs nothing |
| Actions minutes | Standard GitHub-hosted runners in **public repositories are free** and do not draw down included minutes | CI and deploys cost USD 0 |
| Actions artifact storage | Free plan includes **500 MB** | `dist` artifacts kept 7 days, ledgers 30–90 days to stay well inside it |
| Cloudflare Worker requests | Static asset requests are **free and unlimited**, no storage charge; the 100k/day script limit applies only when the Worker script runs | This site is pure static assets, so traffic costs nothing |
| Cloudflare token | Per-Worker **Editor** on `neuronest`; `wrangler deploy` and `wrangler rollback` need exactly that for an existing Worker | No account-wide permission, no DNS/route rights |
| Recurring spend after setup | **USD 0.00** | No subscription, no upgrade, no new service |

If the repo were ever made private, three of those lines change: environments
with reviewers and rulesets would need GitHub Pro or higher, and Actions minutes
would start being metered. That is a decision, not an accident, which is why the
setup session confirms the repository is public before anything else.

---

## 8. The duplicate-dispatch lesson is recorded

The first CI/CD card spawned two workers — the dispatcher's and a second one I
started by hand — and the two ran in parallel on the same job. The correction:
**one card, one run.** Create the kanban card and let the dispatcher start the
worker; never also invoke the specialist directly for the same task. If a run
stalls, kill or re-dispatch it; do not double it up.

Recorded in the `bot-crew-coordination` skill (so it loads on every future crew
dispatch) and in the delegation ledger row for this task.

---

## Round 2 — owner review corrections

Applied to the branch after the preliminary review, each with a policy test:

1. **CODEOWNERS widened.** Workflow files, the CODEOWNERS file itself, the verifier,
   both Wrangler configs, `ops/`, `package.json` and `package-lock.json` are named,
   and a final catch-all `* @Bloggs254` means **every** change needs owner review.
2. **Approval evidence is read, not asserted.** The deploy job calls the run's
   environment approvals endpoint and records `approved_by` and `approval_state`;
   the hardcoded "owner-approved" string is gone. If the endpoint is unavailable the
   ledger says `unrecorded` rather than inventing a name, and a non-approved state stops the run.
3. **Artifact provenance.** The deploy only accepts a `dist-<sha>` artifact that
   belongs to the CI run which armed it (run id and head SHA are both compared),
   so an artifact uploaded by anything else is refused.
4. **The ledger cannot reset.** A previous `deploy-history` artifact that exists but
   cannot be downloaded now fails the run instead of being replaced by an empty file.
5. **last-known-good only moves to a verified version.** A release must pass
   verification; a rollback must have targeted the recorded last-known-good *and*
   passed recovery verification. Anything else leaves the pointer unchanged and
   writes the reason to `lkg-decision.txt`.
6. **Phase 2 cannot run.** `preview.yml` requires `vars.PREVIEW_ENABLED == 'true'`,
   so even a manual dispatch does nothing.
7. **No raw credential output.** The verification workflow captures scope and
   wrangler output to files; nothing streams to the job log before sanitisation.
8. **The scope script fails closed.** An unknown Mbote worker name is a FAIL (unproven
   isolation), zone access anything other than a clean denial is a FAIL, account
   script listing and token management must be denied or limited to the one Worker,
   and any remaining warning fails the run.

---

## Round 3 — account identifier moved to an environment secret

`CLOUDFLARE_ACCOUNT_ID` was a repository variable, so GitHub printed it in every
step environment dump. Two log lines in verification attempt #1 carried it. It is an
identifier, not a credential, but it had no business being in a log.

- All three workflows now read `secrets.CLOUDFLARE_ACCOUNT_ID` from the `production`
  environment, so GitHub masks it everywhere.
- The `add-mask` steps are gone. A masking command has to echo its argument, which
  is the exact mechanism that exposed the value; secrets do not need it.
- Policy tests assert that no workflow references `vars.CLOUDFLARE_ACCOUNT_ID` and
  that no workflow contains a masking command.

---

## Round 4 — independent review findings resolved

Tech Expert reviewed the corrected deploy path (`ops/pipeline-review-2026-12-05.md`,
branch `fix/deploy-artifact-download @ bbf56b4`) with an offline simulator over eleven
failure scenarios. No blocker on the happy path. Every finding is resolved:

- **M1, version identification.** Tag match alone was ambiguous: re-deploying the same
  commit produces two versions with the same tag, and the API does not document list
  order. A version is now accepted only when it is tagged with the commit **and** absent
  from the pre-deploy snapshot **and** unique. Several candidates, or none, fail closed.
- **M2, capture failure after a successful deploy.** The version calls now use
  `curl --fail` and assert `success == true`, and a capture failure triggers the same
  rollback as a verification failure, so production is never left on an unconfirmed
  version.
- **m1, recovery retries.** Recovery verification now makes three attempts, like the main
  verification.
- **m3, wrangler message quoting.** Messages are space-free (`release-<sha>`,
  `rollback-<sha>`) so command splitting cannot break them.
- **m4, artifact ordering.** Repository-level artifact lookups sort by `created_at`
  instead of trusting the API's default order.
- **m5, rollback message.** The automatic rollback now records a message too.
- **m2, ledger clarity.** The ledger records `version_confirmed` alongside
  `deployment_attempted`.

Added `ops/tests/deploy_capture_scenarios.py`, which extracts the shipped decision block
and runs it as real shell across six cases (one tagged+new, duplicate tags, no tag with
one new, no tag with several, no-op deploy, nothing at all): 6/6.
