# NeuroNest CRM v1 review

## Start here

Use Node 24.22.3 and npm from the extracted repository root. No package installation or external accounts are needed to try the bundled website and CRM.

    npm run crm:demo

Open http://127.0.0.1:4192 in a browser on that same computer. Use the generated password printed in your terminal. This is a loopback-only workspace with fictional businesses. Stop with Ctrl+C when done. Its database is disposable and the password changes each run. Keep the terminal open while using the demo.

In a second terminal in the same folder run

    npm run dev

Open http://127.0.0.1:4173/#contact and expand **Plan my project**. Change the service, enter the problem, success criteria and timing, and copy the preview. Confirm the message before pasting it into any channel. The planner has no remote submission, analytics, automatic storage or CRM connection. The current email, telephone and WhatsApp links remain separate. Public hosting should serve only dist. Never publish the whole repository.

The standalone internal brief also remains available. Run node local/brief/build.mjs NeuroNest.html and open the generated file locally. Website pricing is indicative. The same scope module drives all three surfaces.

## Founder walkthrough

1. Start the disposable demo. Today shows four leads, two unpriced and KES 160,000 total open forecast. Explore the board, search accounts and sort by value. Click Acacia Repairs · Sample.
2. Add a private note. Create a brief. Check the suggested Business package for six pages with a quote form. The KES 60,000 budget is KES 5,000 below the estimate. Confirm example success criteria, dependencies and exclusions. Save. The brief is internal.
3. Prepare a proposal. Supply all required fields including a future validity date and payment terms. Only client-safe text belongs here. Inspect the client preview, save a text copy or use Print / PDF. Approval never sends a message. Revisions supersede earlier pending terms. Record external delivery only for an actual delivery, or simulate it in this demo.
4. Record acceptance with a fictional evidence reference and project due date. The deal is now won with one linked project. Assign people, blockers and dates to milestones. Log expenses and changes. Complete all eight milestones, then capture acceptance, handover and a dated support task.
5. Create an internal invoice for KES 65,000. Record KES 25,000 with a unique payment reference. Finance should show KES 65,000 in bookings and billings, KES 25,000 collected and KES 40,000 outstanding. The other sample deals remain in the pipeline. Reverse the payment with a reason and check the restored balance of KES 65,000. No payment moves and no tax invoice is issued.
6. For a new client choose Add lead. Link a known account or enter a new name, contact channel, contact permission, source and next action. An exact normalized phone/email match requires a link or an explicit distinct-account choice. Adding another contact is a separate action. The archive hides a deal from the active pipeline and preserves its records.
7. Import enquiry previews one JSON record. Use a stable source and external ID. Replaying a confirmed import links to the original deal. Test with this fictional record.

       {"source":"Example","id":"sample-100","business":"Workshop Demo","name":"Sample contact","service":"business-system","message":"Reduce duplicate stock records across branches.","budget":"50000-150000","timeline":"later"}

## Persistent local review and recovery

Use a trusted computer, a private user account and full-disk encryption. Keep fictional records until a security and privacy review is complete. Use the exact 127.0.0.1 address. The server is single-owner, HTTP loopback only. Never open a public tunnel. Local cookies are HttpOnly, SameSite Strict and expire in eight hours. There is no hosted authentication configuration. Do not run untrusted local services alongside the CRM.

    npm run crm:migrate
    npm run crm:setup
    npm run crm:dev

Visit http://127.0.0.1:4191. The setup command displays a generated owner password once. Store it in a password manager. Anyone with local database access can reset the password. Stop the server and run npm run crm:reset to rotate it and invalidate existing sessions. No default password or external recovery service exists. Use npm run crm:seed only on an empty database in a designated disposable NN_CRM_HOME ending in -sample.

CRM_PORT controls the listener. NN_CRM_HOME chooses an external data folder and defaults to ~/.neuronest-crm. Set it consistently across all commands. Never use a website folder or commit this data. The first migration creates schema v1. Back up existing databases before upgrades. Unsupported newer versions are refused. No previous CRM database migration is needed for the site's independent enquiry stores.

    npm run crm:backup
    npm run crm:restore -- "/absolute/path/to/snapshot-TIMESTAMP.sqlite"

Pause writes first. Keep the SQLite snapshot and adjacent .json manifest together. They are sensitive and unencrypted. Restore verifies SHA-256, counts, SQLite integrity, foreign keys and the business records, including financial data, against a digest. It clears scratch sessions. A restore always creates a new scratch file. No live database is overwritten. Store an encrypted copy on independent media, restrict access, track retention and rehearse recovery.

For rollback stop all CRM writers. Preserve the existing data directory including WAL files. Copy the verified scratch file to crm.sqlite in a fresh private directory. Set NN_CRM_HOME to that folder, use compatible code, rotate credentials, confirm balances and approvals, and switch only after review. Retain the original until verified. Public site rollback is independent. Use the last approved static artifact through the existing release process. This branch has not been published.

## Implementation map

- src/partials/planner.html, src/planner.js and dist/assets/css/planner.css supply the visitor planner. scripts/build-production.mjs bundles the shared scope rules. scripts/sync-public.mjs mirrors approved public assets. Use npm run build:production after edits.
- server/crm/main.mjs handles the local commands, static allowlist, owner sessions and same-origin JSON API. server/crm/store.mjs defines the SQLite schema, audit events and transactional mutations. server/crm/domain.mjs enforces stage changes, proposal terms, invoices and payment limits.
- Accounts contain contacts. Each opportunity references an account and contains its tasks, immutable brief and proposal snapshots, project, invoices and payments as a versioned JSON document. Invoice numbers and request keys have independent unique indexes. This is a small studio design. Concurrent changes reject stale versions. Copy an unsaved draft before refreshing on a conflict. Only the latest recorded close counts for a reopened opportunity.
- private/crm contains the interface, period calculations and local follow-up templates. Future agents may suggest drafts through a read-only adapter with redacted inputs, no API keys in the browser and explicit founder review. No live agent delegation, email, external AI, analytics, subscription billing or payment integration is enabled.
- Finance periods use Nairobi dates. Receipts and reversals belong to their respective periods. Outstanding balances cover all dates. Expenses are recorded manually. Collections less expenses is a cash indicator, not an accounting profit statement. CSV covers the displayed invoice list. Internal briefs and proposal previews support printing.

## Validation and release boundary

Run npm test, npm run crm:test and node local/brief/build.mjs /tmp/NeuroNest.html. Browser verification uses Python Playwright and Chromium. Run python scripts/crm-review.py /tmp/nn-review with a free port 43839. It starts synthetic loopback services, saves screenshots and a sample proposal and shuts down. For the production asset generator provide PLAYWRIGHT_MODULE_PATH pointing at a local Playwright package.json and REVIEW_BROWSER_PATH pointing at Chromium. Different browser builds can rasterize the social PNG differently. Keep the existing approved image unless redesign is intended.

Review evidence on this branch includes 168 passing tests, six CRM unit tests within that suite, a separate Chromium walkthrough and a production build. The restore and stale-edit checks do not amount to an independent security audit. Cross-browser, accessibility and real operating conditions still need review.

Before processing real records, verify legal basis and retention, set a named data custodian, implement documented export and redaction for data-subject requests, assess backup retention and protect financial evidence. Archive is not deletion. No automated redaction or complete client-data export is provided. Handle deletion requests only through a reviewed process with backup expiry and applicable retention obligations. Before shared use add hosted HTTPS, secure cookies, per-person access controls, independent access checks and monitoring. Before external integrations confirm providers, consent, fees and delivery safeguards. No infrastructure spending or publishing is part of this review.
