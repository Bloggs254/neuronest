import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const text=s=>s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
test('visual refinement retains all three prices and exact package limitations',()=>{
  const packages=[...html.matchAll(/<article class="package(?: package-featured)?">([\s\S]*?)<\/article>/g)].map(m=>m[1]);
  assert.equal(packages.length,3);
  const expected=[
    ['35,000',['5 main pages','Pages designed for phone screens','Visitors can tap to call you or start a WhatsApp chat','We set up your Google Business Profile using materials you provide']],
    ['65,000',['10 pages in total, including two for your services','We write the text for three pages','A booking or quote form once we confirm requests reach you','A first-month traffic summary if you approve visitor tracking']],
    ['95,000',['15 pages in total','A catalogue of up to 50 products without a shopping cart','A homepage in English and Kiswahili','Contact details for your branches and staff']]
  ];
  packages.forEach((p,i)=>{assert.ok(text(p).includes(expected[i][0]));assert.deepEqual([...p.matchAll(/<li>(.*?)<\/li>/g)].map(m=>text(m[1])),expected[i][1]);});
  assert.match(html,/Final scope and commercial terms are confirmed in a written proposal/);
  for (const pkg of ['Foundation','Business','Trade']) assert.ok(text(html).includes(pkg), `package ${pkg} must be published`);
  assert.match(html,/Final scope and quotation/);
  assert.doesNotMatch(html,/Most popular|Best seller|Guaranteed|Save \d+%/i);
});
const mbote=readFileSync(new URL('../dist/work/mbote.html',import.meta.url),'utf8');
test('portfolio enlargement is a local genuine screenshot, not a demo or new capability',()=>{
  assert.match(html,/class="work-card work-flagship"/);
  assert.match(html,/<a class="work-image"[^>]*href="assets\/projects\/openduka-preview\.webp"[^>]*>/);
  assert.match(mbote,/<a class="frame-screen" href="\.\.\/assets\/projects\/mbote-desktop-overview\.png"[^>]*>/);
  assert.match(mbote,/<a href="\.\.\/assets\/projects\/mbote-mobile-overview\.png"[^>]*>full screen<\/a>/);
  assert.match(html,/target="_blank" rel="noopener noreferrer"/);
  assert.match(html,/Genuine product screenshot. Fictional sample data/);
  assert.match(html,/In development/);
  assert.match(html,/Concept, not a client project/);
  assert.match(html,/does not take payments or fulfil orders/);
});

test('the work section lists each project exactly once', () => {
  const section = html.match(/<section[^>]*id="work"[\s\S]*?<\/section>/)?.[0] || '';
  const cards = [...section.matchAll(/<article class="work-card[^"]*"[\s\S]*?<\/article>/g)].map(m => m[0]);
  const titles = cards.map(c => /<h3[^>]*>(.*?)<\/h3>/.exec(c)?.[1].replace(/<[^>]+>/g, '').trim());
  assert.deepEqual(titles, ['KodiNest', 'Mbote Supply System', 'OpenDuka', 'A clearer shopfront']);
});
