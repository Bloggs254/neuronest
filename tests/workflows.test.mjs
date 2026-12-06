// Static policy tests for the Phase 1 CI/CD workflow files.
//
// These are assertions over the workflow YAML and CODEOWNERS so that the
// deployment policy (least privilege, approval gate, pinned actions, preview
// isolation, no merge queue) cannot silently regress. They deliberately make no
// network calls and need no dependencies.
//
// The existing pages.yml (GitHub Pages fallback) is out of scope here and is
// still covered by tests/security.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const workflowsDir = resolve(root, '.github', 'workflows');

const WORKFLOW_FILES = ['ci.yml', 'deploy.yml', 'deploy-staging.yml', 'rollback.yml', 'preview.yml', 'verify-token.yml', 'staging-check.yml'];

// ---------------------------------------------------------------------------
// Minimal indentation-based YAML subset parser.
//
// Handles the YAML these workflow files use: nested maps, block lists, inline
// lists ([a, b]), quoted scalars, booleans, and literal block scalars (key: |).
// It is a structural validator, not a full YAML 1.2 parser — but it is enough to
// reject the mistakes that matter: tabs, malformed indentation, and bad entries.
// ---------------------------------------------------------------------------
function yamlParse(text) {
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const tokens = [];
  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];
    if (line.includes('\t')) throw new Error(`tab character in YAML at line ${i + 1}`);
    // strip a '#' comment when it starts the line or follows whitespace
    let cut = -1;
    for (let j = 0; j < line.length; j++) {
      if (line[j] === '#' && (j === 0 || line[j - 1] === ' ')) { cut = j; break; }
    }
    if (cut >= 0) line = line.slice(0, cut);
    line = line.replace(/ +$/, '');
    if (line.trim() === '') continue;
    let indent = 0;
    while (indent < line.length && line[indent] === ' ') indent++;
    tokens.push({ indent, text: line.slice(indent), raw: line, lineNo: i + 1 });
  }

  let pos = 0;

  function parseScalar(s) {
    s = s.trim();
    if (s === '') return null;
    if (s[0] === '[' && s[s.length - 1] === ']') {
      const inner = s.slice(1, -1).trim();
      if (inner === '') return [];
      return inner.split(',').map((x) => parseScalar(x));
    }
    if ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'")) {
      return s.slice(1, -1);
    }
    if (s === 'true' || s === 'false') return s === 'true';
    if (s === 'null' || s === '~') return null;
    if (/^-?\d+$/.test(s)) return parseInt(s, 10);
    return s;
  }

  function readBlockScalar(keyIndent) {
    const out = [];
    let base = null;
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.indent <= keyIndent) break;
      if (base === null) base = t.indent;
      out.push(t.raw.slice(Math.min(base, t.raw.length)));
      pos++;
    }
    while (out.length && out[out.length - 1].trim() === '') out.pop();
    return out.join('\n');
  }

  function setEntry(map, key, val, keyIndent) {
    if (val === '') {
      const next = tokens[pos];
      map[key] = next && next.indent > keyIndent ? parseBlock() : null;
    } else if (val === '|' || val === '|-' || val === '>' || val === '>') {
      map[key] = readBlockScalar(keyIndent);
    } else {
      map[key] = parseScalar(val);
    }
  }

  function readMap(indent) {
    const map = {};
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.indent < indent) break;
      if (t.indent !== indent) throw new Error(`bad indent at line ${t.lineNo}`);
      if (t.text === '-' || t.text.startsWith('- ')) break;
      const m = t.text.match(/^([^:]+):(.*)$/);
      if (!m) throw new Error(`bad map entry at line ${t.lineNo}: "${t.text}"`);
      pos++;
      setEntry(map, m[1].trim(), m[2].trim(), indent);
    }
    return map;
  }

  function readList(indent) {
    const arr = [];
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.indent < indent) break;
      if (t.indent !== indent) throw new Error(`bad indent at line ${t.lineNo}`);
      if (!(t.text === '-' || t.text.startsWith('- '))) break;
      pos++;
      const rest = t.text === '-' ? '' : t.text.slice(2);
      if (rest === '') {
        const next = tokens[pos];
        arr.push(next && next.indent > indent ? parseBlock() : null);
      } else if (/^[^\s:]+:/.test(rest)) {
        // inline map item: "- key: value", continuation keys at indent + 2
        const item = {};
        const entryIndent = indent + 2;
        const m = rest.match(/^([^:]+):(.*)$/);
        setEntry(item, m[1].trim(), m[2].trim(), entryIndent);
        while (pos < tokens.length) {
          const t2 = tokens[pos];
          if (t2.indent < entryIndent) break;
          if (t2.indent !== entryIndent) throw new Error(`bad indent at line ${t2.lineNo}`);
          if (t2.text === '-' || t2.text.startsWith('- ')) break;
          const m2 = t2.text.match(/^([^:]+):(.*)$/);
          if (!m2) throw new Error(`bad map entry at line ${t2.lineNo}`);
          pos++;
          setEntry(item, m2[1].trim(), m2[2].trim(), entryIndent);
        }
        arr.push(item);
      } else {
        arr.push(parseScalar(rest));
      }
    }
    return arr;
  }

  function parseBlock() {
    const t = tokens[pos];
    if (!t) return null;
    const ind = t.indent;
    if (t.text === '-' || t.text.startsWith('- ')) return readList(ind);
    return readMap(ind);
  }

  return parseBlock();
}

