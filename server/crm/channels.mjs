import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { configured, summary } from './operations.mjs';
import { check, today } from './domain.mjs';

export function same(expected, provided) {
  if (typeof provided !== 'string' || !expected) return false;
  const a = Buffer.from(expected),
    b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function incoming(store, env, bytes, signature) {
  check(configured(env).whatsapp, 'Channel disabled.', 404);
  const expected = 'sha256=' + createHmac('sha256', env.NN_WA_SECRET).update(bytes).digest('hex');
  check(same(expected, signature), 'Signature mismatch.', 401);
  let data;
  try {
    data = JSON.parse(bytes.toString('utf8'));
  } catch {
    check(false, 'Invalid event.', 400);
  }
  check(data?.object === 'whatsapp_business_account' && Array.isArray(data.entry), 'Unsupported event.');
  let captured = 0;
  for (const entry of data.entry)
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (change.field !== 'messages' || v?.metadata?.phone_number_id !== env.NN_WA_PHONE_ID) continue;
      for (const m of v.messages ?? []) {
        if (
          m?.type !== 'text' ||
          !/^\d{7,15}$/.test(m.from) ||
          typeof m.id !== 'string' ||
          !m.id ||
          m.id.length > 300 ||
          typeof m.text?.body !== 'string' ||
          !m.text.body.trim()
        )
          continue;
        const source = 'WhatsApp Business';
        const external = env.NN_WA_PHONE_ID + '/' + m.id;
        if (store.db.prepare('SELECT 1 FROM events WHERE source=?').get(JSON.stringify([source, external])))
          continue;
        const { accounts, deals } = store.state();
        const matching = accounts.filter((c) => c.contacts.some((t) => t.normalized === m.from));
        const client = matching.length === 1 ? matching[0] : null;
        const existing =
          client &&
          deals.find(
            (d) =>
              d.account === client.id &&
              d.source === source &&
              !d.archived &&
              !['Won', 'Lost'].includes(d.stage),
          );
        const text = m.text.body.trim().slice(0, 2000);
        if (existing) {
          store.mutate(
            {
              type: 'note',
              key: randomUUID(),
              deal: existing.id,
              version: existing.version,
              text: 'WhatsApp · ' + text,
            },
            JSON.stringify([source, external]),
          );
        } else {
          store.mutate({
            key: randomUUID(),
            type: 'import',
            source,
            external,
            account: client?.id,
            distinct: true,
            client: 'WhatsApp enquiry · ' + m.from.slice(-4),
            reply: m.from,
            preferred: 'WhatsApp',
            permission: 'Inbound enquiry only',
            need: text,
            service: 'unsure',
            next: matching.length > 1 ? 'Review duplicate contacts' : 'Review WhatsApp enquiry',
            due: today(),
          });
        }
        captured++;
      }
    }
  return captured;
}
export async function integrations(req, res, store, env, send) {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/api/orion/summary' && req.method === 'GET') {
    check(
      configured(env).orion && same('Bearer ' + env.NN_ORION_TOKEN, req.headers.authorization),
      'Unauthorized.',
      401,
    );
    send(200, summary(store.state()));
    return true;
  }
  if (u.pathname === '/hooks/settled') {
    check(configured(env).settlement, 'Settlement disabled.', 404);
    check(req.method === 'POST', 'Unsupported method.', 405);
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      check(size <= 8192, 'Receipt too large.', 413);
      chunks.push(chunk);
    }
    send(200, { status: settleReceipt(store, env, Buffer.concat(chunks), req.headers['x-nn-signature']) });
    return true;
  }
  if (u.pathname !== '/hooks/whatsapp') return false;
  check(configured(env).whatsapp, 'Disabled.', 404);
  if (req.method === 'GET') {
    const challenge = u.searchParams.get('hub.challenge');
    check(
      u.searchParams.get('hub.mode') === 'subscribe' &&
        same(env.NN_WA_VERIFY, u.searchParams.get('hub.verify_token')) &&
        /^\d{1,100}$/.test(challenge),
      'Invalid verification.',
      403,
    );
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(challenge);
    return true;
  }
  check(req.method === 'POST', 'Unsupported method.', 405);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= 512000, 'Event too large.', 413);
    chunks.push(chunk);
  }
  incoming(store, env, Buffer.concat(chunks), req.headers['x-hub-signature-256']);
  send(200, { ok: true });
  return true;
}

