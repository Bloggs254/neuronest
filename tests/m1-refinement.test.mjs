import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const text=s=>s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
test('visual refinement retains all three prices and exact package limitations',()=>{
  const packages=[...html.matchAll(/<article class="package(?: package-featured)?">([\s\S]*?)<\/article>/g)].map(m=>m[1]);
  assert.equal(packages.length,3);
  const expected=[
    ['35,000',['Five core pages','Layouts designed for phones','Contact handoff: tap-to-call and WhatsApp','Google Business Profile setup with supplied assets']],
    ['65,000',['Ten pages, including two service pages','Copy for three pages','Booking or quote form, subject to tested delivery','First-month snapshot, subject to analytics approval']],
    ['95,000',['Fifteen pages','Catalogue with up to 50 product entries; no cart','English and Kiswahili homepage','Branch and staff contact information']]
  ];
  packages.forEach((p,i)=>{assert.ok(text(p).includes(expected[i][0]));assert.deepEqual([...p.matchAll(/<li>(.*?)<\/li>/g)].map(m=>text(m[1])),expected[i][1]);});
  assert.match(html,/Final scope and commercial terms are confirmed in a written proposal/);
  for (const pkg of ['Foundation','Business','Trade']) assert.ok(text(html).includes(pkg), `package ${pkg} must be published`);
  assert.match(html,/Final scope and quotation/);
  assert.doesNotMatch(html,/Most popular|Best seller|Guaranteed|Save \d+%/i);
});
test('portfolio enlargement is a local genuine screenshot, not a demo or new capability',()=>{
  assert.match(html,/class="work-card work-flagship"/);
  assert.match(html,/<a class="work-image"[^>]*href="assets\/projects\/openduka-preview\.webp"[^>]*>/);
  assert.match(html,/<a class="frame-screen" href="assets\/projects\/mbote-desktop-overview\.png"[^>]*>/);
  assert.match(html,/<a href="assets\/projects\/mbote-mobile-overview\.png"[^>]*>full screen<\/a>/);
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
  assert.ok(cards[2].includes('href="work/kodinest.html"'));
  assert.ok(cards[2].includes('kodinest-mobile.png'));
  assert.deepEqual(titles, ['Mbote Supply System', 'OpenDuka', 'KodiNest', 'A clearer shopfront']);
});
