import { check, paid, str, today } from './domain.mjs';
import { financeSummary } from '../../private/crm/insights.js';

export function configured(env) {
  const has = (...keys) => keys.every((k) => typeof env[k] === 'string' && env[k].trim());
  return {
    ai:
      env.NN_AI === 'openai' && has('NN_OPENAI_KEY', 'NN_MODEL')
        ? 'OpenAI'
        : env.NN_AI === 'ollama' && has('NN_MODEL')
          ? 'Ollama'
          : 'Local rules',
    orion: (env.NN_ORION_TOKEN?.trim().length ?? 0) >= 32,
    settlement: env.NN_SETTLEMENT_SECRET?.trim().length >= 32 && has('NN_SETTLEMENT_MERCHANT'),
    whatsapp: env.NN_WA_CAPTURE === '1' && has('NN_WA_PHONE_ID', 'NN_WA_SECRET', 'NN_WA_VERIFY'),
    mpesa:
      ['sandbox', 'production'].includes(env.NN_DARAJA) &&
      has('NN_MPESA_KEY', 'NN_MPESA_SECRET', 'NN_MPESA_SHORTCODE', 'NN_MPESA_PASSKEY')
        ? env.NN_DARAJA
        : 'off',
  };
}

// Only allowlisted aggregates cross the Orion or AI boundary.
export function summary({ deals }, day = today()) {
  const open = deals.filter((d) => !d.archived && !['Lost', 'On hold', 'Won'].includes(d.stage));
  const invoices = deals.flatMap((d) => d.invoices);
  const tasks = deals
    .filter((d) => !d.archived)
    .flatMap((d) => d.tasks)
    .filter((t) => !t.done);
  const projects = deals.filter((d) => d.project && !d.archived && !d.project.completed);
  const month = day.slice(0, 7);
  const totals = financeSummary(deals, month);
  const kes = (n) => n / 100;
  return {
    day,
    month,
    currency: 'KES',
    openDeals: open.length,
    unpriced: open.filter((d) => !d.forecast).length,
    pipeline: kes(open.reduce((n, d) => n + (d.forecast || 0), 0)),
    proposalsAwaitingReply: open.filter((d) => d.proposals.at(-1)?.status === 'Sent').length,
    dueToday: tasks.filter((t) => t.due === day).length,
    overdueTasks: tasks.filter((t) => t.due < day).length,
    inDelivery: projects.length,
    lateProjects: projects.filter((d) => d.project.due < day).length,
    outstanding: kes(invoices.reduce((n, i) => n + i.amount - paid(i), 0)),
    overdueBalance: kes(invoices.filter((i) => i.due < day).reduce((n, i) => n + i.amount - paid(i), 0)),
    monthCollected: kes(totals.collections),
    monthBooked: kes(totals.bookings),
    monthExpenses: kes(totals.expenses),
  };
}
const money = (n) => 'KES ' + n.toLocaleString('en-KE', { maximumFractionDigits: 2 });
export function localAnswer(s, q = '') {
  const lines = [
    [
      /cash|paid|collect|earn|month|sales|expense|mapato|mauzo/i,
      s.month +
        ' · Collected ' +
        money(s.monthCollected) +
        ', booked ' +
        money(s.monthBooked) +
        ', expenses ' +
        money(s.monthExpenses) +
        '.',
    ],
    [
      /debt|invoice|due|owing|owes|balance|unpaid|outstanding|deni|madeni/i,
      money(s.outstanding) + ' outstanding across all invoices. ' + money(s.overdueBalance) + ' is overdue.',
    ],
    [
      /lead|deal|pipeline|opportunit|proposal|client/i,
      s.openDeals +
        ' open opportunities worth ' +
        money(s.pipeline) +
        ' with ' +
        s.unpriced +
        ' unpriced. ' +
        s.proposalsAwaitingReply +
        ' proposals await replies.',
    ],
    [
      /task|priorit|action|follow|due|kazi/i,
      s.dueToday + ' actions due today and ' + s.overdueTasks + ' overdue.',
    ],
    [
      /project|delivery|late|milestone|miradi/i,
      s.inDelivery + ' active projects, ' + s.lateProjects + ' past their due date.',
    ],
  ];
  const match = lines.filter(([re]) => re.test(q));
  return (match.length ? match : lines).map(([, text]) => text).join('\n\n');
}
export async function generate(env, prompt, input, request = fetch) {
  const provider = configured(env).ai;
  check(provider !== 'Local rules', 'Model connection disabled.', 503);
  const remote = provider === 'OpenAI';
  const response = await request(
    remote ? 'https://api.openai.com/v1/responses' : 'http://127.0.0.1:11434/api/generate',
    {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'application/json',
        ...(remote ? { Authorization: 'Bearer ' + env.NN_OPENAI_KEY } : {}),
      },
      body: JSON.stringify(
        remote
          ? {
              model: env.NN_MODEL,
              instructions: prompt,
              input: JSON.stringify(input),
              store: false,
              max_output_tokens: 1200,
            }
          : { model: env.NN_MODEL, system: prompt, prompt: JSON.stringify(input), stream: false },
      ),
    },
  );
  check(response.ok, 'Model unavailable. Use the local option.', 502);
  const json = await response.json();
  const value = remote
    ? json.output?.flatMap((item) => item.content ?? []).find((c) => c.type === 'output_text')?.text
    : json.response;
  return str(value, true, 9000);
}
export async function answer(state, data, env, request) {
  const q = str(data.question, true, 600),
    s = summary(state);
  if (!data.useModel) return { provider: 'Local rules', text: localAnswer(s, q) };
  const text = await generate(
    env,
    'You are a read-only studio analyst. Answer the question in its language using only these aggregates. All monetary values are KES. State missing evidence. Never claim actions were taken. Suggest one specific next step.',
    { question: q, summary: s },
    request,
  );
  return { provider: configured(env).ai, text, figures: s };
}
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export async function buildProject(state, data, env, request) {
  const deal = state.deals.find((d) => d.id === data.deal);
  check(deal?.project && deal.stage === 'Won', 'Select an accepted project first.');
  const proposal = deal.proposals.find((p) => p.revision === deal.project.proposal);
  const fields = proposal?.fields || {};
  const title = str(data.title, true, 100);
  const topic = str(data.topic, true, 800);
  let result = {
    headline: title,
    summary: topic,
    steps: ['Discovery', 'Implementation', 'Review'],
    cta: 'Discuss the next step',
  };
  if (data.useModel) {
    const raw = await generate(
      env,
      'Write concise landing page copy using only the supplied public subject. No invented facts, contact details, pricing or claims. Return JSON only with headline, summary, steps (exactly three short strings), and cta. No markup.',
      { title, topic },
      request,
    );
    try {
      result = JSON.parse(raw);
    } catch {
      check(false, 'Model returned invalid copy. Try the local builder.', 502);
    }
  }
  check(result && Array.isArray(result.steps) && result.steps.length === 3, 'Expected three sections.');
  const clean = (v) => escape(str(v, true, 900));
  const steps = result.steps
    .map((s, i) => '<article><b>0' + (i + 1) + '</b><h2>' + clean(s) + '</h2></article>')
    .join('');
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><title>${clean(title)} · Draft</title>
<style>*{box-sizing:border-box}body{margin:auto;max-width:1060px;background:#f7f7fb;font:18px/1.5 system-ui;color:#12102b;padding:6vw;overflow-wrap:anywhere}main{background:#12102b;color:white;padding:6vw;border-radius:22px}h1{font-size:clamp(38px,6vw,72px);line-height:1.1;letter-spacing:-.04em}a,b{color:#ffb020}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:16px;margin-top:20px}article{background:white;border-radius:15px;padding:24px}h2{font-size:22px}small{display:block;margin-bottom:24px}</style>
<small>Design draft · ${clean(title)}</small><main><h1>${clean(result.headline)}</h1><p>${clean(result.summary)}</p><a href="#steps">${clean(result.cta)}</a></main><section id="steps">${steps}</section></html>`;
  const plan = [
    ['Agreed solution', fields.solution],
    ['Scope', fields.deliverables],
    ['Dependencies', fields.dependencies],
    ['Exclusions', fields.exclusions],
    ['Acceptance test', fields.acceptance],
    ['Milestones', deal.project.steps.map((s) => '- [' + (s.done ? 'x' : ' ') + '] ' + s.label).join('\n')],
  ];
  return {
    provider: data.useModel ? configured(env).ai : 'Local template',
    html,
    plan: plan.map(([name, v]) => '## ' + name + '\n' + (v || 'Confirm with owner')).join('\n\n'),
  };
}
