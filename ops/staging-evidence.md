# Staging acceptance evidence

Branch `main` at `acd3c73` (PR #14 merged). Target `neuronest-staging`, URL
`https://neuronest-staging.wambuguj001.workers.dev`. Production was never touched: the
only `Deploy` runs for these commits are `skipped`, and `neuronest.co.ke` still serves
`ETag "2e51b31c17063c10e8a88efaa36d7d28"` (version `1119958a-1080-43e9-8fa0-555c465c1e65`).

Every run below is a real GitHub Actions run against real Cloudflare. "Simulated" marks
only the one failure injected by the rehearsal knob; everything else executed for real.

## Stage 1 - credential and isolation check

Run `47636846322` (Staging check, `463a453`) - success.

- `ops/verify-token-scope.sh` under the staging token: staging Worker readable,
  `neuronest` and both Mbote Workers denied, 0 zones, script listing restricted,
  members and token management denied.
- `wrangler versions list --name neuronest-staging --json` parsed by
  `ops/deploy_versions.py check` against the live API response.
- Cannot deploy: read-only commands only, separate environment, no production secret.

## Stage 2 - clean release

Run `47637139000` (`none`) - success, 58 s.

- Version `b799bffa-1a5e-46a6-92c1-e70a34c0c545`.
- Ledger: `verify_result: pass`, `deployment_attempted: yes`, `version_confirmed: yes`,
  `deployment_uncertain: no`, `previous_good_version: ""` (first staging release).
- Pointer: empty seed -> `b799bffa…`.
- Live: 200, real build, six security headers, sampled paths match production statuses.

## Stage 3 - duplicate release, same commit

Run `47637858630` (`none` again on `463a453`) - success, 59 s.

- Version `cbac35f3-f009-4fe3-83a3-1a4350d8cd86`, identified while an earlier version
  carried the identical tag.
- Ledger line 2: `previous_good_version: b799bffa…`.
- Pointer: `cbac35f3…`.

## Stage 4 - verification failure, rollback, recovery

Run `47638327153` (`fail-verify`) - red by design, 2 m 11 s.

- Log: `SIMULATED FAILURE 1 of 3`, `2 of 3`, `3 of 3`; attempts 1-3 failed.
- Version `117f0cfc-6c5a-4675-9f06-667623c9ff88` deployed, then rolled back:
  `SUCCESS Worker Version cbac35f3… has been deployed to 100% of traffic`.
- `recovery verified on attempt 1`.
- Ledger line 3: `verify_result: fail`, `rolled_back_to: cbac35f3…`, `recovery_result: pass`.
- Pointer unchanged at `cbac35f3…`.

Simulated: the verification failure. Real: deploy, identification, rollback, recovery,
ledger, pointer.

## Stage 5 - uncertain outcome after Cloudflare accepted the release

### 5a - first attempt, defect found

Run `47638874576` (`uncertain`, `463a453`) - red, 41 s.

- Cloudflare accepted the release: `new versions after a failed step: 1`, current version
  `1c2ccf60…` tagged `463a453`.
- `deployment_uncertain: yes`; rollback succeeded to `cbac35f3…`.
- **Recovery step skipped** (`outcome=skipped`) and the ledger recorded
  `recovery_result: fail`.

Root cause: the recovery step's condition carried no status-check function, so GitHub
ANDed an implicit `success()` and skipped it because the capture step had failed the job.
The ledger then mapped "rollback succeeded, recovery did not run" to `fail`, which is
indistinguishable from a genuine recovery failure.

### 5b - after the fix (PR #14)

Run `47644676978` (`uncertain`, `acd3c73`) - red by design, 1 m 16 s.

- `recovery verified on attempt 1`; ledger line 5: `deployment_uncertain: yes`,
  `rolled_back_to: cbac35f3…`, `recovery_result: pass`.
- Pointer unchanged at `cbac35f3…`.

Simulated: the capture-step failure. Real: deploy, rollback, recovery, ledger, pointer.

## Stage 6 - malformed version response

Run `47645097731` (`bad-shape`, `acd3c73`) - red by design, 1 m.

- Rejected with a readable message, not a stack trace:
  `unexpected version list: unexpected version list shape: keys=['result', 'success']`.
- `deployment_attempted: no` - no deploy reached Cloudflare.
- The version step failed closed; rollback fired to `cbac35f3…`; recovery verified on
  attempt 1; pointer unchanged.
- Ledger line 6: `verify_result: not-run`, `version_confirmed: no`,
  `deployment_uncertain: yes`, `recovery_result: pass`.

Simulated: the malformed payload. Real: rejection, fail-closed path, rollback, recovery,
ledger, pointer.

## Audit history (six entries, none removed)

| # | run | verify | uncertain | rolled back to | recovery | version |
|---|-----|--------|-----------|----------------|----------|---------|
| 1 | 47637139000 | pass | no | - | not-attempted | b799bffa |
| 2 | 47637858630 | pass | no | - | not-attempted | cbac35f3 |
| 3 | 47638327153 | fail | no | cbac35f3 | pass | 117f0cfc |
| 4 | 47638874576 | not-run | yes | cbac35f3 | fail (defect) | - |
| 5 | 47644676978 | not-run | yes | cbac35f3 | pass (fixed) | - |
| 6 | 47645097731 | not-run | yes | cbac35f3 | pass | - |

Entry 4 is retained deliberately: the audit trail records the defect rather than hiding it.

## Minor findings for maintenance (not blockers)

1. The ledger line carries no `environment` field; the target is implied by the artifact
   name (`deploy-history` vs `deploy-history-staging`).
2. When the pre-deploy snapshot is unusable, the outcome step compares against an empty
   baseline, so every existing version counts as new (stage 6 reported 6). The direction
   is safe - it never claims "no change" - but the count is meaningless.
3. On stage 6 nothing was deployed, yet the rollback step ran (to the version already
   serving). Harmless, but a rollback when `deployment_attempted` is `no` is redundant.
4. `approved_by` is `unrecorded` for staging because the staging environment has no
   required reviewer; the approvals API returns nothing and the pipeline says so rather
   than claiming an approval.

## Verdict

Six stages executed, five green on their intended outcome, one defect found and fixed and
re-proven (stage 5a -> PR #14 -> stage 5b). No production action of any kind.
