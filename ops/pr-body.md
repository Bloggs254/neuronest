# PR: Phase 1 CI/CD for the NeuroNest website

**Title**

Phase 1 CI/CD: owner-approved releases, automated verification, safe rollback

**Body**

Adds the delivery pipeline for neuronest.co.ke. After this merges, a website
update stops being a PowerShell session and becomes: PR, CI, owner approval on
the exact commit, automated deploy, automated verification, automatic rollback if
verification fails.

Ships **inert**: `deploy.yml` requires `vars.DEPLOY_ENABLED == 'true'`, which is
not set. A merge produces a skipped deploy run, never a queued approval.

## What is included

- `ci.yml` — tests (115) and the Linux build chain on every PR; dist is uploaded
  as an artifact keyed by commit, so the deploy step ships exactly what CI tested.
- `deploy.yml` — one environment-gated job: stale-SHA guard, deploy, verification,
  immediate rollback and recovery verification, audit ledger. No manual SHA input.
- `rollback.yml` — manual, environment-gated, single attempt, then proves recovery.
- `verify-token.yml` — manual, environment-gated, read-only credential scope check.
- `preview.yml` — Phase 2, dispatch-only, separate `neuronest-preview` worker.
- `ops/content-contract.json` + `scripts/post-release-verify.py` — 32 live checks
  including security headers, redirects, the Mbote case study, mail records.
- `.github/CODEOWNERS` — owner review over workflow files and the verifier.
- `ops/` docs: setup, handover/runbook, safeguards, token scope, rollback baseline.

## Security posture

- Cloudflare credential is a **production environment secret**, readable only by
  an approved job on `main`. It is scoped to the `neuronest` Worker alone.
- Approval binds to the exact commit: the deploy job has no SHA input.
- All GitHub Actions are pinned to immutable commit SHAs.
- No credential, account-wide token or secret appears in this branch or its history.

## Verification

- 115/115 tests, including 20 CI/CD policy tests.
- Every workflow validated by an independent YAML parser.
- Clean rebuild of `dist` is byte-identical, so the CI drift check will not flake.

## Not included / not done

- No deployment is triggered by this merge (`DEPLOY_ENABLED` unset).
- No DNS, Zoho, Pages, Mission Control, HeartDesk or OpenDuka changes.
- The Mbote applications are untouched and remain outside the token's scope.