function loadWorkflow(name) {
  return { name, raw: readFileSync(resolve(workflowsDir, name), 'utf8') };
}

const workflows = WORKFLOW_FILES.map(loadWorkflow);
const docs = {};
for (const wf of workflows) {
  try {
    docs[wf.name] = yamlParse(wf.raw);
  } catch (err) {
    docs[wf.name] = null;
    docs[wf.name + ':error'] = err;
  }
}

const job = (name, jobName) => (docs[name] && docs[name].jobs ? docs[name].jobs[jobName] : null);

test('every workflow parses as YAML', () => {
  for (const wf of workflows) {
    assert.ok(docs[wf.name] !== null, `${wf.name}: ${docs[wf.name + ':error'] || 'invalid YAML'}`);
    assert.equal(typeof docs[wf.name], 'object');
  }
});

test('every workflow has an explicit, least-privilege permissions block', () => {
  const forbiddenWrite = new Set([
    'contents', 'id-token', 'pages', 'deployments', 'environments',
    'checks', 'issues', 'pull-requests', 'packages', 'security-events',
    'statuses', 'secrets', 'repository-projects', 'discussions', 'attestations',
  ]);
  for (const wf of workflows) {
    const doc = docs[wf.name];
    assert.ok(doc.permissions, `${wf.name}: missing top-level permissions`);
    assert.ok(Object.keys(doc.permissions).length > 0, `${wf.name}: empty permissions`);
    for (const [scope, level] of Object.entries(doc.permissions)) {
      assert.notEqual(level, 'write', `${wf.name}: top-level ${scope}: write`);
    }
    for (const [jobName, j] of Object.entries(doc.jobs || {})) {
      for (const [scope, level] of Object.entries(j.permissions || {})) {
        assert.ok(!forbiddenWrite.has(scope) || level !== 'write',
          `${wf.name}/${jobName}: forbidden ${scope}: write`);
        if (level === 'write') {
          const allowed = scope === 'actions' && wf.name === 'deploy.yml' && jobName === 'rollback';
          assert.ok(allowed, `${wf.name}/${jobName}: ${scope}: write not allowed`);
        }
      }
    }
  }
});

test('the shared target declares the environment, and each caller names its own', () => {
  const target = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const prod = readFileSync(resolve(workflowsDir, 'deploy.yml'), 'utf8');
  const staging = readFileSync(resolve(workflowsDir, 'deploy-staging.yml'), 'utf8');
  assert.ok(target.includes('using: composite'), 'the shared implementation is an action');
  assert.ok(prod.includes('name: production'), 'the production job declares its own environment');
  assert.ok(prod.includes('target_environment: production'));
  assert.ok(staging.includes('target_environment: staging'));
  assert.ok(staging.includes('worker_name: neuronest-staging'), 'staging cannot name the production Worker');
});

test('each target serialises its own releases and never cancels them', () => {
  const prod = readFileSync(resolve(workflowsDir, 'deploy.yml'), 'utf8');
  const staging = readFileSync(resolve(workflowsDir, 'deploy-staging.yml'), 'utf8');
  for (const [name, raw, group] of [['production', prod, 'deploy-production'], ['staging', staging, 'deploy-staging']]) {
    assert.ok(raw.includes(`group: ${group}`), `${name} has its own queue`);
    assert.ok(raw.includes('cancel-in-progress: false'), `${name} never cancels a release in flight`);
  }
});

test('no hardcoded secrets or unapproved secret references', () => {
  const approved = new Set(['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_PREVIEW_API_TOKEN', 'GITHUB_TOKEN']);
  const secretPatterns = [
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
    /\bgithub_pat_[A-Za-z0-9_]{70,}\b/,
    /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}\b/,
    /\bAKIA[0-9A-Z]{16}\b/,
    /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  ];
  for (const wf of workflows) {
    for (const pat of secretPatterns) {
      assert.ok(!pat.test(wf.raw), `${wf.name}: hardcoded credential matched ${pat}`);
    }
    for (const m of wf.raw.matchAll(/secrets\.([A-Za-z0-9_]+)/g)) {
      assert.ok(approved.has(m[1]), `${wf.name}: unapproved secret reference secrets.${m[1]}`);
    }
    assert.ok(!/CLOUDFLARE_API_TOKEN\s*[:=]\s*["']?[A-Za-z0-9_-]{10,}/.test(wf.raw),
      `${wf.name}: literal CLOUDFLARE_API_TOKEN value present`);
  }
});

