import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');

function pages(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...pages(full));
    else if (entry.endsWith('.html')) out.push(relative(dist, full).split('\\').join('/'));
  }
  return out;
}

test('unversioned assets are revalidated, never cached as immutable', () => {
  const headers = readFileSync(join(dist, '_headers'), 'utf8');
  const directives = headers.split(String.fromCharCode(10)).filter((l) => l.trim().startsWith('Cache-Control:'));
  assert.ok(directives.length > 0, 'cache rules exist');
  for (const d of directives) {
    assert.ok(!/immutable/i.test(d), `no rule may cache an unhashed URL as immutable: ${d.trim()}`);
    assert.ok(/max-age=0, must-revalidate/.test(d), `every unhashed asset rule must revalidate: ${d.trim()}`);
  }
  const assets = headers.slice(headers.indexOf('/assets/*'));
  assert.ok(assets.includes('max-age=0, must-revalidate'), '/assets/* must revalidate');
  assert.ok(assets.includes('/fonts/*'), 'fonts are covered too');
  assert.ok(!headers.includes('Hashed, immutable'), 'the old comment claimed hashing that never existed');
});

test('the headers source and the built copy agree', () => {
  const src = readFileSync(join(root, 'config', 'deploy', 'headers.txt'), 'utf8');
  const out = readFileSync(join(dist, '_headers'), 'utf8');
  assert.equal(src, out, 'dist/_headers is copied from config/deploy/headers.txt by deploy-config');
});

test('every page requests its stylesheets and scripts with a version marker', () => {
  const offenders = [];
  for (const page of pages(dist)) {
    const html = readFileSync(join(dist, page), 'utf8');
    for (const m of html.matchAll(/(?:href|src)="((?:\.\.\/)*assets\/(?:css|js)\/[^"]+)"/g)) {
      if (!m[1].includes('?v=')) offenders.push(`${page}: ${m[1]}`);
    }
  }
  assert.deepEqual(offenders, [], `unversioned assets would stay stuck behind an old immutable cache: ${offenders.join(', ')}`);
});

test('the version marker is one value, so a returning visitor fetches every changed asset', () => {
  const versions = new Set();
  for (const page of pages(dist)) {
    const html = readFileSync(join(dist, page), 'utf8');
    for (const m of html.matchAll(/assets\/(?:css|js)\/[^"?]+(\?v=[^"&]+)/g)) versions.add(m[1]);
  }
  assert.equal(versions.size, 1, `expected one version marker, found ${[...versions].join(', ')}`);
});

test('security headers survived the caching change', () => {
  const headers = readFileSync(join(dist, '_headers'), 'utf8');
  for (const name of ['strict-transport-security', 'x-content-type-options', 'x-frame-options',
                      'referrer-policy', 'permissions-policy', 'content-security-policy']) {
    assert.ok(headers.toLowerCase().includes(name), `missing ${name}`);
  }
});
