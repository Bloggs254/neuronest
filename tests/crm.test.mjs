import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open } from '../server/crm/store.mjs';
import { mapLead, normalize, paid } from '../server/crm/domain.mjs';

const input = {
  client: 'Acacia Repairs',
  service: 'web',
  pages: '6',
  items: '0',
  form: true,
  source: 'WhatsApp',
  reply: '0712345678',
  budget: '60000',
};
const action = (type, data = {}) => ({ type, key: randomUUID(), ...data });
test('normalization and manual routing', () => {
  assert.equal(normalize('0712 345 678'), normalize('+254712345678'));
  assert.equal(mapLead({ service: 'ai-assistants' }).service, 'assistant');
  assert.equal(mapLead({ service: 'marketing', budget: '50000-150000' }).service, 'unsure');
  assert.equal(mapLead({ service: 'marketing', budget: '50000-150000' }).budget, '');
});
test('owner auth, contact duplicate check and idempotent import', () => {
  const db = open(':memory:');
  const pass = db.reset();
  assert.throws(() => db.login('wrong'));
  const token = db.login(pass);
  assert.ok(db.valid(token));
  db.logout(token);
  assert.ok(!db.valid(token));
  const a = action('import', { ...input, external: '1' });
  const deal = db.mutate(a);
  assert.equal(db.mutate({ ...a, key: randomUUID() }), deal);
  assert.throws(() => db.mutate(action('lead', input)), /duplicate/);
  db.mutate(action('lead', { ...input, account: db.state().accounts[0].id }));
  assert.equal(db.state().accounts.length, 1);
  assert.equal(db.state().deals.length, 2);
  db.db.close();
});
test('Acacia approval, immutable acceptance, duplicate retry, payment, reversal and restart', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nn-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'test.sqlite');
  let db = open(path);
  const deal = db.mutate(action('lead', input));
  const read = () => db.state().deals[0];
  const cmd = (type, data = {}) => action(type, { deal, version: read().version, ...data });
  const send = (type, data) => db.mutate(cmd(type, data));
  const due = '2099-02-01';
  const quote = {
    amount: '65000',
    valid: due,
    solution: 'Quote requests',
    deliverables: 'Six pages',
    exclusions: 'Domain',
    dependencies: 'Copy',
    acceptance: 'Submit',
    schedule: '10 days',
    payment: 'On delivery',
    support: '30 days',
  };
  const stale = cmd('note', { text: 'stale' });
  send('brief', input);
  assert.throws(() => db.mutate(stale), /Newer/);
  assert.equal(read().briefs[0].result.amount, 65000);
  send('proposal', quote);
  assert.throws(() => send('sent', { due }));
  send('approve');
  send('brief', input);
  assert.throws(() => send('sent', { due }));
  send('proposal', quote);
  send('approve');
  send('sent', { due });
  const accept = cmd('accept', { evidence: 'Sample signed', due });
  db.mutate(accept);
  db.mutate(accept);
  assert.equal(read().project.amount, 6500000);
  assert.throws(() => send('proposal', quote));
  assert.throws(() => send('complete', {}));
  assert.throws(() => send('invoice', { number: '1', due, amount: '66000' }));
  send('invoice', { number: '1', due, amount: '65000' });
  const invoice = read().invoices[0].id;
  const payment = cmd('payment', { invoice, amount: '25000', reference: 'sample' });
  db.mutate(payment);
  db.mutate(payment);
  assert.equal(read().invoices[0].amount - paid(read().invoices[0]), 4000000);
  assert.throws(() => send('payment', { invoice, amount: '40001', reference: 'sample2' }));
  db.db.close();
  db = open(path);
  send('reverse', { invoice, payment: read().invoices[0].payments[0].id, reason: 'Correction' });
  assert.equal(paid(read().invoices[0]), 0);
  for (let index = 0; index < 8; index++) send('milestone', { index, done: true });
  send('complete', { handover: 'Docs', evidence: 'Accepted', due });
  assert.ok(read().project.completed);
  db.db.close();
});
import { financeSummary, suggestions } from '../private/crm/insights.js';
test('period totals distinguish invoices from receipts and later reversals', () => {
  const deals = [
    {
      closed: '2026-12-20',
      project: { amount: 6500000, expenses: [] },
      invoices: [
        {
          day: '2026-12-21',
          amount: 6500000,
          payments: [{ amount: 2500000, day: '2026-12-22', reversed: '2027-01-01' }],
        },
      ],
    },
    { closed: '2026-12-18', invoices: [] },
    { invoices: [] },
  ];
  assert.deepEqual(financeSummary(deals, '2026-12'), {
    wins: 1,
    closed: 2,
    winRate: 50,
    bookings: 6500000,
    billings: 6500000,
    collections: 2500000,
    expenses: 0,
  });
  const jan = financeSummary(deals, '2027-01');
  assert.equal(jan.winRate, null);
  assert.equal(jan.collections, -2500000);
  assert.equal(financeSummary(deals, '').collections, 0);
});
test('local draft does not include private notes or client budget', () => {
  const data = { client: 'Sample', tasks: [], proposals: [], notes: ['private'], budget: '23000' };
  const result = suggestions(data);
  assert.doesNotMatch(result.copy, /private|23000/);
  assert.equal(result.source, 'Local template');
});
import { today } from '../server/crm/domain.mjs';
test('Nairobi dates roll at 21 UTC', () => {
  assert.equal(today(new Date('2026-12-31T20:59:59Z')), '2026-12-31');
  assert.equal(today(new Date('2026-12-31T21:00:00Z')), '2027-01-01');
});
