import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('hosted owner sign-in requires the exact origin and a secure host-only session', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nn-hosted-'));
  const origin = 'https://crm.neuronest.co.ke';
  const env = { NN_CRM_HOME: dir, NN_CRM_ORIGIN: origin, CRM_PORT: '0' };
  const args = ['server/crm/main.mjs'];
  const password = execFileSync(process.execPath, [...args, 'setup'], { env, encoding: 'utf8' })
    .trim()
    .split(' ')
    .at(-1);
  const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(async () => {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    rmSync(dir, { recursive: true, force: true });
  });
  const base = (await once(child.stdout, 'data'))[0].toString().trim();
  const login = (site) =>
    fetch(base + '/api/login', {
      method: 'POST',
      headers: { origin: site, 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });
  assert.equal((await login(base)).status, 403);
  assert.equal((await login(origin + '.example.org')).status, 403);
  const res = await login(origin);
  assert.equal(res.status, 200);
  const session = res.headers.get('set-cookie');
  assert.match(session, /^__Host-neuronest=.*HttpOnly; SameSite=Strict; Secure; Path=\/;/);
  const headers = { cookie: session.split(';')[0], origin, 'content-type': 'application/json' };
  assert.equal((await fetch(base + '/api/state', { headers })).status, 200);
  const logout = await fetch(base + '/api/logout', { headers, method: 'POST', body: '{}' });
  assert.match(logout.headers.get('set-cookie'), /Secure; Path=\/; Max-Age=0/);
  assert.equal((await fetch(base + '/api/state', { headers })).status, 401);
});
