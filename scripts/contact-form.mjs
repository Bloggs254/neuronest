#!/usr/bin/env node
/**
 * Contact enquiry form switch.
 *
 * The form is held back from publication while the privacy and data-handling review is
 * outstanding. The markup lives in src/partials/contact-form.html; this script injects it
 * into the #contact section of dist/index.html, or removes it again.
 *
 *   node scripts/contact-form.mjs --enable --write
 *   node scripts/contact-form.mjs --disable --write
 *   node scripts/contact-form.mjs --check      (exit 1 if the published state is wrong)
 *
 * Default published state is DISABLED. Enabling it is a deliberate act that also requires
 * the tests to be updated, because the suite asserts the form is not published.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = join(root, 'dist', 'index.html');
const partialPath = join(root, 'src', 'partials', 'contact-form.html');

const args = process.argv.slice(2);
const wantEnable = args.includes('--enable');
const wantDisable = args.includes('--disable');
const write = args.includes('--write');
const check = args.includes('--check') || (!wantEnable && !wantDisable);

if (!existsSync(partialPath)) {
  console.error(`contact-form: missing partial ${partialPath}`);
  process.exit(1);
}

const partial = readFileSync(partialPath, 'utf8').replace(/<!--[\s\S]*?-->\s*/, '').trim();
const html = readFileSync(indexPath, 'utf8');
const published = html.includes('class="inquiry-form"');

if (check) {
  // documented, intended state: not published
  if (published) {
    console.error('contact-form: form IS published; it should be held back');
    process.exit(1);
  }
  console.log('contact-form: held back as intended (implementation retained in src/partials)');
  process.exit(0);
}

if (wantEnable) {
  if (published) {
    console.log('contact-form: already published');
    process.exit(0);
  }
  const section = /<section[^>]*id="contact"[\s\S]*?<\/section>/.exec(html);
  if (!section) {
    console.error('contact-form: no #contact section in dist/index.html');
    process.exit(1);
  }
  const at = section.index + section[0].lastIndexOf('</section>');
  const next = html.slice(0, at) + '  ' + partial + '\n  ' + html.slice(at);
  if (write) writeFileSync(indexPath, next);
  console.log(`contact-form: ${write ? 'enabled' : 'would enable (dry run)'} — now update tests before deploying`);
  process.exit(0);
}

if (wantDisable) {
  if (!published) {
    console.log('contact-form: already hidden');
    process.exit(0);
  }
  const block = /\n?\s*<div class="wrap" style="margin-top:40px[^"]*">[\s\S]*?<\/form>\s*<\/div>/.exec(html);
  if (!block) {
    console.error('contact-form: published form found but its wrapper could not be identified; refusing to guess');
    process.exit(1);
  }
  const next = html.slice(0, block.index) + html.slice(block.index + block[0].length);
  if (write) writeFileSync(indexPath, next);
  console.log(`contact-form: ${write ? 'hidden' : 'would hide (dry run)'}`);
}
