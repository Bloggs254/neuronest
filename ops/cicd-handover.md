# NeuroNest CI/CD — how Orion drives it, and the failure runbook

This is the operating manual for Orion. The owner reads `cicd-setup.md` once;
this document is what Orion follows day to day and when something breaks.

---

## The pipeline at a glance

```
codex/*  orion/*                     (agents push feature branches only)
   └── PR ──> owner/Orion merges      (protected main: PR + CI / test + CI / build
                                        + up-to-date + code-owner review, no merge queue)
        └── CI on main: test -> build -> clean-rebuild check -> upload dist-<sha>
             └── Deploy (workflow_run, CI success)  ->  PAUSED, waiting
                  └── owner clicks "Approve and deploy"   (production env, Bloggs254 only)
                       └── wrangler deploy -> capture version_id
                            └── Verify (post-release-verify.py)
                                 └── on failure: wrangler rollback <previous> -> verify recovery
                                      └── Record (audit ledger + last-known-good)
```

Key invariants:
- **Merge ≠ release.** A merge only *arms* a deploy; the owner still approves it.
- **Approved commit == deployed commit.** Deploy downloads the exact `dist-<sha>`
  artifact CI built and re-asserts the SHA is still the tip of `main`.
- **Rollback runs inside the approved job.** If verification fails, the same job
  rolls back and re-verifies, so recovery needs no second approval. Manual
  `Rollback` also declares the `production` environment (same credential rules,
  `main` only).
- **The credential is environment-scoped.** Only a job that declares
  `production`, on `main`, after owner approval, can read it.

---

## Identity model (who can do what)

| Identity | Type | Can | Cannot |
|---|---|---|---|
| `Bloggs254` | human, repo owner | approve production deploys; own secrets; approve workflow-file changes (CODEOWNER) | (no bypass: cannot force-push `main`) |
| Agents (Codex, Orion/Hermes) | GitHub App `neuronest-ci` (or bot accounts) | push `codex/*`/`orion/*`, open/merge PRs | approve a deploy, edit workflows/secrets, hold Environments/Deployments/Actions/Workflows |
| `production` Environment reviewer | **Bloggs254 only** | release a deploy | — |
| Deploy run's `GITHUB_TOKEN` | ephemeral, `contents: read` + `actions: read` | deploy via the Cloudflare secret, download the CI artifact | approve (it is not `Bloggs254`) |

The reason agents run as an App/bot rather than a PAT on the owner's account:
a PAT on `Bloggs254` is indistinguishable from the owner, so the same actor could
push code and approve its own release. The App has its own identity and its
permissions structurally exclude Environments/Deployments/Actions/Workflows/Secrets.

---

## Normal day

1. An agent opens a PR from `codex/*` or `orion/*`. CI runs (test + build).
2. Orion reviews, rebases on `main`, merges. CI re-runs on `main`.
3. CI success arms the **Deploy** run, which pauses in "waiting".
4. Orion tells Bloggs: **"Production is armed — please approve."** Bloggs clicks
   **Approve and deploy**.
5. Deploy → Verify → Record complete. Orion confirms the ledger line shows
   `conclusion: success` and that `last-known-good` moved.

The audit trail lives in the **`deploy-history`** workflow artifact (JSONL) and
the **`last-known-good`** artifact (one line: the good version id). GitHub's own
`production` Environment history is the authoritative "who approved and when".
Pull the latest ledger with:

```bash
gh run download "$(gh api "repos/Bloggs254/neuronest/actions/artifacts?name=deploy-history&per_page=1" --jq '.artifacts[0].workflow_run.id')" --name deploy-history
```

---

## Failure runbook

For every case: **what the owner sees → what Orion does → who is told → safe end state.**

### 1. Failed build (CI red on a PR or on `main`)
- **Owner sees:** a red ✗ on the PR, or a CI run that fails `test`/`build`.
- **Orion does:** read the failing job log. `test` red → the code broke a check;
  `build` red with "Rebuilt dist differs" → the committed `dist/` was not produced
  by the Linux build chain (an agent edited `src/` or HTML without regenerating).
- **Who is told:** the agent who opened the PR (via Orion); Bloggs only if it
  blocks a release.
- **Safe end state:** nothing was deployed. The PR stays unmerged. Agent fixes,
  commits a clean rebuild, re-runs CI.

### 2. Rejected approval (owner declines "Approve and deploy")
- **Owner sees:** the deploy run waiting; he clicks **Reject**.
- **Orion does:** read the run (it ends `failure` with the rejection). Fix the
  underlying issue (usually: wrong content in the PR), open a new PR, re-arm.
- **Who is told:** Bloggs already knows (he rejected it). Tell the agent whose
  change it was.
- **Safe end state:** production unchanged (still on the previous good version).
  The ledger records the failed deploy with `conclusion: failed`.

### 3. Expired credential (Cloudflare token or App key invalid)
- **Owner sees:** a deploy/rollback run fails at `wrangler deploy` with an auth
  error (`code 10000` / `Invalid or expired token`), or agents can't push.