test('wrangler action is pinned to a full 40-character SHA', () => {
  const refs = [];
  for (const wf of workflows) {
    for (const m of wf.raw.matchAll(/cloudflare\/wrangler-action@([^\s#]+)/g)) refs.push(m[1]);
  }
  assert.ok(refs.length > 0, 'no wrangler-action reference found');
  for (const ref of refs) assert.match(ref, /^[0-9a-f]{40}$/, `wrangler-action not pinned to full SHA: ${ref}`);
});

test('all third-party actions are pinned to full 40-character SHAs', () => {
  for (const file of WORKFLOW_FILES) {
    const raw = readFileSync(resolve(workflowsDir, file), 'utf8');
    for (const line of raw.split(String.fromCharCode(10))) {
      const m = line.match(/^\s*(?:- )?uses:\s*(\S+)/);
      if (!m) continue;
      const ref = m[1];
      if (ref.startsWith('./')) continue; // a local reusable workflow, not a third-party action
      assert.match(ref, /@[0-9a-f]{40}$/, `${file}: unpinned action ${ref}`);
    }
  }
});

test('preview workflow never references the production worker name or domain', () => {
  const preview = loadWorkflow('preview.yml');
  assert.ok(!/neuronest(?!-preview)/.test(preview.raw), 'preview.yml references the production worker name');
  assert.ok(!/neuronest\.co\.ke/.test(preview.raw), 'preview.yml references the production domain');
});

test('CODEOWNERS covers the workflow directory and the verifier', () => {
  const p = resolve(root, '.github', 'CODEOWNERS');
  assert.ok(existsSync(p), 'CODEOWNERS missing');
  const raw = readFileSync(p, 'utf8');
  assert.match(raw, /\.github\/workflows\/\*\*/);
  assert.match(raw, /scripts\/post-release-verify\.py/);
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    assert.match(trimmed, /\s+@[\w-]+\s*$/, `CODEOWNERS line missing owner: ${trimmed}`);
  }
});

test('no merge queue or merge_group trigger anywhere', () => {
  for (const wf of workflows) {
    assert.ok(!/merge_group/.test(wf.raw), `${wf.name}: merge_group trigger present`);
    assert.ok(!/merge[-_ ]queue/i.test(wf.raw), `${wf.name}: merge queue reference present`);
  }
});

test('deploy is gated on CI success (workflow_run), never on push', () => {
  const on = docs['deploy.yml'].on;
  assert.ok(on.workflow_run, 'deploy.yml missing workflow_run trigger');
  assert.ok(!on.push, 'deploy.yml must not deploy on push');
});

test('ci.yml has no deploy capability', () => {
  const ci = loadWorkflow('ci.yml');
  assert.ok(!/wrangler/i.test(ci.raw), 'ci.yml must not run wrangler');
  assert.ok(!/CLOUDFLARE_API_TOKEN/.test(ci.raw), 'ci.yml must not reference the deploy token');
});

// --- Phase 1 owner safeguard: one approval covers deploy, verify and rollback ---

test('the credential lives in one approved job, not a second job that receives it', () => {
  const prod = readFileSync(resolve(workflowsDir, 'deploy.yml'), 'utf8');
  const staging = readFileSync(resolve(workflowsDir, 'deploy-staging.yml'), 'utf8');
  for (const [name, raw] of [['production', prod], ['staging', staging]]) {
    const body = raw.slice(raw.search(/^jobs:/m));
    const jobs = body.split(String.fromCharCode(10)).map((l) => l.endsWith(String.fromCharCode(13)) ? l.slice(0, -1) : l).filter((l) => l.startsWith('  ') && !l.startsWith('    ') && l.trim().endsWith(':'));
    assert.equal(jobs.length, 1, `${name}: exactly one job, found ${jobs.join(', ')}`);
    assert.ok(raw.includes('environment:'), `${name}: the job declares the environment`);
    assert.ok(raw.includes('CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}'), `${name}: credential enters this job only`);
  }
  const action = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(!action.includes('secrets.'), 'the shared action never reads a secret directly');
  assert.ok(action.includes('${{ env.CLOUDFLARE_API_TOKEN }}'), 'it receives the credential through the job env');
});

test('the production credential is never referenced outside an environment-gated job', () => {
  for (const file of ['deploy.yml', 'rollback.yml', 'ci.yml', 'preview.yml']) {
    const doc = docs[file];
    const raw = readFileSync(resolve(workflowsDir, file), 'utf8');
    if (!raw.includes('secrets.CLOUDFLARE_API_TOKEN')) continue;
    for (const [name, j] of Object.entries(doc.jobs)) {
      const body = JSON.stringify(j);
      if (!body.includes('CLOUDFLARE_API_TOKEN')) continue;
      const env = j.environment;
      const envName = typeof env === 'string' ? env : env && env.name;
      assert.equal(envName, 'production', `${file}:${name} reads the production token without environment: production`);
    }
  }
});

test('production cannot be pointed at an arbitrary commit', () => {
  const prod = readFileSync(resolve(workflowsDir, 'deploy.yml'), 'utf8');
  assert.ok(prod.includes('sha: ${{ github.event.workflow_run.head_sha }}'), 'production always releases the CI run commit');
  assert.ok(!prod.includes('workflow_dispatch'), 'no manual production entry point');
  assert.ok(prod.includes('vars.DEPLOY_ENABLED'), 'the gate is in the production caller');
  const staging = readFileSync(resolve(workflowsDir, 'deploy-staging.yml'), 'utf8');
  assert.ok(staging.includes('neuronest-staging'), 'only staging may be started by hand');
});

test('a failed verification rolls back and proves recovery in the same approved job', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const rollback = raw.indexOf('Roll back immediately if verification failed');
  const recovery = raw.indexOf('Verify recovery after rollback');
  assert.ok(rollback > 0 && recovery > rollback, 'roll back, then prove recovery, in the same job');
  const recoveryBlock = raw.slice(recovery, recovery + 900);
  assert.ok(recoveryBlock.includes('for attempt in 1 2 3'), 'recovery is retried, not asserted once');
  assert.ok(raw.includes('Fail the run if the release did not verify'), 'the run fails rather than reporting success');
});

test('manual rollback uses the same environment gate and records who ran it', () => {
  const doc = docs['rollback.yml'];
  for (const [name, j] of Object.entries(doc.jobs)) {
    const env = j.environment;
    const envName = typeof env === 'string' ? env : env && env.name;
    assert.equal(envName, 'production', `rollback.yml:${name} must declare environment: production`);
  }
  const raw = readFileSync(resolve(workflowsDir, 'rollback.yml'), 'utf8');
  assert.ok(raw.includes('--yes'), 'rollback must not wait on an interactive prompt');
  assert.ok(raw.includes('inputs.reason'), 'rollback reason must be captured for the audit trail');
});

test('a rollback target exists before the first automated release', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes('ops/last-known-good.json'), 'deploy must fall back to the seeded pointer');
  const seedPath = resolve(root, 'ops', 'last-known-good.json');
  assert.ok(existsSync(seedPath), 'ops/last-known-good.json is missing');
  const seed = JSON.parse(readFileSync(seedPath, 'utf8'));
  assert.match(seed.version_id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  assert.ok(seed.commit, 'the seeded target must name the commit it served');
});

// --- read-only credential verification (owner-requested) ---

test('verify-token.yml is manual, environment-gated and read-only', () => {
  const doc = docs['verify-token.yml'];
  assert.ok(doc, 'verify-token.yml missing');
  assert.deepEqual(Object.keys(doc.on), ['workflow_dispatch'], 'verification must be manually triggered only');
  const raw = readFileSync(resolve(workflowsDir, 'verify-token.yml'), 'utf8');
  assert.ok(!/wrangler(@[\d.]+)?\s+deploy/.test(raw), 'verify-token must never deploy');
  assert.ok(!/wrangler(@[\d.]+)?\s+rollback/.test(raw), 'verify-token must never roll back');
  assert.ok(!/--method\s+(POST|PUT|PATCH|DELETE)/i.test(raw), 'verify-token must not make write requests');
  for (const [name, j] of Object.entries(doc.jobs)) {
    const env = j.environment;
    const envName = typeof env === 'string' ? env : env && env.name;
    assert.equal(envName, 'production', `verify-token.yml:${name} must be environment-gated`);
  }
});

test('verify-token.yml masks the credential, sanitises the report and fails closed', () => {
  const raw = readFileSync(resolve(workflowsDir, 'verify-token.yml'), 'utf8');
  assert.ok(!raw.includes('::add-mask::'), 'no masking command: it echoes its argument and leaks the value');
  assert.ok(raw.includes('secrets.CLOUDFLARE_ACCOUNT_ID'), 'the account identifier must come from an environment secret');
  assert.ok(raw.includes('REDACTED'), 'the report must redact credential-shaped strings');
  assert.ok(/Fail closed/.test(raw), 'a failed check must fail the run');
  assert.ok(raw.includes('mbote-supply-system') && raw.includes('mbote-supply-demo'),
    'both Mbote Workers must be named in the denied-access check');
  assert.ok(raw.includes('versions list'), 'wrangler authentication must be proven with a read-only call');
});

test('each target stays inert until the owner enables it explicitly', () => {
  const prod = readFileSync(resolve(workflowsDir, 'deploy.yml'), 'utf8');
  const staging = readFileSync(resolve(workflowsDir, 'deploy-staging.yml'), 'utf8');
  assert.ok(prod.includes("vars.DEPLOY_ENABLED == 'true'"), 'production needs its own variable');
  assert.ok(staging.includes("vars.STAGING_ENABLED == 'true'"), 'staging needs its own variable');
  assert.ok(!staging.includes('vars.DEPLOY_ENABLED'), 'the staging gate is not the production gate');
  const triggers = (raw) => raw.slice(raw.indexOf('on:'), raw.indexOf('permissions:'));
  assert.ok(!triggers(prod).includes('push:'), 'production does not deploy on push');
  assert.ok(!triggers(staging).includes('push:'), 'staging does not deploy on push');
});

// --- owner review corrections (round 2) ---

test('CODEOWNERS protects the policy files and defaults to the owner', () => {
  const raw = readFileSync(resolve(root, '.github', 'CODEOWNERS'), 'utf8');
  const required = ['/.github/workflows/**', '/.github/CODEOWNERS', '/scripts/post-release-verify.py',
    '/wrangler.jsonc', '/wrangler.preview.jsonc', '/ops/', '/package.json'];
  for (const p of required) assert.ok(raw.includes(p), `CODEOWNERS missing ${p}`);
  const lines = raw.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
  assert.ok(lines[lines.length - 1].startsWith('*'), 'the last rule must be the catch-all');
  assert.match(lines[lines.length - 1].trim(), /@Bloggs254$/, 'catch-all must name the owner');
});

test('Phase 2 preview cannot run even when dispatched', () => {
  const raw = readFileSync(resolve(workflowsDir, 'preview.yml'), 'utf8');
  assert.ok(/vars\.PREVIEW_ENABLED == 'true'/.test(raw), 'preview job must be gated on PREVIEW_ENABLED');
});

test('the deployed artifact must come from the CI run that armed the deploy', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes('actions/runs/$CI_RUN/artifacts'), 'production looks inside its own run');
  assert.ok(raw.includes('FOUND_RUN') && raw.includes('FOUND_SHA'), 'production asserts run and commit provenance');
  // A manual release cannot use that test: GitHub records a PR build's head_sha as the PR
  // head while the artifact is named after the merge commit. It goes through the resolver.
  assert.ok(raw.includes('ops/resolve_artifact.py'), 'manual releases are resolved with provenance checks');
});

