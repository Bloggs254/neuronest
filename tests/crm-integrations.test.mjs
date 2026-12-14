import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { open } from '../server/crm/store.mjs';
import { answer, buildProject, summary } from '../server/crm/operations.mjs';
import { incoming, integrations, queryCheckout, settleReceipt } from '../server/crm/channels.mjs';
const sign = (key, raw) => createHmac('sha256', key).update(raw).digest('hex');
const env = {
  NN_WA_CAPTURE: '1',
  NN_WA_SECRET: 'test',
  NN_WA_PHONE_ID: '123',
  NN_WA_VERIFY: 'verify',
  NN_SETTLEMENT_SECRET: 's'.repeat(32),
  NN_SETTLEMENT_MERCHANT: 'sample',
  NN_ORION_TOKEN: 'o'.repeat(32),
};
function fixture(t) {
  const store = open(':memory:');
  t.after(() => store.db.close());
  const deal = store.mutate({
    type: 'lead',
    key: randomUUID(),
    service: 'web',
    source: 'Direct',
    client: 'Private name',
  });
  const due = '2099-01-01',
    amount = '65000';
  store.mutate({
    type: 'manual',
    deal,
    key: randomUUID(),
    version: 0,
    evidence: 'Private agreement',
    due,
    amount,
  });
  store.mutate({ type: 'invoice', deal, key: randomUUID(), version: 1, number: 'TEST', due, amount });
  return store;
}
test('signed text creates one lead and a follow-up note per new message', (t) => {
  const store = open(':memory:');
  t.after(() => store.db.close());
  function message(id, phone = '123', secret = 'test') {
    const raw = Buffer.from(
      JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: phone },
                  messages: [{ type: 'text', from: '254700000001', text: { body: 'Need help' }, id }],
                },
              },
            ],
          },
        ],
      }),
    );
    return incoming(store, env, raw, 'sha256=' + sign(secret, raw));
  }
  assert.throws(() => message('a', '123', 'bad'), /Signature/);
  assert.equal(message('a', 'wrong'), 0);
  assert.equal(message('a'), 1);
  assert.equal(message('a'), 0);
  assert.equal(message('b'), 1);
  assert.equal(message('b'), 0);
  const { deals, accounts } = store.state();
  assert.equal(deals.length, 1);
  assert.equal(accounts.length, 1);
  assert.equal(deals[0].notes.length, 1);
  assert.equal(deals[0].tasks.length, 1);
});
test('settlement requires signed recent merchant evidence and a matching invoice', (t) => {
  const store = fixture(t);
  const invoiceId = store.state().deals[0].invoices[0].id;
  function post(change = {}, key = env.NN_SETTLEMENT_SECRET) {
    const raw = Buffer.from(
      JSON.stringify({
        status: 'settled',
        receipt: 'AB1234567',
        currency: 'KES',
        merchant: 'sample',
        amountMinor: 2500000,
        invoiceId,
        signedAt: Date.now(),
        ...change,
      }),
    );
    return settleReceipt(store, env, raw, sign(key, raw));
  }
  assert.throws(() => post({}, 'fake'), /signature/);
  for (const change of [
    { merchant: 'another' },
    { amountMinor: 9000000 },
    { invoiceId: 'unknown' },
    { signedAt: 0 },
    { status: 'pending' },
  ])
    assert.throws(() => post(change));
  assert.equal(post(), 'recorded');
  assert.equal(post(), 'duplicate');
  assert.throws(() => post({ amountMinor: 1 }), /mismatch/);
  const deal = store.state().deals[0];
  assert.throws(
    () =>
      store.mutate({
        type: 'payment',
        deal: deal.id,
        invoice: invoiceId,
        reference: 'ab1234567',
        key: randomUUID(),
        amount: '1',
        version: deal.version,
      }),
    /existing receipt/,
  );
  assert.equal(summary(store.state()).outstanding, 40000);
});
test('Orion requires its own token and only receives totals', async (t) => {
  const store = fixture(t);
  const req = { url: '/api/orion/summary', method: 'GET', headers: {} };
  await assert.rejects(
    integrations(req, {}, store, env, () => {}),
    /Unauthorized/,
  );
  req.headers.authorization = 'Bearer ' + env.NN_ORION_TOKEN;
  let output;
  await integrations(req, {}, store, env, (code, data) => {
    assert.equal(code, 200);
    output = data;
  });
  assert.equal(output.outstanding, 65000);
  assert.doesNotMatch(JSON.stringify(output), /Private|TEST/);
});
test('local answer is offline, remote answer shares only totals and question', async (t) => {
  const state = fixture(t).state(),
    question = 'Outstanding?';
  assert.match((await answer(state, { question }, {}, assert.fail)).text, /65,000/);
  await assert.rejects(answer(state, { question, useModel: true }, {}, assert.fail), /disabled/);
  const result = await answer(
    state,
    { question, useModel: true },
    { NN_AI: 'openai', NN_OPENAI_KEY: 'fake', NN_MODEL: 'test' },
    async (url, opt) => {
      assert.doesNotMatch(opt.body, /Private|TEST/);
      assert.equal(JSON.parse(opt.body).store, false);
      return Response.json({ output: [{ content: [{ type: 'output_text', text: 'Answer' }] }] });
    },
  );
  assert.equal(result.text, 'Answer');
});
test('builder escapes markup and keeps internal records out of public draft', async (t) => {
  const state = fixture(t).state(),
    data = { deal: state.deals[0].id, title: 'Sample', topic: '<script>alert(1)</script>' };
  await assert.rejects(buildProject({ deals: [] }, data, {}));
  const result = await buildProject(state, data, {});
  assert.doesNotMatch(result.html, /Private|<script>/);
  assert.match(result.html, /&lt;script/);
  assert.match(result.plan, /Handover/);
});
test('Daraja only checks status for the specified checkout', async () => {
  const settings = {
    NN_DARAJA: 'sandbox',
    NN_MPESA_KEY: 'key',
    NN_MPESA_SECRET: 'secret',
    NN_MPESA_SHORTCODE: '123',
    NN_MPESA_PASSKEY: 'pass',
  };
  const checkout = 'ws_CO_TEST';
  const mock = (id) => async (url) => {
    assert.ok(url.startsWith('https://sandbox.safaricom.co.ke/'));
    if (url.includes('/oauth/')) return Response.json({ access_token: 'token' });
    assert.ok(url.endsWith('/stkpushquery/v1/query'));
    return Response.json({ CheckoutRequestID: id, ResponseCode: '0', ResultCode: 0 });
  };
  await assert.rejects(queryCheckout(settings, checkout, mock('other')), /Unconfirmed/);
  assert.equal((await queryCheckout(settings, checkout, mock(checkout))).status, 'Successful checkout');
});
