# Rollback baseline — the version production must return to

Recorded before the CI/CD pipeline is merged, so the automated system has a
known-good target it did not produce.

| Field | Value |
|---|---|
| Worker | `neuronest` (Cloudflare) |
| Version id | `1119958a-1080-43e9-8fa0-555c465c1e65` |
| Commit | `bbef8e6` |
| Domain | neuronest.co.ke |
| Verified | 22 of 22 post-release checks passed after the v2 publication |
| Recorded | 2026-12-05 |

## Why this version

It is the release the owner approved and the one that passed independent
verification: 17 sitemap URLs returning 200, six security headers on two pages,
both redirects, the Mbote case study with both screenshots, the business email,
no enquiry form, no WhatsApp link, Zoho MX/SPF/TXT intact and TLS valid to
2027-03-04.

## How it is used

- `ops/last-known-good.json` seed carries this version id, so the very first
  automated release has a rollback target before any ledger exists.
- `rollback.yml` accepts it explicitly as its `version_id` input.
- The deploy job rolls back to whatever the ledger's last-known-good pointer says;
  that pointer starts here and only moves to versions that passed verification.

## Restoring it by hand

Cloudflare dashboard → Workers & Pages → `neuronest` → Deployments → find the
version above → Promote, **or** run the `Rollback` workflow with
`version_id = 1119958a-1080-43e9-8fa0-555c465c1e65` and a reason. Either way the
verifier is run afterwards to prove recovery; do not assume it.

## Caveat

Cloudflare keeps a bounded number of Worker versions and prunes the oldest. If
this version is ever pruned, the fallback is the commit: `bbef8e6` can be
rebuilt and deployed like any other release. The commit is immutable; the version
id is not guaranteed forever.