test('the audit ledger cannot silently reset', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(!/gh run download "\$HIST_RUN"[^\n]*\|\| true/.test(raw), 'history download must not be swallowed');
  assert.ok(raw.includes('silently restart the audit trail'), 'a missing previous ledger must fail loudly');
});

test('approval evidence is recorded, not asserted', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes('/approvals'), 'must read the environment approvals API');
  assert.ok(raw.includes('approved_by'), 'ledger must carry the approver');
  assert.ok(!raw.includes('owner-approved'), 'must not hardcode an approval claim');
});

test('last-known-good only moves to a verified version', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes('rollback verified'), 'rollback path must require verified recovery');
  assert.ok(raw.includes('left unchanged'), 'unverified outcomes must leave the pointer alone');
});

test('credential verification never streams raw output to the log', () => {
  const raw = readFileSync(resolve(workflowsDir, 'verify-token.yml'), 'utf8');
  assert.ok(!/\|\s*tee\b/.test(raw), 'no tee: raw scope output must not reach the log before sanitising');
  assert.ok(raw.includes('scope-raw.txt') && raw.includes('wrangler-raw.txt'), 'raw capture must go to files');
});

test('the scope script fails closed on unproven checks', () => {
  const raw = readFileSync(resolve(root, 'ops', 'verify-token-scope.sh'), 'utf8');
  assert.ok(/404\)[\s\S]{0,120}FAIL/.test(raw), 'an unknown Mbote worker must FAIL, not warn');
  assert.ok(raw.includes('account script listing'), 'must prove the account cannot be enumerated');
  assert.ok(raw.includes('account token management denied'), 'must prove token management is denied');
  assert.ok(raw.includes('unproven is not proven'), 'warnings must fail the run');
});

