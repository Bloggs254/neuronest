# NeuroNest Phase 1 CI/CD — file manifest

Every file delivered under this tree (mirrors the repo layout). One line each.

| File | Purpose |
|---|---|
| `.github/workflows/ci.yml` | Test (`npm test`) + Linux build chain + clean-rebuild check; uploads `dist/` keyed by commit SHA. No secrets. |
| `.github/workflows/deploy.yml` | Deploys the exact CI-built artifact after owner approval; stale-SHA guard, concurrency group, wrangler deploy, verify, audit ledger, auto-rollback trigger. |
| `.github/workflows/rollback.yml` | One-shot `workflow_dispatch` rollback to a chosen or last-known-good version; re-verifies recovery; writes the audit line. |
| `.github/workflows/preview.yml` | Phase 2 stub, `workflow_dispatch`-only, targets the separate preview worker. Never references production. |
| `.github/CODEOWNERS` | Owner-only review for `.github/workflows/**` and `scripts/post-release-verify.py`. |
| `wrangler.preview.jsonc` | Separate preview worker config (`neuronest-preview`) so previews can never overwrite production. |
| `scripts/post-release-verify.py` | Read-only post-deploy verifier: structural health plus the declarative content contract, mail records and TLS. |
| `ops/last-known-good.json` | Seeded rollback target (the version live before the pipeline existed), so the first automated release is recoverable. |
| `ops/cicd-safeguards.md` | The owner's eight Phase 1 conditions, each answered with the enforcing file, the test and the vendor citation. |
| `ops/content-contract.json` | The published-content contract the verifier asserts: required and forbidden strings, the three work cards, asset sizes, Zoho MX/TXT. |
| `tests/workflows.test.mjs` | Static policy tests: least privilege, environment gate, concurrency, pinned SHAs, secret hygiene, preview isolation, CODEOWNERS, no merge queue. |
| `ops/deploy-history.jsonl` | Seed for the audit ledger (the live ledger is maintained as the `deploy-history` workflow artifact). |
| `ops/cicd-setup.md` | One guided setup session: every owner click in order, no secrets written down. |
| `ops/cicd-handover.md` | How Orion drives the pipeline day to day, plus the failure runbook. |
| `MANIFEST.md` | This file. |

## Design decisions (the ones that matter)

- **Identity model:** agents run as a GitHub App (`neuronest-ci`) or bot accounts
  with `Contents: read/write` + `Pull requests: read/write` + `Metadata: read`
  only — never a PAT on the owner's account (a PAT would let one actor approve
  its own production deploy). The `production` required reviewer is `Bloggs254`
  alone.
- **Cloudflare token:** one Worker Editor token, scripts-only (Workers Scripts
  Edit + the three read scopes), no Zone/DNS/KV/R2/D1/Routes. Repo-level secret,
  referenced only by `deploy.yml` and `rollback.yml`.
- **Approval gate:** `deploy.yml` declares `environment: production`; the
  deploy job is paused until the owner approves.
- **Approved == deployed:** `ci.yml` uploads `dist-<sha>`; `deploy.yml` downloads
  that exact artifact, asserts the SHA is still `main`'s tip, and records the
  `version_id`.
- **Serialisation:** `concurrency: { group: production-deploy, cancel-in-progress:
  false }` plus a stale-SHA guard; no merge queue (personal account), so the
  "up to date" branch rule serialises merges instead.
- **Ledger & last-known-good:** maintained as the `deploy-history` and
  `last-known-good` workflow artifacts (keeps the deploy job read-only). The
  committed `ops/deploy-history.jsonl` is the format seed.

## Pinned third-party actions (full SHAs, not tags)

- `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (v4)
- `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (v7.2.0)
- `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02` (v4)
- `cloudflare/wrangler-action@953926a2e2182532811c01a25e53647d93bf07c0` (v4.1.3)
