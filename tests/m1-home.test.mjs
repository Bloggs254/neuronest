import test from 'node:test';

// Approved contact channels (single source: config/site.json).
const SITE_CONFIG = JSON.parse(readFileSync(new URL('../config/site.json', import.meta.url), 'utf8'));
const PAGE_TEL = `tel:${SITE_CONFIG.contactPhoneE164}`;
const PAGE_WA = SITE_CONFIG.contactWhatsAppUrl;

import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const read = name => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8');
const html = read('index.html');
const approvedAboutCopy = [
  "NeuroNest is a Kenyan technology brand that helps businesses get found, answer customers faster and see what's happening in their business.",
  "We build websites, AI assistants and business systems for small and growing businesses across Kenya and East Africa. We start with what wins customers: a fast website that works on a phone, clear prices and an easy way to reach you. Then we add the tools that save you time.",
  "We use the best tools available, AI included, to build faster. The thinking stays with us. A person listens to what your business needs, plans the build, checks every page and answers your questions after launch.",
  "NeuroNest is an independent brand in development. We take on a small number of projects at a time, and we tell you early if something is beyond what we can deliver well."
];

test('M1 section order, anchors and five service URLs remain explicit in static HTML', () => {
  const sequence = ['hero-title','intro-title','solutions','packages','work','how-we-work','why-neuronest','guides','about','faq','contact'];
  let last = -1;
  for (const id of sequence) { const index = html.indexOf(`id="${id}"`); assert.ok(index > last, id); last = index; }
  assert.match(html, /class="skip" href="#main"/);
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  for (const slug of ['websites','marketing','ai-assistants','automation','business-systems']) assert.ok(html.includes(`href="services/${slug}.html"`));
});
test('contact section publishes the approved address and the enquiry form is held back', () => {
  assert.doesNotMatch(html, /<form class="inquiry-form"/);
  assert.doesNotMatch(html, /Enquiries are not open yet/);
  assert.doesNotMatch(html, /privacy and data-handling review/);
  assert.match(html, /mailto:hello@neuronest\.co\.ke/);
  assert.ok(existsSync(new URL('../src/partials/contact-form.html', import.meta.url)), 'held-back form implementation must stay in the repository');
  // Contact channels are limited to the approved set: one email, one call link and one
  // WhatsApp link. Anything else (another number, gmail, an inquiry form) must fail.
  const telHrefs = [...html.matchAll(/href="(tel:[^"]+)"/gi)].map(m => m[1]);
  const waHrefs = [...html.matchAll(/href="(https:\/\/wa\.me\/[^"]+)"/gi)].map(m => m[1]);
  assert.ok(telHrefs.length >= 1, 'the Call card must carry a tel link');
  assert.ok(waHrefs.length >= 1, 'the WhatsApp card must carry a wa.me link');
  for (const href of telHrefs) assert.equal(href, PAGE_TEL, 'only the approved call link is allowed');
  for (const href of waHrefs) assert.equal(href, PAGE_WA, 'only the approved WhatsApp link is allowed');
  assert.doesNotMatch(html, /wa\.me\/(?!254747700610)/i, 'unapproved WhatsApp target');
  assert.doesNotMatch(html, /tel:(?!\+254747700610)/i, 'unapproved call target');
  assert.doesNotMatch(html, /neuronest@gmail\.com|feedback\.js|app\.js|gsap|art-motion|nest-sculpture|data-service=|\?service=/i);
  for (const m of html.matchAll(/mailto:([^"?]+)/gi)) assert.equal(m[1].toLowerCase(), 'hello@neuronest.co.ke', 'unapproved contact address');
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /form-action 'none'/);
  const js = read('assets/js/site.js');
  assert.ok(Buffer.byteLength(js) < 5000);
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon|window\.open|setInterval|\.innerHTML/);
});
test('provisional commercial details and project status are unambiguous', () => {
  for (const price of ['35,000','65,000','95,000']) assert.ok(html.includes(price));
  assert.doesNotMatch(html, /55,000|25,000|30,000|50,000|5,000 a month/);
  assert.match(html, /Indicative website packages/);
  assert.match(html, /Final scope and quotation/);
  const about = html.match(/<section[^>]*id="about"[\s\S]*?<\/section>/)?.[0] || '';
  assert.match(about, /<h2 id="about-title"[^>]*>An independent Kenyan technology studio building for African business\.<\/h2>/);
  for (const phrase of ['Professional websites', 'AI assistants and automation', 'Intelligent business systems', 'Kenya, East Africa and, over time, the wider African market']) assert.ok(about.includes(phrase), `about copy missing: ${phrase}`);
  assert.doesNotMatch(about, /\[TODO: approved About copy\]/);
  assert.match(html, /In development/);
  assert.match(html, /Concept, not a client project/);
  assert.match(html, /<a[^>]+href="guides\/">Guides<\/a>/);
  assert.doesNotMatch(html, /Bloggs|Joe|Follow on X/);
  assert.match(html, /<script type="application\/ld\+json">/);
});
test('the approved AI FAQ appears exactly once as the second item', () => {
  const section = html.match(/<section[^>]+id="faq"[\s\S]*?<\/section>/)?.[0] || '';
  const items = [...section.matchAll(/<details><summary>([^<]+)<\/summary><p>([^<]+)<\/p><\/details>/g)];
  assert.equal(items[0]?.[1], 'Do I need to know exactly what I want?');
  assert.deepEqual(items[1]?.slice(1), ["Do you use AI to build websites?", "Yes. We use AI tools to work faster, and a person plans, reviews and tests every build. You deal with a person, and that person is responsible for your project."]);
  assert.equal(items.filter(item => item[1] === "Do you use AI to build websites?").length, 1);
});

test('N geometry and supplied CSS-only motion sequence respect the brand and fallbacks', () => {
  const light = read('assets/brand/neuronest-icon-light.svg');
  const dark = read('assets/brand/neuronest-icon-dark.svg');
  assert.equal(dark, light.replaceAll('#12102B','#FFFFFF'));
  for (const svg of [light,dark]) {
    assert.match(svg, /M52 150 V50 L148 150 V50/);
    assert.match(svg, /stroke-width="16"/);
    assert.equal([...svg.matchAll(/r="20"/g)].length, 4);
  }
  const hero=html.match(/<div class="hero-vis">([\s\S]*?)<\/div>/)?.[1]||'';
  assert.match(hero, /M52 150 V50 L148 150 V50/);
  assert.match(hero, /stroke-width="16"/);
  assert.equal([...hero.matchAll(/r="20"/g)].length,4);
  assert.equal([...hero.matchAll(/class="signal /g)].length,3);
  assert.match(hero,/class="landing-pulse"/);
  assert.match(html,/class="wrap header-row hdr-in"/);
  assert.match(html,/class="amb"/);
  const css = read('assets/css/site.css');
  assert.match(css, /prefers-reduced-motion:reduce/);
  for(const name of ['draw','pop','drop','jolt','travel','hop','landing-pulse','signal-right','signal-diagonal','signal-left','hdr-shrink','leave','catch'])assert.match(css,new RegExp(`@keyframes ${name}\\{`));
  assert.match(css, /@supports \(animation-timeline:view\(\)\)/);
  assert.match(css, /\.pkt\{display:none\}/);
  assert.match(css, /\.nd\{[^}]*animation:pop \.4s ease-out both\}/);
  assert.match(css, /\.nd1\{animation-delay:\.1s\}\.nd2\{animation-delay:\.3s\}\.nd3\{animation-delay:\.5s\}/);
  assert.match(css, /\.n-draw\{stroke-dasharray:1;animation:draw \.8s ease-out \.6s both\}/);
  assert.match(css, /\.node\{[^}]*animation:drop 1\.4s linear 1\.5s both,hop 4s linear 3s infinite\}/);
  assert.match(css, /\.hero-n\{[^}]*animation:jolt \.9s ease-out 2\.1s\}/);
  assert.match(css, /\.pkt\{opacity:0;animation:travel 4s linear 3s infinite;animation-fill-mode:backwards\}/);
  assert.match(css,/\.landing-pulse\{[^}]*animation:landing-pulse \.65s ease-out 2\.08s both\}/);
  assert.match(css,/\.signal\{animation-duration:4s;animation-timing-function:linear;animation-delay:3s;animation-iteration-count:infinite;animation-fill-mode:backwards\}/);
  assert.match(css,/\.signal\{[^}]*opacity:0[^}]*\}\.landing-pulse\{[^}]*opacity:0/);
  assert.doesNotMatch(css, /\.hero-n:hover|\.logo:hover svg/);
  assert.doesNotMatch(css, /\.hero-n\{[^}]*(?:cursor:pointer|transition:transform)/);
  for(const rule of css.matchAll(/\.logo:hover \.amb\{([^}]*)\}/g))assert.doesNotMatch(rule[1],/transform|scale|rotate/);
  assert.match(css, /@keyframes drop-compact\{/);
  assert.match(css, /\.hero-vis \.node\{animation:drop-compact 1\.25s linear 1\.5s both,hop 4s linear 3s infinite\}/);
  assert.doesNotMatch(css, /url\([^)]*(?:gsap|animation)/i);
});
test('mobile navigation is closed on first paint and expands without covering the hero',()=>{
  const css=read('assets/css/site.css');
  const js=read('assets/js/site.js');
  assert.match(css, /\.site-header #nav\{display:none\}/);
  assert.match(css, /\.site-header #nav\.open\{display:flex\}/);
  assert.match(css, /\.site-header\.menu-open \.hdr-in\{height:auto;min-height:76px/);
  assert.match(js, /header\.classList\.toggle\('menu-open', open\)/);
  assert.match(html, /<noscript><link rel="stylesheet" href="assets\/css\/noscript\.css(\?v=[^"]*)?"><\/noscript>/);
  assert.match(css, /@media\(max-width:760px\)\{h1,h2\{letter-spacing:-\.035em\}h1\{line-height:1\.08\}/);
});
test('licensed WOFF2 files have correct signatures and pinned hashes', () => {
  const expected = JSON.parse(readFileSync(new URL('../docs/font-provenance.json',import.meta.url),'utf8'));
  for (const font of expected.fonts) {
    const bytes = readFileSync(new URL('../dist/assets/fonts/'+font.file,import.meta.url));
    assert.equal(bytes.subarray(0,4).toString(),'wOF2');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),font.sha256);
    assert.match(read('assets/fonts/'+font.license),/SIL OPEN FONT LICENSE Version 1\.1/i);
  }
});
test('favicons and manifest use relative paths and exact brand colours', () => {
  const manifest = JSON.parse(read('assets/brand/site.webmanifest'));
  assert.equal(manifest.theme_color,'#12102B');
  assert.equal(manifest.background_color,'#12102B');
  for (const icon of manifest.icons) assert.ok(existsSync(new URL('../dist/assets/brand/'+icon.src,import.meta.url)));
  const ico=readFileSync(new URL('../dist/assets/brand/favicon.ico',import.meta.url));
  assert.equal(ico.readUInt16LE(2),1);
  assert.match(read('assets/brand/favicon.svg'),/prefers-color-scheme:dark/);
});

test('the contact action sits outside the collapsible navigation', () => {
  const header = html.match(/<header class="site-header">.*?<\/header>/)?.[0] || '';
  assert.match(header, /<\/nav><div class="header-actions"><a class="nav-contact" href="#contact">Contact<\/a><button class="menu-toggle"/);
});

test('demo CTA requires explicit enablement and a configured number', async () => {
  const { demoHref } = await import('../scripts/demo-cta.mjs');
  const config = JSON.parse(readFileSync(new URL('../config/inquiry.json', import.meta.url), 'utf8'));
  assert.equal(demoHref(config), null, 'must stay off by default');
  assert.equal(demoHref({ ...config, DEMO_CTA_ENABLED: true, verifiedPhone: '[TODO: verified phone]' }), null);
  assert.equal(demoHref({ ...config, DEMO_CTA_ENABLED: true, verifiedPhone: '+254712345678' }), 'https://wa.me/254712345678');
});