// --- credential verification corrections (round 3) ---

test('the scope script proves access with the documented settings endpoint', () => {
  const raw = readFileSync(resolve(root, 'ops', 'verify-token-scope.sh'), 'utf8');
  assert.ok(raw.includes('/script-settings'), 'must use the documented metadata endpoint');
  assert.ok(/204\)\s*printf 'PASS/.test(raw), 'an assets-only 204 must classify as PASS');
  assert.ok(/401\|403\)\s*printf 'FAIL/.test(raw), 'a denied content read must classify as FAIL');
  assert.ok(/404\)\s*printf 'FAIL/.test(raw), 'a missing Worker must classify as FAIL');
});

test('scope classification survives every response code (stubbed API)', async () => {
  const { spawnSync } = await import('node:child_process');
  const script = resolve(root, 'ops', 'tests', 'verify_scenarios.py');
  let r = spawnSync('python3', [script], { encoding: 'utf8', timeout: 120000 });
  if (r.error && r.error.code === 'ENOENT') {
    r = spawnSync('python', [script], { encoding: 'utf8', timeout: 120000 });
  }
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  assert.equal(r.status, 0, `scenario suite failed: ${out.slice(-600)}`);
  assert.match(out, /11\/11 scenarios passed/, 'expected all scenarios to pass');
});

test('the sanitised report strips e-mail addresses as well as tokens', () => {
  const raw = readFileSync(resolve(workflowsDir, 'verify-token.yml'), 'utf8');
  assert.ok(/@\[\\w\\-\]\+/.test(raw) || raw.includes('e-mail address'), 'redactor must strip e-mail addresses');
  assert.ok(raw.includes('REDACTED'), 'redaction marker must be present');
});

test('the account identifier is a secret in every workflow, never a variable', () => {
  const files = [...WORKFLOW_FILES];
  for (const file of files) {
    const raw = readFileSync(resolve(workflowsDir, file), 'utf8');
    assert.ok(!raw.includes('vars.CLOUDFLARE_ACCOUNT_ID'), `${file} must not read the account id as a variable`);
    assert.ok(!raw.includes('::add-mask::'), `${file} must not echo a value to mask it`);
  }
  const action = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(!action.includes('vars.CLOUDFLARE_ACCOUNT_ID'), 'not a variable in the shared action either');
  assert.ok(action.includes('${{ env.CLOUDFLARE_ACCOUNT_ID }}'), 'the action takes it from the job env');
});

