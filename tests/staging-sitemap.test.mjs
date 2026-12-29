import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('staging checks every canonical path on the preview while production keeps its URLs', () => {
  const cwd = fileURLToPath(new URL('../', import.meta.url));
  const script = `
import runpy
import xml.etree.ElementTree as ET
targets = runpy.run_path('scripts/post-release-verify.py')['sitemap_targets']
live = 'https://neuronest.co.ke'
stage = 'https://neuronest-staging.wambuguj001.workers.dev'
urls = [loc.text for loc in ET.parse('dist/sitemap.xml').iterfind('.//{*}loc')]
assert targets(live, urls) == urls
preview = targets(stage, urls)
assert stage + '/work/mbote.html' in preview
assert stage + '/' in preview
assert preview == [url.replace(live + '/', stage + '/', 1) for url in urls]
assert all(url.startswith(stage + '/') for url in preview)
try:
    targets(stage, ['https://other.example/'])
except ValueError:
    pass
else:
    raise AssertionError('unexpected sitemap domain accepted')
`;
  const run = python => spawnSync(python, ['-c', script], { cwd, encoding: 'utf8' });
  let result = run('python3');
  if (result.error?.code === 'ENOENT') result = run('python');
  assert.equal(result.status, 0, result.stderr || result.error?.message);
});
