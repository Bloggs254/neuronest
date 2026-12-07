// Stamp a version marker onto every stylesheet and script reference in dist.
//
// Why: /assets/* used to be served `immutable` for a year while the URLs carried no content
// hash, so a returning browser kept the old stylesheet against new markup. The headers now
// revalidate, and this marker gives a browser that already holds an immutable copy a URL it
// has never cached.
//
// It runs inside the canonical build chain (from sync-public.mjs), so a clean rebuild
// produces byte-identical output to the committed dist. Bump ASSET_VERSION when the change
// must reach browsers that pinned an asset under the old immutable rule; ordinary edits no
// longer need a bump because the assets revalidate.
//
// Content-hashing the asset files is the durable replacement for this marker and is
// recorded as a future optimisation, not implemented here.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

export const ASSET_VERSION = '20261206';

const VERSIONED = /((?:href|src)=")((?:\.\.\/)*assets\/(?:css|js)\/[^"?#]+)(\?[^"#]*)?(")/g;

export function versionHtml(html, version = ASSET_VERSION) {
  return html.replace(VERSIONED, (_, open, url, _old, close) => `${open}${url}?v=${version}${close}`);
}

function pages(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...pages(full));
    else if (entry.endsWith('.html')) out.push(full);
  }
  return out;
}

export function versionDistAssets(distDir) {
  let touched = 0;
  for (const file of pages(distDir)) {
    const before = readFileSync(file, 'utf8');
    const after = versionHtml(before);
    if (after !== before) {
      writeFileSync(file, after, 'utf8');
      touched += 1;
    }
  }
  return touched;
}

// Direct invocation: node scripts/asset-version.mjs [dist-dir]
if (process.argv[1] && process.argv[1].endsWith('asset-version.mjs')) {
  const dist = process.argv[2] || new URL('../dist/', import.meta.url).pathname;
  const n = versionDistAssets(dist);
  console.log(`asset-version: ${n} page(s) now reference assets with ?v=${ASSET_VERSION}`);
}