// --- deploy path corrections after the first live release ---

test('the dist artifact is extracted beside the tree and swapped in', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const downloads = raw.split(String.fromCharCode(10))
    .filter((l) => l.includes('gh run download') && !l.trim().startsWith('#'));
  assert.ok(downloads.every((l) => !l.includes('--dir dist')), 'must not extract straight into dist: existing files break it');
  assert.ok(raw.includes('$RUNNER_TEMP/artifact'), 'extract to a temporary directory first');
  assert.ok(raw.includes('rm -rf dist') && raw.includes('mv "$RUNNER_TEMP/artifact" dist'), 'replace dist with the artifact');
  assert.ok(raw.includes('no index.html'), 'assert the artifact actually contains the site');
});

test('version data comes from the supported CLI and a tested parser, not inline jq', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(/wrangler@4\.171\.0 versions list --name "\$NEURONEST_WORKER" --json/.test(raw), 'must use the documented --json path');
  assert.ok(!/workers\/scripts\/\$NEURONEST_WORKER\/versions/.test(raw), 'must not hand-parse the scripts endpoint');
  assert.ok(!/\.result \/\/ \[\]\)\[\]\.id/.test(raw), 'no inline jq over the versions payload');
  assert.ok(raw.includes('ops/deploy_versions.py ids'), 'id extraction is delegated to the tested parser');
  assert.ok(raw.includes('ops/deploy_versions.py pick'), 'identification is delegated to the tested parser');
});

test('verification retries before it fails, without weakening the checks', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(/for attempt in 1 2 3/.test(raw), 'three attempts for edge propagation');
  assert.ok(raw.includes('retrying in 20s'), 'with a pause between attempts');
});

test('the ledger distinguishes "verification never ran" from "verification failed"', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes("'not-run'"), 'a skipped verification must not be recorded as a failure');
  assert.ok(raw.includes('deployment_attempted'), 'the ledger must state whether a deploy was attempted');
});

test('the deployed version is tied to this run, not merely the newest one', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const mod = readFileSync(resolve(root, 'ops', 'deploy_versions.py'), 'utf8');
  assert.ok(/command: deploy --name "[^"]*" --tag "\$\{\{ inputs\.sha \}\}"/.test(raw) || raw.includes('--tag "${{ inputs.sha }}"'), 'the deploy must tag the version with the commit');
  assert.ok(raw.includes('versions-before.txt'), 'snapshot versions before deploying');
  assert.ok(raw.includes('--sha "$SHA"'), 'identification must key on the commit');
  assert.ok(mod.includes('ambiguous'), 'duplicate candidates must be refused');
  assert.ok(!raw.includes('sort_by(.created_on) | last'), 'recency alone is never proof of ownership');
});


test('review round 2: API failures, rollback scope and propagation tolerance', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(/for attempt in 1 2 3/.test(raw), 'verification retries');
  assert.ok(/for attempt in 1 2 3/.test(raw.split('Verify recovery after rollback')[1] || ''), 'recovery retries too');
  assert.ok(/steps\.version\.outcome == 'failure'/.test(raw), 'a capture failure must still roll back');
  assert.ok(!/--message "release /.test(raw), 'space-free wrangler messages only');
  assert.equal((raw.match(/sort_by\(\.created_at\)/g) || []).length >= 2, true, 'artifact lookups sort by created_at');
  assert.ok(raw.includes('version_confirmed'), 'ledger records whether the version was confirmed');
});

test('an uncertain deploy outcome is treated as production possibly changed', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(/id: outcome/.test(raw), 'a step assesses the outcome after a failed step');
  assert.ok(raw.includes('may have changed'), 'an unreadable version list must assume the worst');
  assert.ok(/steps\.outcome\.outputs\.uncertain == 'yes'/.test(raw), 'rollback fires on an uncertain outcome');
  assert.ok(raw.includes('deployment_uncertain'), 'the ledger records the uncertainty');
  assert.ok(!/deployment_uncertain": os\.environ\.get\("UNCERTAIN", "unknown"\)/.test(raw), 'an empty value must not be written');
});

