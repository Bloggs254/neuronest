// Output contract for the studio assistant. No permissions to mutate data or send messages.
export function suggestions(d) {
  const first = d.tasks.filter((t) => !t.done).sort((a, b) => a.due.localeCompare(b.due))[0];
  const pending = d.proposals.at(-1)?.status === 'Sent';
  const prompt = pending
    ? 'Have you had a chance to review the proposal? I can clarify the scope or payment schedule.'
    : d.project
      ? 'Could we check delivery progress and agree the next milestone?'
      : 'Could we arrange a short call to confirm your priorities, timing and budget?';
  return {
    source: 'Local template',
    priority: first?.label || 'Set a next action',
    copy: 'Hello ' + d.client + ',\n\n' + prompt + '\n\nNeuroNest',
  };
}
export function financeSummary(deals, period) {
  const inside = (date) => Boolean(date && date.startsWith(period));
  const sum = (rows, get) => rows.reduce((n, row) => n + get(row), 0);
  const closed = deals.filter((d) => inside(d.closed)),
    won = closed.filter((d) => d.project);
  const invoices = deals.flatMap((d) => d.invoices);
  const paid = invoices.flatMap((i) => i.payments);
  const expenses = deals.flatMap((d) => d.project?.expenses || []);
  return {
    wins: won.length,
    closed: closed.length,
    winRate: closed.length ? Math.round((100 * won.length) / closed.length) : null,
    bookings: sum(won, (d) => d.project.amount),
    billings: sum(invoices, (i) => (inside(i.day) ? i.amount : 0)),
    collections: sum(paid, (p) => (inside(p.day) ? p.amount : 0) - (inside(p.reversed) ? p.amount : 0)),
    expenses: sum(expenses, (x) => (inside(x.day) ? x.amount : 0)),
  };
}
