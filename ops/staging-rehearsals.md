# Staging rehearsals

Five rehearsals, run against `neuronest-staging` only. Each is marked for what it proves:
a **real** run exercises the actual GitHub, Cloudflare and HTTP path; a **simulated**
run injects one failure so a branch of the pipeline that is hard to trigger on demand
(the rollback path) can be observed. A simulated run still deploys to staging for real
unless stated otherwise.

Gate: repository variable `STAGING_ENABLED` must be `true`. Production is untouched
throughout: `DEPLOY_ENABLED` stays `false`, so no production release can be armed.

| # | Rehearsal | `simulation` | What is real | What is injected |
|---|-----------|--------------|--------------|------------------|
| 1 | Clean release and verification | `none` | artifact download and extraction, wrangler deploy, version identification, verifier against the live staging URL, ledger, pointer | nothing |
| 2 | Verification failure, rollback, recovery | `fail-verify` | deploy, version identification, rollback command, recovery verification against the live URL, ledger, pointer | the verifier fails its first three attempts |
| 3 | Uncertain outcome after Cloudflare accepted the release | `uncertain` | deploy reaches Cloudflare and creates a version, rollback command, recovery verification | the capture step reports failure after a successful deploy |
| 4 | Same commit released twice | `none`, twice | both runs are real; the second must refuse to guess which version is new | nothing |
| 5 | Malformed version list | `bad-shape` | the guard and the failure path | a malformed JSON document in place of the real list |

Rehearsal 4 is also the test of unambiguous version identification: two versions carrying
the same commit tag must be an error, never a coin flip.

## Procedure per rehearsal

1. Dispatch **Deploy staging** from `main` with the chosen `simulation`.
2. Record: run id, commit, version id deployed, ledger line, pointer before and after.
3. For 2 and 3, confirm the ledger records `verify_result: fail`, `rolled_back_to` equal
   to the previous good version, and `recovery_result: pass`; confirm the pointer did
   **not** move.
4. For 1, confirm `verify_result: pass` and that the pointer moved to the new version.

## Evidence

`ops/staging-evidence.md` collects the run ids, versions, ledger lines and pointer values
for all five, plus the staging credential-scope output. Tech Expert reviews that file and
the run logs independently before any production release is proposed.
