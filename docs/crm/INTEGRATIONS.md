# NeuroNest CRM connection guide

This update builds on CRM v1 at 26aa7eb. The public site at https://neuronest.co.ke/ already serves the homepage from main. The separate ChatGPT Sites project has no custom domain attached. Neither static site runs this private Node service. Leave public DNS and hosting in place. Never upload the repository, database or server credentials to the public site.

## Try it privately

Use Node 24.22.3. Run `npm run crm:demo` and open the printed local address using the temporary password. All provider connections are disabled in this demo.

- Open **Orion** and ask “What invoices are overdue?” Refresh totals to include recent changes. Download totals to inspect the daily JSON report.
- Open a won project or record fictional acceptance. Select **Build starter**. Enter only approved public copy. Download the draft HTML and review the private project plan separately. The page has no scripts, live forms, hosting or automatic publishing. This tool drafts one page and a checklist. Full client applications still require implementation and review.
- Run `npm test` and `python scripts/crm-review.py` with Playwright and Chromium installed. Tests use fictional records and simulated providers.

## Enable one connection at a time

Use a separate staging database first. Follow [owner setup and backup](README.md). Store secrets in the server's secret manager and restart the private CRM after changes. Configuration labels indicate settings are present. Check each service independently before using real records. Review consent, data retention and costs first.

### Orion and studio questions

On the CRM host, `npm run --silent crm:orion` reads the existing database without modifying it. The report includes counts, KES amounts and Nairobi dates. For automated reads use a random NN_ORION_TOKEN of at least 32 characters. Give Orion only private GET /api/orion/summary access with an Authorization bearer token. Keep this endpoint off the public internet. Configure Orion separately to fetch on its morning schedule. Confirm unauthorized requests fail and review one report before scheduling. Treat financial totals as confidential.

The default assistant matches keywords offline. For local generation set NN_AI=ollama and NN_MODEL to an installed model served at 127.0.0.1:11434. For OpenAI use NN_AI=openai, NN_MODEL and NN_OPENAI_KEY. The operator selects model use per request. Questions send the question and aggregate report. Landing drafts send the public title and description only. Avoid sensitive text in these fields. The model cannot mutate records. Review generated claims and numbers.

### Inbound events

Keep CRM bound to loopback. Only after review, use a restricted HTTPS gateway to forward the exact paths below with Host set to 127.0.0.1:4191 (or configured port). Preserve request bytes and signature headers. Reject other routes, enforce request limits, redact logs including verification query strings, monitor failures and keep owner access private. No gateway is deployed by this change.

- WhatsApp Business requires NN_WA_CAPTURE=1, NN_WA_PHONE_ID, NN_WA_SECRET (Meta app secret) and NN_WA_VERIFY (separate challenge token). Register GET and POST /hooks/whatsapp and subscribe to messages. Test the challenge and one signed text twice. Expect a single lead and a task. Another message from the same uniquely linked sender adds a note to an open WhatsApp deal. Text is limited to 2,000 characters. Review ambiguous contacts manually. Media and status events are ignored. No outbound replies.
- Daraja status lookup requires NN_DARAJA=sandbox, NN_MPESA_KEY, NN_MPESA_SECRET, NN_MPESA_SHORTCODE and NN_MPESA_PASSKEY. Use Orion to query a known CheckoutRequestID. Confirm the ID and result against the sandbox. Production mode requires a separate approved switch to NN_DARAJA=production with production credentials. No payment requests are issued. A successful status alone does not establish amount or invoice.
- Automatic credit requires an independent merchant system to verify settlement, bind the receipt to the internal invoice UUID, and sign POST /hooks/settled. This adapter is still required on the merchant side. Never point raw Daraja callbacks at this endpoint. Set NN_SETTLEMENT_MERCHANT and a unique random NN_SETTLEMENT_SECRET of at least 32 characters on both servers. X-NN-Signature must be the lowercase hex HMAC-SHA256 of the exact JSON bytes with that secret.

Example payload with placeholders for the current signing time in Unix milliseconds and the invoice UUID

    {"merchant":"sample","status":"settled","currency":"KES","receipt":"AB1234567","amountMinor":2500000,"invoiceId":"REPLACE_WITH_UUID","signedAt":0}

2,500,000 minor units equal KES 25,000. Sign within five minutes of delivery. Test wrong merchant, invalid signature, duplicate delivery and overpayment before activation. Re-sign delayed retries with a fresh timestamp and the same receipt. Reconcile reversals manually. Payment dates reflect the CRM posting day.

## Rollback

Disable gateway routes and scheduled reads, remove provider settings, revoke issued credentials and restart. Confirm disabled hooks and check the ledger against merchant records. Disabling a connection preserves existing records. Use the documented backup and scratch restore procedure before any data recovery.