// Only query a checkout that already exists. No STK push or funds movement.
export async function queryCheckout(env, checkout, request = fetch, now = new Date()) {
  const mode = configured(env).mpesa;
  check(mode !== 'off', 'Daraja credentials are not configured.', 503);
  check(
    typeof checkout === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(checkout),
    'Check the CheckoutRequestID.',
  );
  const host = mode === 'sandbox' ? 'https://sandbox.safaricom.co.ke' : 'https://api.safaricom.co.ke';
  const options = { redirect: 'error', signal: AbortSignal.timeout(15000) };
  const basic = Buffer.from(env.NN_MPESA_KEY + ':' + env.NN_MPESA_SECRET).toString('base64');
  const auth = await request(host + '/oauth/v1/generate?grant_type=client_credentials', {
    ...options,
    headers: { Authorization: 'Basic ' + basic },
  });
  check(auth.ok, 'Daraja authentication failed.', 502);
  const token = (await auth.json()).access_token;
  check(typeof token === 'string' && token.length, 'Daraja token missing.', 502);
  const Timestamp = new Date(+now + 10800000).toISOString().slice(0, 19).replace(/\D/g, '');
  const BusinessShortCode = env.NN_MPESA_SHORTCODE;
  const Password = Buffer.from(BusinessShortCode + env.NN_MPESA_PASSKEY + Timestamp).toString('base64');
  const res = await request(host + '/mpesa/stkpushquery/v1/query', {
    ...options,
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ BusinessShortCode, Password, Timestamp, CheckoutRequestID: checkout }),
  });
  check(res.ok, 'Daraja query failed. No balance changed.', 502);
  const result = await res.json();
  check(
    result.CheckoutRequestID === checkout && String(result.ResponseCode) === '0',
    'Unconfirmed checkout. No balance changed.',
    502,
  );
  return {
    checkout,
    mode,
    status: String(result.ResultCode) === '0' ? 'Successful checkout' : 'Not confirmed',
    checked: now.toISOString(),
  };
}

// A trusted merchant adapter signs an independently reconciled, settled receipt.
// Plain provider callback payloads never authorize a ledger entry.
export function settleReceipt(store, env, raw, signature, now = Date.now()) {
  const key = env.NN_SETTLEMENT_SECRET;
  check(configured(env).settlement, 'Settlement disabled.', 404);
  check(same(createHmac('sha256', key).update(raw).digest('hex'), signature), 'Invalid signature.', 401);
  let r;
  try {
    r = JSON.parse(raw);
  } catch {
    check(false, 'Invalid receipt.', 400);
  }
  check(
    r?.status === 'settled' &&
      r.currency === 'KES' &&
      r.merchant === env.NN_SETTLEMENT_MERCHANT &&
      typeof r.receipt === 'string' &&
      /^[A-Z0-9]{8,20}$/.test(r.receipt) &&
      Number.isSafeInteger(r.amountMinor) &&
      r.amountMinor > 0 &&
      Number.isSafeInteger(r.signedAt) &&
      Math.abs(now - r.signedAt) <= 300000,
    'Invalid or stale settlement.',
  );
  const source = JSON.stringify(['settled', r.merchant, r.receipt]);
  const prev = store.db.prepare('SELECT deal FROM events WHERE source=?').get(source);
  const deals = store.state().deals;
  const deal = deals.find((d) => d.invoices.some((i) => i.id === r.invoiceId));
  check(deal, 'Unknown invoice.', 404);
  if (prev) {
    check(
      prev.deal === deal.id &&
        deal.invoices
          .find((i) => i.id === r.invoiceId)
          .payments.some((p) => p.reference === r.receipt && p.amount === r.amountMinor),
      'Receipt mismatch.',
      409,
    );
    return 'duplicate';
  }

  store.mutate(
    {
      type: 'payment',
      key: randomUUID(),
      deal: deal.id,
      version: deal.version,
      invoice: r.invoiceId,
      amount: (r.amountMinor / 100).toFixed(2),
      reference: r.receipt,
    },
    source,
  );
  return 'recorded';
}