- **Orion does:** confirm which credential (Cloudflare token vs GitHub App key),
  then ask Bloggs to rotate it: Cloudflare token → new token into the
  `CLOUDFLARE_API_TOKEN` secret; App key → new key into the agent's secret store.
- **Who is told:** Bloggs (he rotates). Orion confirms the new secret works with a
  fresh deploy.
- **Safe end state:** production unchanged; the credential is rotated and the
  next deploy succeeds. (Rotate on a schedule so this is rare.)

### 4. Concurrent change while awaiting approval (stale-SHA guard fires)
- **Owner sees:** he approved a deploy, but the run ends with
  "Refusing to deploy … main has moved to …".
- **Orion does:** understand that a newer commit landed on `main` while the first
  deploy waited. The newer commit's own CI/deploy is the one that should go out.
  Nothing was overwritten. Confirm the newer deploy is armed (and approve it).
- **Who is told:** Bloggs, briefly ("that approval was superseded by a newer
  commit; please approve the new one").
- **Safe end state:** production is on the newest commit only, never an older one.
  The concurrency group + stale guard is exactly what makes two agents' merges
  unable to clobber each other.

### 5. Failed deploy (wrangler itself errors)
- **Owner sees:** the deploy job red (after approval), before or during
  `wrangler deploy`.
- **Orion does:** read the wrangler output. The ledger records `conclusion:
  failed` with an empty `version_id`. Because nothing was published, there is
  nothing to roll back — diagnose the deploy error (config, token, Worker state)
  and re-run.
- **Who is told:** Bloggs (he approved a deploy that failed); the agent if it was
  a config mistake.
- **Safe end state:** production still on the last good version (a failed
  `wrangler deploy` does not change the active version). `last-known-good` is
  untouched.

### 6. Failed post-deploy verify (the verifier runs red after a deploy)
- **Owner sees:** one Deploy run, red, with a `Roll back immediately if
  verification failed` step that succeeded and a `Verify recovery after rollback`
  step. No second workflow is dispatched.
- **Orion does:** read the run. The ledger line has `verify_result: fail`,
  `rolled_back_to`, and `recovery_result`. Recovery counts only if
  `recovery_result: pass` — read the verifier's PASS/FAIL lines, never assume.
- **Who is told:** Bloggs immediately (a bad version was briefly live and has
  been rolled back); the agent whose change it was.
- **Safe end state:** production back on the previous verified version, and the
  run still marked failed so it cannot be mistaken for a release.

### 7. Rollback that itself fails
- **Owner sees:** the Deploy run is red with either the rollback step or the
  recovery-verification step failed (a manual Rollback run can fail the same way).
- **Orion does:** read which step failed. If `wrangler rollback` failed, roll back
  manually from the Cloudflare dashboard (**Workers → neuronest → Deployments →
  previous version → promote**) to the version named in the ledger's
  `last-known-good`, then re-run the verifier by hand. If the rollback succeeded
  but the verifier still fails, the site may be broken by something other than
  the deploy (DNS, an infra outage) — investigate before touching versions again.
- **Who is told:** Bloggs immediately (SEV-style: production is in an unknown or
  broken state); Orion works it until the verifier is green.
- **Safe end state:** production on a version that passes the verifier, and the
  ledger records the rollback line (with the exact version id) plus the recovery
  proof. Never record "recovered" without a green verifier.

---

## Do-not list (for Orion)

- Never edit a workflow file, `scripts/post-release-verify.py`, or a secret
  yourself — those are CODEOWNER-gated to Bloggs and you don't hold
  Environments/Deployments/Actions/Workflows.
- Never forward-deploy an older commit; that is what Rollback is for.
- Never write a token, key, account id or credential value into any file or chat
  log — refer to them by name only.
- Rollback is one attempt, no retry loop: if it fails, escalate to Bloggs, don't
  loop.

---

## Verification run log

| Run | Result | Note |
|---|---|---|
| `Verify token` #1 — run 47569461772, 2026-12-05 | **FAIL** (kept as audit evidence) | 8 of 9 scope checks passed. The only failure was `neuronest readable` returning **HTTP 204**. Cause: the content endpoint answers 204 No Content for a static-assets-only Worker, which the script classified as failure. Corrected in the next commit: access is now proven with the documented `script-settings` endpoint, and 204 on the content endpoint classifies as PASS with the reason stated. The run is deliberately not deleted. |

## Maintenance backlog

- **Node.js deprecation warning (low).** The verification run logs
  `npm warn deprecated node-domexception@1.0.0`. It comes from a transitive dependency
  of the `wrangler` CLI fetched by `npx`, not from this repository's code. It affects no
  check and no deployment. Revisit when `wrangler` 4.x drops the dependency, or pin a
  later 4.x once it is verified to accept account-owned tokens.
- **`npx` fetches wrangler at run time.** The version is pinned (`4.171.0`) but not
  hash-pinned. Recorded as an accepted residual risk for the read-only verification job;
  the deploy path uses `wrangler-action` pinned by commit SHA.
