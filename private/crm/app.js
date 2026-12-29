import { financeSummary, suggestions } from './insights.js';
import { scope } from './scope.js';
const $ = (s) => document.querySelector(s),
  main = $('main'),
  dialog = $('dialog');
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Nairobi' }).format(new Date());
const kes = (n) =>
  n == null ? 'Unpriced' : 'KES ' + (n / 100).toLocaleString('en-KE', { maximumFractionDigits: 2 });
const sum = (list, f) => list.reduce((total, x) => total + f(x), 0);
const paid = (i) => sum(i.payments, (p) => (p.reversed ? 0 : p.amount));
const stages = [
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
const services = {
  web: 'Website',
  assistant: 'AI assistant',
  system: 'Business system',
  unsure: 'Discovery',
};
const paths = {
  Today: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  Pipeline: 'M3 3h18v18H3z M9 3v18 M15 3v18',
  Clients:
    'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 4q6 4 0 7 M18 14q5 1 4 7',
  Proposals: 'M5 2h10l4 4v16H5z M9 11h6 M9 15h5',
  Projects: 'M2 6h8l2 3h10v12H2z M8 14l3 3 5-5',
  Finance: 'M2 5h20v14H2z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  Orion: 'M3 12h5l3-8 4 16 2-8h4',
  Settings: 'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M11 16v4',
};
let state,
  view = 'Today',
  current = '',
  filter = '',
  period = '',
  board = false,
  dirty = false,
  actions = [],
  timer;
const click = (f) => actions.push(f) - 1;
const btn = (text, f, c = '') =>
  `<button type="button" class="${c}" data-id="${click(f)}">${esc(text)}</button>`;
const pill = (v, c = '') => `<span class="pill ${c}">${esc(v)}</span>`;
const row = (left, right = '') =>
  `<div class="row"><div>${left}</div><div class="actions">${right}</div></div>`;
const section = (name, content) =>
  `<section><h2>${esc(name)}</h2>${content || '<small>Nothing here yet.</small>'}</section>`;
const metric = (label, value, desc, f) =>
  `<button class="metric" data-id="${click(f)}"><span class="eyebrow">${label}</span><strong>${esc(value)}</strong><small>${esc(desc)}</small></button>`;
function notify(message) {
  clearTimeout(timer);
  $('#status').textContent = message;
  timer = setTimeout(() => ($('#status').textContent = ''), 4500);
}
function fail(error) {
  const spot = dialog.open ? dialog.querySelector('.error') : $('.login .error');
  if (spot) spot.textContent = error.message;
  else notify(error.message);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-id]');
  if (!b) return;
  try {
    b.disabled = true;
    await actions[b.dataset.id]();
  } catch (error) {
    fail(error);
  } finally {
    b.disabled = false;
  }
});
async function api(route, payload) {
  const response = await fetch(
    '/api/' + route,
    payload
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
      : {},
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
function close() {
  dirty = false;
  dialog.close();
  dialog.innerHTML = '';
}
function dismiss() {
  if (!dirty || confirm('Discard unsaved changes?')) close();
}
dialog.oncancel = (e) => {
  e.preventDefault();
  dismiss();
};
window.onbeforeunload = (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
};
const options = (items, value) =>
  Object.entries(Array.isArray(items) ? Object.fromEntries(items.map((x) => [x, x])) : items)
    .map(([k, v]) => `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');
function input(name, label, value = '', type = 'text', required = false) {
  const attrs = `name="${name}" ${required ? 'required' : ''}`;
  const control =
    typeof type === 'object'
      ? `<select ${attrs}>${options(type, value)}</select>`
      : type === 'area'
        ? `<textarea rows="3" ${attrs}>${esc(value)}</textarea>`
        : type === 'check'
          ? `<input type="checkbox" name="${name}" ${value ? 'checked' : ''}>`
          : `<input type="${type}" ${attrs} value="${esc(value)}" ${type === 'number' ? 'min="0" step="0.01"' : ''}>`;
  return `<label class="${type === 'area' ? 'full' : ''}">${label}${control}</label>`;
}
function modal(title, fields, submit, save = 'Save') {
  dialog.innerHTML = `<h2>${esc(title)}</h2><form autocomplete="off"><div class="fields">${fields}</div><p class="error" role="alert"></p><footer>${btn('Cancel', dismiss)}<button class="primary">${save}</button></footer></form>`;
  const form = dialog.querySelector('form');
  form.oninput = () => (dirty = true);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = form.querySelector('.primary');
    if (b.disabled) return;
    b.disabled = true;
    try {
      await submit(Object.fromEntries(new FormData(form)));
    } catch (err) {
      fail(err);
    } finally {
      b.disabled = false;
    }
  };
  if (!dialog.open) dialog.showModal();
}
async function change(action) {
  const { id } = await api('change', action);
  state = await api('state');
  close();
  go('Deal', id);
  notify('Saved');
}
function edit(d, type, title, fields, save = 'Save', extra = {}) {
  let signature, key;
  modal(
    title,
    fields,
    (data) => {
      if (signature !== JSON.stringify(data)) {
        signature = JSON.stringify(data);
        key = crypto.randomUUID();
      }
      return change({ ...data, ...extra, key, type, deal: d?.id, version: d?.version });
    },
    save,
  );
}
function go(next, id = '', mode = '') {
  view = next;
  current = id;
  filter = mode;
  render();
  window.scrollTo(0, 0);
}
const openDeal = (d) => go('Deal', d.id);
const link = (d) => btn(d.client, () => openDeal(d), 'link');
const dealRow = (d) =>
  row(
    link(d) + `<small>${services[d.service]} · ${esc(d.source)} · ${d.created}</small>`,
    pill(d.stage) + esc(kes(d.project?.amount ?? d.forecast)),
  );
const taskBtn = (d, t) =>
  btn('Done', () =>
    change({ type: 'done', key: crypto.randomUUID(), deal: d.id, version: d.version, task: t.id }),
  );
const active = (d) => !d.archived && !['Lost', 'Won', 'On hold'].includes(d.stage);
const missing = (d) => active(d) && !d.tasks.some((t) => !t.done);
const dueLabel = (due) =>
  pill(due < today() ? 'Overdue · ' + due : due === today() ? 'Today' : due, due <= today() ? 'warn' : '');
function home() {
  const deals = state.deals.filter((d) => !d.archived),
    open = deals.filter(active);
  const tasks = deals
    .flatMap((d) => d.tasks.filter((t) => !t.done).map((t) => ({ d, t })))
    .sort((a, b) => a.t.due.localeCompare(b.t.due));
  const due = tasks.filter((x) => x.t.due <= today()),
    unassigned = open.filter(missing);
  const unpaid = state.deals.flatMap((d) =>
    d.invoices.filter((i) => i.amount > paid(i)).map((i) => ({ i, d })),
  );
  const overdue = unpaid.filter((x) => x.i.due < today());
  const work = deals.filter((d) => d.project && !d.project.completed);
  const openPipeline = () => go('Pipeline', '', 'Active');
  const metrics =
    metric(
      'Open pipeline',
      kes(sum(open, (d) => d.forecast || 0)),
      open.length + ' active · ' + open.filter((d) => !d.forecast).length + ' unpriced',
      openPipeline,
    ) +
    metric('Follow-ups', due.length, due.filter((x) => x.t.due < today()).length + ' overdue', () =>
      $('#follow').scrollIntoView(),
    ) +
    metric('In delivery', work.length, 'Active projects', () => go('Projects', '', 'Active')) +
    metric(
      'Outstanding',
      kes(sum(unpaid, (x) => x.i.amount - paid(x.i))),
      overdue.length + ' overdue invoices',
      () => go('Finance', '', 'Open'),
    );
  const queue = tasks
    .map(({ d, t }) => row(link(d) + `<small>${esc(t.label)}</small>`, dueLabel(t.due) + taskBtn(d, t)))
    .join('');
  const pipeline = stages
    .slice(0, 6)
    .map((s) => {
      const count = open.filter((d) => d.stage === s).length;
      return `<div class="between">${btn(s, () => go('Pipeline', '', s), 'link')}<b>${count}</b></div><progress aria-label="${s}" class="track" value="${count}" max="${open.length || 1}"></progress>`;
    })
    .join('');
  const steps = work
    .flatMap((d) => d.project.steps.filter((s) => !s.done && s.due).map((s) => ({ d, s })))
    .sort((a, b) => a.s.due.localeCompare(b.s.due));
  return `<div class="metrics">${metrics}</div><div class="columns"><div id="follow">${
    section('Next actions', queue || '<small>No tasks scheduled. Open a lead to add a follow-up.</small>') +
    section('Missing a next action', unassigned.map(dealRow).join('')) +
    section(
      'Milestone dates',
      steps.map(({ d, s }) => row(link(d) + esc(' · ' + s.label), dueLabel(s.due))).join(''),
    )
  }</div><div>${
    section('Sales pipeline', pipeline) +
    section('Overdue invoices', overdue.map(({ d, i }) => row(link(d), kes(i.amount - paid(i)))).join('')) +
    section(
      'Proposals awaiting reply',
      open
        .filter((d) => d.proposals.at(-1)?.status === 'Sent')
        .map(dealRow)
        .join(''),
    ) +
    section(
      'Recent activity',
      state.events
        .slice(0, 5)
        .map((e) => row(link(state.deals.find((d) => d.id === e.deal)), esc(e.action)))
        .join(''),
    )
  }</div></div>`;
}
function pipeline() {
  const fields = `<div class="filters"><input id="search" aria-label="Search" placeholder="Search leads, contacts or tasks"><select id="sort" aria-label="Sort"><option>Newest</option><option>Oldest</option><option>Highest value</option><option>Next action</option></select><select aria-label="Stage"  id="stage">${options(['All', 'Active', ...stages, 'Archived'], filter || 'All')}</select><select aria-label="Service" id="service">${options({ '': 'All services', ...services })}</select><select aria-label="Source" id="source">${options(['All sources', ...new Set(state.deals.map((d) => d.source))])}</select>${btn(
    board ? 'List view' : 'Board view',
    () => {
      board = !board;
      drawPipeline();
    },
  )}</div>`;
  return fields + '<div id="listing"></div>';
}
function drawPipeline() {
  const s = $('#stage').value;
  const list = state.deals.filter(
    (d) =>
      (s === 'Archived'
        ? d.archived
        : !d.archived && (s === 'All' || (s === 'Active' ? active(d) : d.stage === s))) &&
      (!$('#service').value || d.service === $('#service').value) &&
      ($('#source').selectedIndex === 0 || d.source === $('#source').value) &&
      [
        d.client,
        d.need,
        d.source,
        ...d.tasks.map((t) => t.label),
        ...state.accounts.find((c) => c.id === d.account).contacts.flatMap((c) => [c.name, c.reply]),
      ]
        .join(' ')
        .toLowerCase()
        .includes($('#search').value.toLowerCase()),
  );
  const order = $('#sort').value;
  if (order === 'Oldest') list.reverse();
  if (order === 'Highest value') list.sort((a, b) => (b.forecast || 0) - (a.forecast || 0));
  const due = (d) =>
    d.tasks
      .filter((t) => !t.done)
      .map((t) => t.due)
      .sort()[0] || '9999';
  if (order === 'Next action') list.sort((a, b) => due(a).localeCompare(due(b)));
  $('.filters button').textContent = board ? 'List view' : 'Board view';
  $('#listing').innerHTML = board
    ? '<div class="board">' +
      stages
        .map((stage) =>
          section(
            stage,
            list
              .filter((d) => d.stage === stage)
              .map(
                (d) =>
                  `<button class="ticket" data-id="${click(() => openDeal(d))}">${esc(d.client)}<small>${services[d.service]} · ${kes(d.forecast)}</small></button>`,
              )
              .join(''),
          ),
        )
        .join('') +
      '</div>'
    : section('Opportunities · ' + list.length, list.map(dealRow).join(''));
}
function clientList() {
  return (
    state.accounts
      .map((c) =>
        section(
          c.name,
          contacts(c) +
            state.deals
              .filter((d) => d.account === c.id)
              .map(dealRow)
              .join('') +
            btn('Add opportunity', () => newLead({ account: c.id, client: c.name })),
        ),
      )
      .join('') || section('Clients', 'Add a lead to create the first client record.')
  );
}
const contacts = (c) =>
  `<small>${esc([c.industry, c.location].filter(Boolean).join(' · '))}</small>` +
  c.contacts
    .map((t) =>
      row(
        esc(t.name) + `<small>${esc([t.reply, t.preferred].filter(Boolean).join(' · '))}</small>`,
        esc(t.permission),
      ),
    )
    .join('');
const contactFields = (x) =>
  input('contact', 'Contact name', x.contact) +
  input('reply', 'Phone or email', x.reply) +
  input('preferred', 'Preferred channel') +
  input('permission', 'Permission to contact', x.permission);
function requirements(x) {
  return (
    input('service', 'Service', x.service || 'unsure', services) +
    input('budget', 'Budget (KES)', x.budget, 'number') +
    input('need', 'Business problem', x.need, 'area') +
    input('target', 'Success measure', x.target) +
    input('deadline', 'Requested timing', x.deadline) +
    input('pages', 'Website pages', x.pages, 'number') +
    input('items', 'Catalogue items', x.items ?? '0', 'number') +
    input('form', 'Quote or booking form', x.form, 'check') +
    input('custom', 'Custom functionality', x.custom, 'check')
  );
}
function newLead(x = {}, imported = false) {
  const accounts = {
    '': 'New account',
    ...Object.fromEntries(state.accounts.map((c) => [c.id, c.name + ' · ' + c.contacts[0].reply])),
  };
  const extra = imported ? { external: x.external, context: x.context } : {};
  edit(
    null,
    imported ? 'import' : 'lead',
    imported ? 'Review enquiry' : 'Add lead',
    (imported ? `<small class="full">Source details · ${esc(x.context)}</small>` : '') +
      input('account', 'Link an existing account', x.account, accounts) +
      input('client', 'Business or contact name', x.client) +
      '<small class="full">New account details below apply only when creating a new account.</small>' +
      contactFields(x) +
      input('industry', 'Industry') +
      input('location', 'Location') +
      input('distinct', 'Confirmed distinct account', false, 'check') +
      input('source', 'Lead source', x.source || 'WhatsApp', 'text', true) +
      input('forecast', 'Pipeline estimate (KES)', x.forecast, 'number') +
      requirements(x) +
      input('next', 'Next action', x.next) +
      input('due', 'Action due', x.due, 'date'),
    imported ? 'Confirm import' : 'Create lead',
    extra,
  );
}
function importLead() {
  modal(
    'Preview one enquiry',
    input('json', 'Paste fictional enquiry JSON with an id or idempotencyKey and source', '', 'area', true),
    async ({ json }) => {
      const d = JSON.parse(json);
      const external = d.id || d.idempotencyKey;
      if (!external || !d.source) throw Error('Include a source and record ID.');
      const mapped = await api('preview', d);
      newLead({ ...mapped, external }, true);
    },
    'Preview',
  );
}
function download(file, text) {
  const a = document.createElement('a');
  a.download = file;
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function showDoc(title, text) {
  dialog.innerHTML = `<h2>${esc(title)}</h2><pre>${esc(text)}</pre><footer>${btn('Close', close)}${btn('Download', () => download('NeuroNest.txt', text))}${btn(
    'Print / PDF',
    () => {
      close();
      $('#paper').innerHTML =
        '<div class="letter">NeuroNest <span>STUDIO &nbsp; / &nbsp; ' +
        esc(title.toUpperCase()) +
        '</span></div><pre>' +
        esc(text) +
        '</pre>';
      window.print();
      $('#paper').replaceChildren();
    },
    'primary',
  )}</footer>`;
  dialog.showModal();
}
const lines = (obj) =>
  Object.entries(obj)
    .map(([k, v]) => k[0].toUpperCase() + k.slice(1) + '\n' + v)
    .join('\n\n');
const briefText = (d, b) =>
  [
    'NeuroNest · Internal brief ' + b.revision,
    d.client,
    b.result.title,
    b.result.estimate,
    ...b.result.sections
      .filter(([k]) => !['Proposed work', 'Acceptance check', 'Questions for the client'].includes(k))
      .map((x) => x.join('\n')),
    lines(b.fields),
  ].join('\n\n');
const proposalText = (d, p) =>
  [
    'NeuroNest   /   ' +
      (p.status === 'Draft' ? 'DRAFT' : p.status.toUpperCase()) +
      '   /   Proposal ' +
      p.revision,
    d.client,
    'Prepared ' + p.day + '   ·   Valid through ' + p.valid,
    'Project fee · ' + kes(p.amount),
    lines(p.fields),
    'Acceptance\nName _____________________    Date ______________',
  ].join('\n\n');
function brief(d) {
  const prior = d.briefs.at(-1)?.fields;
  edit(
    d,
    'brief',
    'Project brief',
    requirements(d) +
      '<div class="full" id="advice"></div>' +
      input('deliverables', 'Proposed work', prior?.deliverables, 'area') +
      input('dependencies', 'Assumptions and dependencies', prior?.dependencies, 'area') +
      input('exclusions', 'Exclusions', prior?.exclusions, 'area') +
      input('acceptance', 'Acceptance checks', prior?.acceptance, 'area') +
      input('questions', 'Private discovery questions', prior?.questions, 'area') +
      '<small class="full">Saving a revision supersedes any pending proposal. Review custom wording when changing scope.</small>',
    'Save brief',
  );
  const form = dialog.querySelector('form');
  function suggest() {
    const result = scope({ ...Object.fromEntries(new FormData(form)), client: d.client });
    $('#advice').innerHTML =
      `<strong>${esc(result.title)} · ${esc(result.estimate)}</strong><small>${esc(result.note)}</small>`;
    for (const [field, label] of [
      ['deliverables', 'Proposed work'],
      ['acceptance', 'Acceptance check'],
      ['questions', 'Questions for the client'],
    ]) {
      const el = form.elements.namedItem(field);
      if (!el.dataset.edited)
        el.value =
          result.sections.find(([k]) => k === label)?.[1] ||
          result.sections.find(([k]) => field === 'deliverables' && k === 'First working session')?.[1] ||
          '';
    }
  }

  form.elements.service.addEventListener('change', () => {
    for (const field of ['deliverables', 'acceptance', 'questions'])
      delete form.elements.namedItem(field).dataset.edited;
    suggest();
  });
  if (prior)
    for (const field of ['deliverables', 'acceptance', 'questions'])
      form.elements.namedItem(field).dataset.edited = 'yes';
  form.addEventListener('input', (e) => {
    e.target.dataset.edited = 'yes';
    suggest();
  });
  suggest();
}
function proposal(d, b) {
  const old = d.proposals.at(-1);
  const prior = old?.brief === b.revision ? old.fields : {};
  const labels = {
    solution: 'Executive summary and solution',
    deliverables: 'Scope and deliverables',
    exclusions: 'Exclusions',
    dependencies: 'Client responsibilities',
    acceptance: 'Acceptance checks',
    schedule: 'Implementation milestones',
    payment: 'Payment schedule',
    support: 'Support and maintenance',
  };
  const defaults = {
    solution: b.inputs.target,
    ...b.fields,
    schedule: b.result.estimate.startsWith('KES') ? b.result.estimate.split(' · ')[1] : '',
    support: b.result.amount
      ? '30 days of bug fixes after launch. First-year hosting, DNS and SSL included. Domain and business email are separate.'
      : '',
  };
  edit(
    d,
    'proposal',
    'Draft proposal',
    input('amount', 'Total fee (KES)', b.result.amount, 'number', true) +
      input('valid', 'Valid through', '', 'date', true) +
      input('reason', 'Private reason for custom pricing or override') +
      Object.entries(labels)
        .map(([k, l]) => input(k, l, prior?.[k] || defaults[k], 'area', true))
        .join('') +
      '<small class="full">Check every field for client suitability. A new version requires fresh approval.</small>',
    'Save draft',
  );
}
function docs(d) {
  const b = d.briefs.at(-1),
    p = d.proposals.at(-1);
  const action = (type, label, fields = '') =>
    btn(
      label,
      () =>
        edit(
          d,
          type,
          label,
          fields || '<p class="full">Confirm you reviewed the current proposal and its terms.</p>',
          label,
        ),
      'primary',
    );
  const expired = p && p.valid < today() && ['Draft', 'Approved', 'Sent'].includes(p.status);
  return section(
    'Briefs and proposals',
    '<div class="actions">' +
      (!d.project
        ? btn(b ? 'Revise brief' : 'Create brief', () => brief(d), 'primary') +
          (b ? btn('Prepare proposal', () => proposal(d, b)) : '')
        : '') +
      '</div>' +
      [...d.briefs]
        .reverse()
        .map((x) =>
          row(
            btn(
              'Brief ' + x.revision + ' · ' + x.result.title,
              () => showDoc('Internal brief', briefText(d, x)),
              'link',
            ),
            x.day,
          ),
        )
        .join('') +
      (b?.revision > 1
        ? btn('Compare last two briefs', () =>
            showDoc(
              'Before and after',
              [d.briefs.at(-2), b].map((v) => briefText(d, v)).join('\n\n────────────\n\n'),
            ),
          )
        : '') +
      [...d.proposals]
        .reverse()
        .map((x) =>
          row(
            btn(
              'Proposal ' + x.revision + ' · ' + kes(x.amount),
              () => showDoc('Client preview', proposalText(d, x)),
              'link',
            ),
            pill(x === p && expired ? 'Expired' : x.status),
          ),
        )
        .join('') +
      (expired
        ? ''
        : p?.status === 'Draft'
          ? action('approve', 'Approve proposal')
          : p?.status === 'Approved'
            ? action('sent', 'Record external delivery', input('due', 'Follow-up date', '', 'date', true))
            : p?.status === 'Sent'
              ? action('accept', 'Record acceptance', acceptance())
              : ''),
  );
}
function acceptance() {
  return (
    input('evidence', 'Acceptance evidence reference', '', 'text', true) +
    input('due', 'Project due', '', 'date', true)
  );
}
function delivery(d) {
  const p = d.project;
  if (!p) return '';
  const completed = p.steps.filter((s) => s.done).length;
  return section(
    'Delivery · ' + completed + '/' + p.steps.length,
    btn('Build starter', () => starter(d)) +
      `<small>${kes(p.amount)} agreed · Due ${p.due} · ${kes(sum(p.expenses, (x) => x.amount))} expenses</small><progress class="track" max="8" value="${completed}"></progress>` +
      p.steps
        .map((s, index) =>
          row(
            esc(s.label) +
              '<small>' +
              esc([s.assigned, s.due, s.blocker].filter(Boolean).join(' · ')) +
              '</small>',
            p.completed
              ? pill('Done', 'good')
              : btn(s.done ? 'Done' : 'Update', () =>
                  edit(
                    d,
                    'milestone',
                    s.label,
                    input('assigned', 'Assigned to', s.assigned) +
                      input('due', 'Due', s.due, 'date') +
                      input('blocker', 'Blocker', s.blocker) +
                      input('done', 'Completed', s.done, 'check'),
                    'Save',
                    { index },
                  ),
                ),
          ),
        )
        .join('') +
      [...p.changes, ...p.expenses].map((x) => row(esc(x.text), x.amount ? kes(x.amount) : x.day)).join('') +
      '<div class="actions">' +
      btn('Add expense', () =>
        edit(
          d,
          'expense',
          'Record expense',
          input('text', 'Description') + input('amount', 'KES', '', 'number'),
        ),
      ) +
      btn('Log change', () =>
        edit(d, 'change', 'Record change', input('text', 'Change and approval reference', '', 'area')),
      ) +
      (p.completed
        ? pill('Handed over ' + p.completed, 'good')
        : btn('Complete project', () =>
            edit(
              d,
              'complete',
              'Handover',
              input('handover', 'Handover notes', '', 'area') +
                input('evidence', 'Client acceptance') +
                input('due', 'Support review', '', 'date'),
            ),
          )) +
      '</div>',
  );
}
function invoiceRow(d, i) {
  const balance = i.amount - paid(i);
  return row(
    link(d) + `<small>${esc(i.number)} · ${kes(i.amount)} · Due ${i.due}</small>`,
    pill(balance ? kes(balance) + ' due' : 'Paid', balance ? (i.due < today() ? 'warn' : '') : 'good'),
  );
}
function billing(d) {
  if (!d.project) return '';
  return section(
    'Internal invoices',
    '<p class="muted">Manual records only. No payments are processed. These are not tax invoices.</p>' +
      btn('New invoice', () =>
        edit(
          d,
          'invoice',
          'Record invoice',
          input('number', 'Invoice number') +
            input(
              'amount',
              'Amount (KES)',
              (d.project.amount - sum(d.invoices, (i) => i.amount)) / 100,
              'number',
            ) +
            input('due', 'Due date', '', 'date'),
        ),
      ) +
      d.invoices
        .map(
          (i) =>
            invoiceRow(d, i) +
            (i.amount > paid(i)
              ? btn('Record payment', () =>
                  edit(
                    d,
                    'payment',
                    'Payment for ' + i.number,
                    input('amount', 'Amount (KES)', '', 'number') + input('reference', 'Receipt reference'),
                    'Save',
                    { invoice: i.id },
                  ),
                )
              : '') +
            i.payments
              .map((p) =>
                row(
                  esc(p.reference) + ' · ' + kes(p.amount),
                  p.reversed
                    ? pill('Reversed ' + p.reversed)
                    : btn('Reverse', () =>
                        edit(d, 'reverse', 'Reverse payment', input('reason', 'Reason'), 'Confirm reversal', {
                          invoice: i.id,
                          payment: p.id,
                        }),
                      ),
                ),
              )
              .join(''),
        )
        .join(''),
  );
}
function detail(d) {
  const c = state.accounts.find((c) => c.id === d.account);
  const actions = `<div class="actions">${pill(d.stage)}${pill(services[d.service])}${
    !d.project
      ? btn('Change stage', () =>
          edit(
            d,
            'stage',
            'Update opportunity',
            input(
              'stage',
              'Stage',
              d.stage,
              stages.filter((s) => !['Proposal sent', 'Won'].includes(s)),
            ) +
              input('forecast', 'Forecast (KES)', d.forecast ? d.forecast / 100 : '', 'number') +
              input('reason', 'Loss, hold or reopening reason') +
              input('next', 'Next action if none scheduled') +
              input('due', 'Action or hold review date', '', 'date'),
          ),
        ) +
        btn('External win', () =>
          edit(
            d,
            'manual',
            'Record externally agreed work',
            acceptance() + input('amount', 'Agreed KES', '', 'number'),
          ),
        )
      : ''
  }
 ${btn(d.archived ? 'Restore' : 'Archive', () => edit(d, 'archive', 'Change archive status', '<small>History and financial records will remain available.</small>'))}</div>`;
  return `<div class="columns"><div>${
    section(
      'Opportunity',
      actions +
        '<pre>' +
        esc(d.need) +
        '</pre><small>' +
        esc(
          [d.source, d.context, d.deadline, d.budget && 'Budget KES ' + d.budget].filter(Boolean).join(' · '),
        ) +
        '</small>',
    ) +
    docs(d) +
    delivery(d) +
    billing(d)
  }</div><div>${
    section(
      'Next actions',
      btn('Add task', () =>
        edit(d, 'task', 'Follow-up', input('label', 'Action') + input('due', 'Due', '', 'date')),
      ) +
        d.tasks
          .map((t) => row(esc(t.label), t.done ? pill('Done', 'good') : dueLabel(t.due) + taskBtn(d, t)))
          .join(''),
    ) +
    section(
      'Contacts',
      contacts(c) + btn('Add contact', () => edit(d, 'contact', 'New contact', contactFields({}))),
    ) +
    section(
      'Private notes',
      btn('Add note', () => edit(d, 'note', 'Add note', input('text', 'Note', '', 'area', true))) +
        d.notes.map((n) => row(esc(n.text), n.at)).join(''),
    ) +
    section(
      'History',
      state.events
        .filter((e) => e.deal === d.id)
        .map((e) => row(esc(e.action + ' · ' + e.stage), e.at.slice(0, 10)))
        .join(''),
    )
  }</div></div>`;
}
function finance() {
  const inPeriod = (s) => s && s.startsWith(period);
  const invoices = state.deals.flatMap((d) => d.invoices.map((i) => ({ d, i })));
  const totals = financeSummary(state.deals, period);

  const billed = totals.billings;
  const collected = totals.collections;
  const outstanding = sum(invoices, ({ i }) => i.amount - paid(i));
  const list = invoices.filter(({ i }) =>
    filter === 'Open'
      ? paid(i) < i.amount
      : filter === 'Overdue'
        ? paid(i) < i.amount && i.due < today()
        : inPeriod(i.day),
  );
  const csv = () => {
    const cell = (s) =>
      '"' +
      String(s)
        .replace(/^([\s]*[=+@-])/, "'$1")
        .replaceAll('"', '""') +
      '"';
    download(
      'invoices.csv',
      [
        ['Client', 'Number', 'Issued', 'Due', 'KES', 'Paid', 'Outstanding'],
        ...list.map(({ d, i }) => [
          d.client,
          i.number,
          i.day,
          i.due,
          i.amount / 100,
          paid(i) / 100,
          (i.amount - paid(i)) / 100,
        ]),
      ]
        .map((r) => r.map(cell).join(','))
        .join('\r\n'),
    );
  };
  return `<div class="filters"><label>Reporting month · blank for all time<input type="month" id="period" value="${period}"></label></div><div class="metrics">${
    metric('Bookings', kes(totals.bookings), totals.wins + ' deals won', () => go('Projects')) +
    metric('Billings', kes(billed), 'Issued in period', () => go('Finance')) +
    metric('Collected', kes(collected), 'After reversals', () => go('Finance')) +
    metric('Win rate', totals.closed ? totals.winRate + '%' : 'No data', totals.closed + ' closed', () =>
      go('Pipeline'),
    )
  }</div>
 <p>Recorded expenses · ${kes(totals.expenses)} &nbsp; / &nbsp; Collections less expenses · ${kes(collected - totals.expenses)}</p>
 <div class="actions">${btn('Issued in period', () => go('Finance')) + btn('All open · ' + kes(outstanding), () => go('Finance', '', 'Open')) + btn('All overdue', () => go('Finance', '', 'Overdue')) + btn('Export CSV', csv)}</div><br>
 ${section(filter ? filter + ' · all dates' : 'Invoices issued in period', list.map(({ d, i }) => invoiceRow(d, i)).join(''))}`;
}
function modelChoice(fields) {
  const provider = state.connections.ai;
  return provider === 'Local rules'
    ? ''
    : input(
        'useModel',
        'Send ' + fields + ' to ' + provider + ' for this request. Leave unchecked to work offline.',
        '',
        'check',
      );
}
function starter(d) {
  modal(
    'Draft a landing page',
    input('title', 'Public title', '', 'text', true) +
      input('topic', 'Public description only', '', 'area', true) +
      modelChoice('title and description'),
    async (data) => {
      const draft = await api('build-project', { ...data, deal: d.id });
      close();
      showDoc('Internal project plan · ' + draft.provider, draft.plan);
      dialog.querySelector('footer').insertAdjacentHTML(
        'afterbegin',
        btn('Download draft page', () => download('landing-draft.html', draft.html), 'primary'),
      );
    },
    'Create draft',
  );
}
function orion() {
  const c = state.connections,
    s = state.summary;
  const status = (enabled) => (enabled ? 'Configured · unverified' : 'Off');
  const ask = () =>
    modal(
      'Ask about the studio',
      input('question', 'Ask about leads, tasks, projects or money', '', 'area', true) +
        modelChoice('your question and studio totals'),
      async (data) => {
        const result = await api('ask', data);
        close();
        showDoc('Studio answer · ' + result.provider, result.text);
      },
      'Ask',
    );
  const lookup = () =>
    modal(
      'Look up existing M-Pesa checkout',
      input('checkout', 'CheckoutRequestID', '', 'text', true),
      async (data) => {
        const result = await api('check-mpesa', data);
        close();
        showDoc(
          'Daraja · ' + result.mode,
          result.checkout +
            ' · ' +
            result.status +
            '\n' +
            result.checked +
            '\nVerify receipt and amount separately. No balance changed.',
        );
      },
      'Check status',
    );
  return (
    section(
      'Daily brief · ' + s.day,
      row('Open opportunities · ' + s.openDeals, kes(s.pipeline * 100)) +
        row('Tasks due today · ' + s.dueToday, s.overdueTasks + ' overdue') +
        row('Active projects · ' + s.inDelivery, s.lateProjects + ' late') +
        row('Collected this month', kes(s.monthCollected * 100)) +
        row('Outstanding', kes(s.outstanding * 100)) +
        row('Overdue balance', kes(s.overdueBalance * 100)) +
        '<div class="actions">' +
        btn('Ask the studio', ask, 'primary') +
        btn('Download totals', () => download('orion-' + s.day + '.json', JSON.stringify(s, null, 2))) +
        btn('Refresh totals', async () => {
          state = await api('state');
          render();
        }) +
        '</div>',
    ) +
    section(
      'Connections',
      row('Assistant', c.ai) +
        row('Orion read access', status(c.orion)) +
        row('WhatsApp text capture', status(c.whatsapp)) +
        row('M-Pesa status lookup', c.mpesa) +
        row('Merchant receipts', status(c.settlement)) +
        (c.mpesa === 'off' ? '' : btn('Look up checkout', lookup)) +
        '<p>Configuration does not confirm connectivity. Refresh totals after new activity. No messages are sent.</p>',
    )
  );
}

function render() {
  actions = [];
  const d = state.deals.find((d) => d.id === current);
  $('nav').innerHTML = Object.entries(paths)
    .map(
      ([name, path]) =>
        `<button data-id="${click(() => go(name))}" class="${view === name ? 'selected' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="${path}"/></svg>${name}</button>`,
    )
    .join('');
  $('#user').innerHTML =
    '<small>Owner · Local studio</small>' +
    btn('Sign out', async () => {
      await api('logout', {});
      location.reload();
    });
  const heading = view === 'Deal' ? d.client : view === 'Today' ? 'Today' : view;
  const nav =
    view === 'Deal'
      ? btn('Draft follow-up', () => showDoc('Private draft · review before sending', suggestions(d).copy)) +
        btn('All opportunities', () => go('Pipeline'))
      : btn('Import enquiry', importLead) + btn('+ Add lead', () => newLead(), 'primary');
  main.innerHTML =
    `<header><div><div class="eyebrow">Studio CRM · ${today()} · Nairobi</div><h1>${esc(heading)}</h1></div><div class="actions">${nav}</div></header>` +
    {
      Today: home,
      Deal: () => detail(d),
      Clients: clientList,
      Pipeline: pipeline,
      Finance: finance,
      Projects: () =>
        section(
          'Projects',
          state.deals
            .filter((x) => x.project && (!filter || (!x.project.completed && !x.archived)))
            .map((x) =>
              row(
                link(x) + '<small>Due ' + x.project.due + ' · ' + kes(x.project.amount) + '</small>',
                pill(
                  x.project.completed
                    ? 'Completed'
                    : x.project.steps.filter((s) => s.done).length + '/8 milestones',
                ),
              ),
            )
            .join(''),
        ),
      Proposals: () =>
        section(
          'Briefs and proposals',
          state.deals
            .filter((x) => x.briefs.length)
            .map((x) => row(link(x), pill(x.proposals.at(-1)?.status || 'Brief ready')))
            .join(''),
        ),
      Orion: orion,
      Settings: () =>
        section(
          'Studio settings',
          '<p>NeuroNest · Owner access · KES · Africa/Nairobi</p><p>See Orion for connection settings. Local session expires in eight hours.</p>',
        ) +
        section(
          'Website estimates',
          'Foundation · KES 35,000<br>Business · KES 65,000<br>Trade · KES 95,000',
        ) +
        section(
          'Local data',
          'Use npm run crm:backup on the host. Protect backup files and verify a scratch restore. See docs/crm/README.md for recovery.',
        ),
    }[view]();
  if (view === 'Pipeline') {
    drawPipeline();
    $('.filters').oninput = drawPipeline;
  }
  if (view === 'Finance')
    $('#period').onchange = (e) => {
      period = e.target.value;
      go('Finance');
    };
}
async function start() {
  try {
    state = await api('state');
    render();
  } catch (e) {
    main.innerHTML = `<section class="login"><div class="eyebrow">Private studio</div><h1>Owner sign-in</h1><p>Use the password from local setup.</p><form><label>Password<input type="password" name="password" required autocomplete="current-password"></label><p class="error" role="alert"></p><button class="primary">Sign in</button></form></section>`;
    $('.login form').onsubmit = async (event) => {
      event.preventDefault();
      try {
        await api('login', { password: event.target.elements.password.value });
        state = await api('state');
        render();
      } catch (error) {
        fail(error);
      }
    };
  }
}
start();
