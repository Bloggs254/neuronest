import { randomUUID as id } from 'node:crypto';
import { scope } from '../../local/brief/scope.mjs';
export function check(ok, message = 'Check the required fields.', status = 422) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export const today = (instant = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Nairobi' }).format(instant);
export const stages = [
  'New',
  'Contacted',
  'Qualified',
  'Discovery',
  'Proposal sent',
  'Negotiation',
  'Won',
  'Lost',
  'On hold',
];
export const services = ['web', 'assistant', 'system', 'unsure'];
const steps = [
  'Discovery',
  'Requirements',
  'Design',
  'Development',
  'Quality assurance',
  'Client review',
  'Deployment',
  'Handover',
];
export function str(value, required = false, max = 3000) {
  const s = value == null ? '' : value;
  check(
    typeof s === 'string' && s.length <= max && (!required || s.trim()),
    'Missing or invalid text field.',
  );
  return s.trim();
}
const required = (v) => str(v, true);
export function date(s) {
  check(
    /^\d{4}-\d\d-\d\d$/.test(s) &&
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
    'Enter a valid date.',
  );
  return s;
}
export function money(v) {
  check(/^\d{1,10}(\.\d{1,2})?$/.test(String(v)), 'Use a positive KES amount with at most two decimals.');
  const n = Math.round(Number(v) * 100);
  check(n > 0, 'Amount must be positive.');
  return n;
}
export function normalize(value) {
  const s = str(value, false, 160).toLowerCase();
  if (s.includes('@')) return s;
  const digits = s.replace(/[ ()+-]/g, '');
  check(!digits || /^\d{7,15}$/.test(digits), 'Check phone number.');
  return digits.replace(/^0(?=[17]\d{8}$)/, '254');
}
export const paid = (i) => i.payments.reduce((n, p) => n + (p.reversed ? 0 : p.amount), 0);
export const issued = (d) => d.invoices.reduce((a, i) => a + i.amount, 0);
export function mapLead(d) {
  const mapping = {
    website: 'web',
    websites: 'web',
    'ai-assistant': 'assistant',
    'ai-assistants': 'assistant',
    'business-system': 'system',
    'business-systems': 'system',
    'not-sure': 'unsure',
  };
  check(typeof d.service === 'string');
  const service = services.includes(d.service)
    ? d.service
    : Object.hasOwn(mapping, d.service)
      ? mapping[d.service]
      : 'unsure';
  const budget = String(d.budget ?? '');
  const band = budget && !/^\d+(\.\d{1,2})?$/.test(budget);
  return {
    ...d,
    service,
    client: d.business || d.client || d.name,
    contact: d.name || d.contact,
    reply: d.reply || d.phone || d.email,
    need: d.message || d.need,
    budget: band ? '' : budget,
    deadline: d.timeline || d.deadline,
    context: [d.service, band ? budget : '', d.phone && d.email ? d.email : ''].filter(Boolean).join(' · '),
  };
}
export function account(d) {
  const name = str(d.client, true, 140),
    reply = str(d.reply, false, 160);
  return {
    id: id(),
    name,
    industry: str(d.industry),
    location: str(d.location),
    contacts: [
      {
        id: id(),
        name: str(d.contact) || name,
        reply,
        normalized: normalize(reply),
        permission: str(d.permission) || 'Unrecorded',
        preferred: str(d.preferred),
      },
    ],
  };
}
function requirements(d) {
  check(services.includes(d.service));
  const r = { service: d.service, form: !!d.form, custom: !!d.custom };
  for (const k of ['need', 'deadline', 'target', 'pages', 'items', 'budget']) r[k] = str(d[k]);
  if (r.budget) money(r.budget);
  return r;
}
function task(d, label, due) {
  d.tasks.push({ id: id(), label: required(label), due: date(due), done: false });
}
export function lead(input, client) {
  const d = {
    id: id(),
    account: client.id,
    client: client.name,
    source: required(input.source),
    ...requirements(input),
    context: str(input.context),
    stage: 'New',
    forecast: input.forecast ? money(input.forecast) : null,
    tasks: [],
    notes: [],
    briefs: [],
    proposals: [],
    invoices: [],
    created: today(),
    version: 0,
  };
  if (input.next) task(d, input.next, input.due);
  return d;
}
function win(d, amount, evidence, due) {
  check(!d.project, 'A project already exists.', 409);
  check(!['Lost', 'On hold'].includes(d.stage), 'Reopen this opportunity first.');
  d.project = {
    id: id(),
    amount,
    evidence: required(evidence),
    start: today(),
    due: date(due),
    steps: steps.map((label) => ({ label, done: false })),
    expenses: [],
    changes: [],
  };
  d.stage = 'Won';
  d.closed = today();
}
export function apply(d, a) {
  const p = d.proposals.at(-1),
    b = d.briefs.at(-1),
    project = d.project;
  const invoice = d.invoices.find((i) => i.id === a.invoice);
  const now = today();
  if (['brief', 'proposal', 'approve', 'sent', 'accept', 'manual', 'stage'].includes(a.type))
    check(!project, 'This deal has already been won.', 409);
  switch (a.type) {
    case 'archive':
      d.archived = !d.archived;
      break;
    case 'note':
      d.notes.push({ at: now, text: required(a.text) });
      break;
    case 'task':
      task(d, a.label, a.due);
      break;
    case 'done': {
      const t = d.tasks.find((t) => t.id === a.task);
      check(t);
      t.done = true;
      break;
    }
    case 'stage': {
      check(
        stages.includes(a.stage) && !['Won', 'Proposal sent'].includes(a.stage),
        'Use proposal or acceptance actions.',
      );
      if (['Lost', 'On hold'].includes(a.stage) || ['Lost', 'On hold'].includes(d.stage))
        d.notes.push({ at: now, text: required(a.reason) });
      if (a.stage === 'On hold') task(d, 'Review hold', a.due);
      if (['Qualified', 'Discovery', 'Negotiation'].includes(a.stage) && !d.tasks.some((t) => !t.done))
        task(d, a.next, a.due);
      d.stage = a.stage;
      d.closed = a.stage === 'Lost' ? now : null;
      d.forecast = a.forecast ? money(a.forecast) : d.forecast;
      break;
    }
    case 'brief': {
      Object.assign(d, requirements(a));
      const result = scope(d);
      const fields = {};
      for (const k of ['deliverables', 'exclusions', 'dependencies', 'acceptance', 'questions'])
        fields[k] = str(a[k]);
      d.briefs.push({
        revision: d.briefs.length + 1,
        day: now,
        result,
        fields,
        inputs: requirements(d),
        rules: 'v1',
      });
      if (p) p.status = 'Superseded';
      if (['Proposal sent', 'Negotiation'].includes(d.stage)) d.stage = 'Discovery';
      break;
    }
    case 'proposal': {
      check(b, 'Create a brief first.');
      const amount = money(a.amount);
      const reason = amount !== b.result.amount * 100 ? required(a.reason) : '';
      const fields = {};
      for (const key of [
        'solution',
        'deliverables',
        'exclusions',
        'dependencies',
        'acceptance',
        'schedule',
        'payment',
        'support',
      ])
        fields[key] = required(a[key]);
      check(date(a.valid) >= now, 'Validity date has passed.');
      if (p) p.status = 'Superseded';
      d.proposals.push({
        revision: d.proposals.length + 1,
        brief: b.revision,
        day: now,
        fields,
        amount,
        reason,
        valid: a.valid,
        status: 'Draft',
      });
      d.forecast = amount;
      if (['Proposal sent', 'Negotiation'].includes(d.stage)) d.stage = 'Discovery';
      break;
    }
    case 'approve':
      check(p?.status === 'Draft' && p.valid >= now, 'Review a current draft.');
      p.status = 'Approved';
      break;
    case 'sent':
      check(
        p?.status === 'Approved' && p.valid >= now && !['Lost', 'On hold'].includes(d.stage),
        'Approval and an open deal required.',
      );
      p.status = 'Sent';
      d.stage = 'Proposal sent';
      task(d, 'Follow up on proposal', a.due);
      break;
    case 'accept':
      check(p?.status === 'Sent' && p.valid >= now, 'A sent, valid proposal is required.');
      win(d, p.amount, a.evidence, a.due);
      p.status = 'Accepted';
      projectRef(d, p);
      break;
    case 'manual':
      win(d, money(a.amount), a.evidence, a.due);
      if (p) p.status = 'Superseded';
      break;
    case 'milestone': {
      const step = project?.steps[a.index];
      check(step && typeof step.label === 'string' && !project.completed);
      Object.assign(step, {
        done: !!a.done,
        assigned: str(a.assigned),
        blocker: str(a.blocker),
        due: a.due ? date(a.due) : '',
      });
      check(!step.done || !step.blocker, 'Remove the blocker before marking done.');
      break;
    }
    case 'expense':
    case 'change': {
      check(project);
      if (a.type === 'expense')
        project.expenses.push({ day: now, text: required(a.text), amount: money(a.amount) });
      else project.changes.push({ day: now, text: required(a.text) });
      break;
    }
    case 'complete':
      check(
        project && !project.completed && project.steps.every((s) => s.done),
        'Complete all milestones first.',
      );
      project.handover = required(a.handover);
      project.acceptance = required(a.evidence);
      project.completed = now;
      task(d, 'Support follow-up', a.due);
      break;
    case 'invoice': {
      const amount = money(a.amount);
      check(project && amount + issued(d) <= project.amount, 'Invoice exceeds the unbilled contract.');
      d.invoices.push({
        id: id(),
        number: required(a.number),
        amount,
        due: date(a.due),
        day: now,
        payments: [],
      });
      break;
    }
    case 'payment': {
      const amount = money(a.amount),
        reference = required(a.reference);
      check(invoice && amount + paid(invoice) <= invoice.amount, 'Payment exceeds outstanding balance.');
      check(
        !d.invoices.some((i) => i.payments.some((t) => t.reference === reference)),
        'Reference already recorded.',
      );
      invoice.payments.push({ id: id(), day: now, amount, reference });
      break;
    }
    case 'reverse': {
      const payment = invoice?.payments.find((t) => t.id === a.payment);
      check(payment && !payment.reversed, 'Payment already reversed.');
      payment.reversed = now;
      payment.reason = required(a.reason);
      break;
    }
    default:
      check(false, 'Unknown operation.');
  }
}
function projectRef(d, p) {
  d.project.proposal = p.revision;
}