test('the version parser is exercised against real response shapes', async () => {
  const { spawnSync } = await import('node:child_process');
  const script = resolve(root, 'ops', 'tests', 'deploy_versions_scenarios.py');
  let r = spawnSync('python3', [script], { encoding: 'utf8', timeout: 120000 });
  if (r.error && r.error.code === 'ENOENT') r = spawnSync('python', [script], { encoding: 'utf8', timeout: 120000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  assert.equal(r.status, 0, `parser scenarios failed: ${out.slice(-600)}`);
  assert.match(out, /10\/10 version-identification cases passed/);
});

test('staging is isolated, read-only and separately activated', () => {
  const raw = readFileSync(resolve(workflowsDir, 'staging-check.yml'), 'utf8');
  assert.ok(raw.includes("vars.STAGING_ENABLED == 'true'"), 'staging has its own activation gate');
  assert.ok(raw.includes('name: staging'), 'staging uses its own environment');
  assert.ok(raw.includes('neuronest-staging'), 'staging targets the staging Worker');
  const deployLines = raw.split(String.fromCharCode(10)).filter((l) => l.includes('wrangler') && l.includes(' deploy'));
  assert.equal(deployLines.length, 0, 'the staging check must not deploy');
  assert.ok(raw.includes('deploy_versions.py check'), 'it must prove the real read path parses');
});

test('the deploy command names its Worker, so the config file cannot choose the target', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const cfg = readFileSync(resolve(root, 'wrangler.jsonc'), 'utf8');
  assert.match(cfg, /"name":\s*"neuronest"/, 'the config still hardcodes the production Worker');
  const cmd = raw.split(String.fromCharCode(10)).find((l) => l.includes('command: deploy'));
  assert.ok(cmd, 'a deploy command exists');
  assert.ok(cmd.includes('--name "${{ inputs.worker_name }}"'), 'the Worker must come from the caller, not wrangler.jsonc');
});

test('a manual release resolves its run with provenance instead of matching on a field', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes('if [ -z "$CI_RUN" ]; then'), 'the manual path is explicit');
  assert.ok(raw.includes("artifact exists for $SHA; run CI for this commit first"), 'it fails closed when no build exists');
  assert.ok(raw.includes('--sha "$SHA" --repo "$REPO"'), 'the resolver is told the commit and repository');
  const spec = readFileSync(resolve(root, 'ops', 'resolve_artifact.py'), 'utf8');
  for (const rule of ['CI_WORKFLOW', 'conclusion', 'belongs to', 'not ', 'refusing to choose', 'expired']) {
    assert.ok(spec.includes(rule), `resolver must enforce: ${rule}`);
  }
});

test('an unresolvable environment credential fails before anything is deployed', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const assertStep = raw.indexOf('Assert the environment credential resolved');
  const deployStep = raw.indexOf('Deploy with wrangler');
  assert.ok(assertStep > 0 && assertStep < deployStep, 'the assertion runs before the deploy');
  assert.ok(raw.slice(assertStep, assertStep + 900).includes('did not provide'), 'it names the missing secret');
});

test('a manual rollback serialises with production releases', () => {
  const prod = readFileSync(resolve(workflowsDir, 'deploy.yml'), 'utf8');
  const rollback = readFileSync(resolve(workflowsDir, 'rollback.yml'), 'utf8');
  assert.ok(prod.includes('group: deploy-production'), 'the production release queue');
  assert.ok(rollback.includes('group: deploy-production'), 'the rollback joins the same queue');
});

test('the rollback names its Worker too, so a staging rollback cannot reach production', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const rb = raw.split(String.fromCharCode(10)).find((l) => l.includes('command: rollback'));
  assert.ok(rb, 'a rollback command exists');
  assert.ok(rb.includes('--name "${{ inputs.worker_name }}"'), "the rollback must name the worker the caller chose");
});

test('every composite step that runs a command declares its shell', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const lines = raw.split(String.fromCharCode(10));
  const offenders = [];
  lines.forEach((line, i) => {
    if (!/^      run: /.test(line)) return;
    let j = i;
    while (j > 0 && !/^    - /.test(lines[j])) j -= 1;
    if (!lines.slice(j, i + 1).some((l) => /^      shell: /.test(l))) offenders.push(lines[j].trim());
  });
  assert.deepEqual(offenders, [], `steps missing shell: ${offenders.join(', ')}`);
});

test('artifact names do not depend on values written through GITHUB_ENV', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(!raw.includes('${{ env.LEDGER }}'), 'env.LEDGER is empty: GITHUB_ENV does not feed the env context');
  assert.ok(!raw.includes('${{ env.POINTER }}'), 'env.POINTER is empty for the same reason');
  assert.ok(raw.includes('name: deploy-history${{ inputs.ledger_suffix }}'), 'the ledger artifact is named from the input');
  assert.ok(raw.includes('name: last-known-good${{ inputs.ledger_suffix }}'), 'the pointer artifact is named from the input');
});

test('the scope check cannot pass silently, and its output is sanitised', () => {
  const raw = readFileSync(resolve(workflowsDir, 'staging-check.yml'), 'utf8');
  assert.ok(raw.includes('set -euo pipefail'), 'errexit is required, not just nounset and pipefail');
  assert.ok(raw.includes('if ! MBOTE_WORKERS='), 'the script result is tested, not piped away');
  assert.ok(raw.includes('Credential scope check failed'), 'failure is announced');
  assert.ok(raw.includes('exit 1'), 'failure terminates the job');
  assert.ok(raw.includes('sanitise_scope.py'), 'only the sanitised rendering reaches the log');
  const live = raw.split(String.fromCharCode(10)).filter((l) => l.trim().startsWith('sh ops/verify-token-scope.sh') && !l.includes('>'));
  assert.equal(live.length, 0, 'the raw output must not go straight to the log');
});

test('the scale of a set difference is never accepted on its own', () => {
  const mod = readFileSync(resolve(root, 'ops', 'deploy_versions.py'), 'utf8');
  assert.ok(mod.includes('carries tag'), 'a missing tag is an explicit refusal');
  assert.ok(mod.includes('set difference alone cannot prove'), 'the reason is stated');
  assert.ok(!mod.includes('set difference (no tag annotation returned)'), 'the old fallback is gone');
});

