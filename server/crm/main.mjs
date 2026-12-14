import http from 'node:http';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join, relative, isAbsolute, sep } from 'node:path';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { open, hash } from './store.mjs';
import { check, today, mapLead } from './domain.mjs';
import { restoreToScratch, inspectSqlite } from '../../local/backup-core.mjs';
import { integrations, queryCheckout } from './channels.mjs';
import { configured, answer, buildProject, summary } from './operations.mjs';
process.umask(0o077);
const env = process.env.NN_DISPOSABLE === '1' ? {} : process.env;
const cmd = process.argv[2] || 'serve';
const dir = resolve(process.env.NN_CRM_HOME || join(homedir(), '.neuronest-crm'));
const location = relative(process.cwd(), dir);
check(
  isAbsolute(location) || location === '..' || location.startsWith('..' + sep),
  'Choose a private folder outside the repository.',
);
mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = join(dir, 'crm.sqlite');
const tables = ['accounts', 'deals', 'events', 'numbers', 'owner'];
if (cmd === 'restore') {
  const src = resolve(process.argv[3]);
  const destinationDb = join(dir, 'scratch-' + randomUUID() + '.sqlite');
  await restoreToScratch({
    backupDb: src,
    manifestFile: src + '.json',
    destinationDb,
    requiredTables: tables,
  });
  const restored = open(destinationDb);
  restored.db.exec('DELETE FROM sessions');
  check(!restored.db.prepare('PRAGMA foreign_key_check').get());
  const original = JSON.parse(readFileSync(src + '.json', 'utf8'));
  check(
    original.records === hash(JSON.stringify(restored.state())),
    'Business records differ from backup manifest.',
  );
  console.log('Verified scratch database', destinationDb);
  restored.db.close();
  process.exit();
}
const store = open(file);
const hosted = env.NN_CRM_ORIGIN;
if (hosted !== undefined) {
  check(hosted === 'https://crm.neuronest.co.ke', 'Unsupported private CRM origin.');
}
const cookieName = hosted ? '__Host-neuronest' : 'nn' + (process.env.CRM_PORT || '4191');
const cookieFlags = 'HttpOnly; SameSite=Strict; ' + (hosted ? 'Secure; Path=/' : 'Path=/api');
if (cmd === 'backup') {
  const dest = join(dir, 'snapshot-' + Date.now() + '.sqlite');
  store.db.prepare('VACUUM INTO ?').run(dest);
  // Hash the snapshot itself so concurrent activity cannot invalidate its manifest.
  const snapshot = open(dest);
  const records = hash(JSON.stringify(snapshot.state()));
  snapshot.db.close();
  const manifest = {
    version: 1,
    records,
    databaseSHA256: hash(readFileSync(dest)),
    counts: await inspectSqlite(dest, tables),
  };
  writeFileSync(dest + '.json', JSON.stringify(manifest));
  console.log(dest);
} else if (cmd === 'seed') {
  check(
    dir.endsWith('-sample') && !store.state().deals.length,
    'Use an empty dedicated NN_CRM_HOME ending in -sample.',
  );
  for (const [client, service, need, budget, forecast, next] of [
    [
      'Acacia Repairs · Sample',
      'web',
      'Customers need a quote without calling.',
      '60000',
      '65000',
      'Confirm page list',
    ],
    ['Kijani Books', 'system', 'Track stock across two branches.', '', '', 'Map stock adjustments'],
    ['Rift Studio', 'assistant', 'Route repeated questions to staff.', '', '', 'Collect approved answers'],
    [
      'Maua Florals',
      'web',
      'Display a catalogue for event planners.',
      '100000',
      '95000',
      'Review product photos',
    ],
  ]) {
    store.mutate({
      key: randomUUID(),
      type: 'lead',
      client,
      service,
      need,
      budget,
      forecast,
      next,
      due: today(),
      source: 'Fictional example',
      pages: '6',
      items: client.startsWith('Maua') ? '25' : '0',
      form: client.startsWith('Acacia'),
    });
  }
} else if (cmd === 'reset' || cmd === 'setup') {
  check(cmd === 'reset' || !store.hasOwner(), 'Owner already configured.');
  console.log('Save this private owner password now', store.reset());
} else if (cmd === 'serve') {
  if (!store.hasOwner()) throw Error('Run npm run crm:setup first.');
  const files = {
    '/': 'private/crm/index.html',
    '/app.js': 'private/crm/app.js',
    '/style.css': 'private/crm/style.css',
    '/insights.js': 'private/crm/insights.js',
    '/scope.js': 'local/brief/scope.mjs',
    '/mark.svg': 'dist/assets/brand/neuronest-icon-dark.svg',
    '/brand.css': 'dist/assets/css/brand.css',
  };
  for (const font of ['inter-latin', 'plus-jakarta-sans-latin'])
    files['/fonts/' + font + '.woff2'] = 'dist/assets/fonts/' + font + '.woff2';
  const types = {
    html: 'text/html',
    js: 'text/javascript',
    mjs: 'text/javascript',
    css: 'text/css',
    woff2: 'font/woff2',
    svg: 'image/svg+xml',
  };
  let failures = [];
  const server = http.createServer(async (req, res) => {
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const host = '127.0.0.1:' + server.address().port;
      check(req.headers.host === host, 'Use the local CRM address.', 403);
      if (await integrations(req, res, store, env, send)) return;
      const url = req.url;
      if (req.method === 'GET' && Object.hasOwn(files, url)) {
        const f = files[url];
        res.setHeader('Content-Type', types[f.split('.').at(-1)]);
        return res.end(readFileSync(f));
      }
      const token =
        req.headers.cookie
          ?.split('; ')
          .find((c) => c.startsWith(cookieName + '='))
          ?.slice(cookieName.length + 1) || '';
      if (req.method === 'GET' && url === '/api/state') {
        check(store.valid(token), 'Sign in first.', 401);
        const snapshot = store.state();
        return send(200, { ...snapshot, connections: configured(env), summary: summary(snapshot) });
      }
      check(
        req.method === 'POST' &&
          req.headers.origin === (hosted || 'http://' + host) &&
          req.headers['content-type'] === 'application/json',
        'Invalid request.',
        403,
      );
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        check(raw.length <= 64000, 'Too large.', 413);
      }
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        check(false);
      }
      if (url === '/api/login') {
        failures = failures.filter((t) => Date.now() - t < 60000);
        check(failures.length < 8, 'Wait a minute and retry.', 429);
        failures.push(Date.now());
        const fresh = store.login(data.password);
        failures = [];
        store.logout(token);
        res.setHeader('Set-Cookie', cookieName + '=' + fresh + '; ' + cookieFlags + '; Max-Age=28800');
        return send(200, {});
      }
      check(store.valid(token), 'Session expired. Sign in again.', 401);
      if (url === '/api/logout') {
        store.logout(token);
        res.setHeader('Set-Cookie', cookieName + '=; ' + cookieFlags + '; Max-Age=0');
        return send(200, {});
      }
      if (url === '/api/ask') return send(200, await answer(store.state(), data, env));
      if (url === '/api/build-project') return send(200, await buildProject(store.state(), data, env));
      if (url === '/api/check-mpesa') return send(200, await queryCheckout(env, data.checkout));
      if (url === '/api/preview') return send(200, mapLead(data));
      check(url === '/api/change', 'Unknown route', 404);
      return send(200, { id: store.mutate(data) });
    } catch (e) {
      send(e.status || 500, { error: e.status ? e.message : 'Unable to complete request.' });
    }
  });
  server.listen(Number(process.env.CRM_PORT || 4191), '127.0.0.1', () =>
    console.log('http://127.0.0.1:' + server.address().port),
  );
} else if (cmd !== 'migrate') throw Error('Unknown CRM operation');