test('sanitisation is exercised against real leak shapes', async () => {
  const { spawnSync } = await import('node:child_process');
  const script = resolve(root, 'ops', 'tests', 'sanitise_scenarios.py');
  let r = spawnSync('python3', [script], { encoding: 'utf8', timeout: 120000 });
  if (r.error && r.error.code === 'ENOENT') r = spawnSync('python', [script], { encoding: 'utf8', timeout: 120000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  assert.equal(r.status, 0, `sanitisation scenarios failed: ${out.slice(-500)}`);
  assert.match(out, /10\/10 sanitisation cases passed/);
});

test('recovery runs even when an earlier step failed the job', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const lines = raw.split(String.fromCharCode(10));
  const i = lines.findIndex((l) => l.includes('id: recovery'));
  const cond = lines.slice(i, i + 6).find((l) => l.trim().startsWith('if:')) || '';
  assert.ok(cond.includes('always() && steps.rollback.outcome'), 'the condition itself must call always(), not a comment above it');
});

test('a skipped recovery is recorded as not-attempted, not as a failure', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes('RECOVERY_OUTCOME: ${{ steps.recovery.outcome }}'), 'the raw outcome is what the ledger reads');
  assert.ok(raw.includes('recovery_result = "pass" if rec == "success"'), 'derived in one place, from the outcome');
  assert.ok(!raw.includes("os.environ[\"RECOVERY_RESULT\"]"), 'no pre-baked string that cannot tell skipped from failed');
});

test('the failure explanation runs even when the job is already red', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const lines = raw.split(String.fromCharCode(10));
  const i = lines.findIndex((l) => l.includes('Fail the run if the release did not verify'));
  const cond = lines.slice(i, i + 6).find((l) => l.trim().startsWith('if:')) || '';
  assert.ok(cond.includes('always()'), 'otherwise the ::error:: annotation is skipped on the uncertain path');
});

test('a staging dispatch validates the commit before checkout', () => {
  const raw = readFileSync(resolve(workflowsDir, 'deploy-staging.yml'), 'utf8');
  const validate = raw.indexOf('name: Validate the candidate commit');
  const checkout = raw.indexOf('name: Check out the commit to rehearse');
  assert.ok(validate > 0 && validate < checkout, 'validation runs before checkout');
  assert.ok(raw.includes('40 hexadecimal characters'), 'the rejection says what is required');
  assert.ok(raw.includes('-ne 40'), 'the length is checked, not assumed');
  assert.ok(raw.includes('ref: ${{ steps.candidate.outputs.sha }}'), 'checkout uses the validated value');
  assert.ok(raw.includes('sha: ${{ steps.candidate.outputs.sha }}'), 'and so does the action');
});

test('the stale-commit guard still applies to production only', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  const guard = raw.indexOf('Guard - the approved commit must still be the tip of main');
  const block = raw.slice(guard, guard + 1400);
  assert.ok(block.includes('inputs.target_environment }}" != "staging"'), 'staging is exempt, production is not');
  assert.ok(block.includes('Refusing to deploy'), 'production still refuses a moved main');
  assert.ok(block.includes('Production keeps its guard'), 'the exemption is announced, not silent');
});

test('a manual release trusts provenance, not the artifact name', () => {
  const raw = readFileSync(resolve(root, '.github', 'actions', 'release', 'action.yml'), 'utf8');
  assert.ok(raw.includes('ops/resolve_artifact.py'), 'resolution goes through the tested resolver');
  const manual = raw.slice(raw.indexOf('A manual release has no arming CI run'), raw.indexOf('Production: the artifact must belong'));
  assert.ok(manual.includes('Refusing the manual release'), 'a rejected artifact fails the run');
  assert.ok(!manual.includes('sort_by(.created_at)'), 'no recency-based pick remains');
});

test('artifact provenance rules are exercised against real payload shapes', async () => {
  const { spawnSync } = await import('node:child_process');
  const script = resolve(root, 'ops', 'tests', 'resolve_artifact_scenarios.py');
  let r = spawnSync('python3', [script], { encoding: 'utf8', timeout: 120000 });
  if (r.error && r.error.code === 'ENOENT') r = spawnSync('python', [script], { encoding: 'utf8', timeout: 120000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  assert.equal(r.status, 0, `resolver scenarios failed: ${out.slice(-500)}`);
  assert.match(out, /11\/11 artifact-resolution cases passed/);
});

test('CI builds the commit under test, so the artifact belongs to the commit it is named after', () => {
  const raw = readFileSync(resolve(workflowsDir, 'ci.yml'), 'utf8');
  const checks = raw.split(String.fromCharCode(10)).filter((l) => l.includes('actions/checkout'));
  assert.ok(checks.length >= 1, 'CI checks out the repository');
  assert.ok(raw.includes('ref: ${{ github.event.pull_request.head.sha || github.sha }}'),
    'a pull request must build its head, not the synthesised merge commit');
  assert.ok(!/ref: \$\{\{ github\.sha \}\}/.test(raw), 'no step builds an unnamed commit');
});
