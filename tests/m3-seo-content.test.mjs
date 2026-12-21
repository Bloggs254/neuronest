import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const project=fileURLToPath(new URL('../',import.meta.url));
const root=resolve(project,'dist');
const config=JSON.parse(readFileSync(resolve(project,'config/site.json'),'utf8'));
const read=name=>readFileSync(resolve(root,name),'utf8');
function pages(dir=root){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?pages(resolve(dir,e.name)):e.name.endsWith('.html')?[resolve(dir,e.name)]:[])}
function textFiles(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    const file=resolve(dir,entry.name);
    if(entry.isDirectory())return textFiles(file);
    return /\.(?:html|svg|css|m?js|json|webmanifest|xml|txt|md)$/i.test(entry.name)?[file]:[];
  });
}
const guideSlugs=['stock-going-missing','profitable-but-no-cash','run-your-shop-remotely','stock-count-mismatch','ai-for-supermarkets'];
const approvedOrganizationDescription="NeuroNest is a Kenyan technology brand that helps businesses get found, answer customers faster and see what's happening in their business.";
const supersededFounderWording=/I am the founder|four years in finance|internet service provider|not an engineer|not named on this page|Me\. I build it using AI systems I operate and direct\./i;

test('all pages carry unique metadata derived from the configured site URL',()=>{
  const htmlFiles=pages();assert.equal(htmlFiles.length,19);const titles=new Set(),descriptions=new Set();
  for(const file of htmlFiles){
    const html=readFileSync(file,'utf8');const route=relative(root,file).replaceAll('\\','/');
    assert.match(html,/<html lang="en-KE">/);
    if(route==='404.html')assert.match(html,/<meta name="robots" content="noindex, nofollow">/);
    else if(route.startsWith('guides/')&&route!=='guides/index.html')assert.match(html,/<meta name="robots" content="noindex, follow">/);
    else assert.doesNotMatch(html,/<meta name="robots" content="noindex/);
    assert.equal([...html.matchAll(/<link rel="canonical"/g)].length,1,route);
    for(const name of ['og:title','og:description','og:url','og:image'])assert.match(html,new RegExp(`<meta property="${name}"`),route);
    for(const name of ['twitter:card','twitter:title','twitter:description','twitter:image'])assert.match(html,new RegExp(`<meta name="${name}"`),route);
    assert.ok(html.includes(config.siteUrl),route);
    const title=/<title>([^<]+)<\/title>/.exec(html)?.[1];const description=/<meta name="description" content="([^"]+)">/.exec(html)?.[1];
    assert.ok(title&&description,route);assert.ok(!titles.has(title),`duplicate title: ${title}`);assert.ok(!descriptions.has(description),`duplicate description: ${description}`);titles.add(title);descriptions.add(description);
  }
});

test('unfinished guides are withheld from the deployed tree and preserved in the repository',()=>{
  assert.doesNotMatch(read('guides/index.html'),/noindex/);
  for(const slug of guideSlugs){
    // not deployed: dist is the only directory wrangler publishes
    assert.equal(existsSync(resolve(root,'guides',slug)),false,`${slug} must not be deployed`);
    // preserved: the rendered page stays in the repository, outside dist
    const kept=readFileSync(resolve(project,'content','withheld-guides',slug,'index.html'),'utf8');
    assert.match(kept,/\[TODO: Nora's reviewed copy\]/,`${slug} placeholder must be preserved`);
    // and nothing links to it from the published site
    assert.doesNotMatch(read('guides/index.html'),new RegExp(slug));
    assert.doesNotMatch(read('sitemap.xml'),new RegExp(`guides/${slug}`));
  }
  assert.ok(read('sitemap.xml').includes(`<loc>${new URL('guides/',config.siteUrl).href}</loc>`));
});

test('robots and sitemap are generated from the configured URL and real indexable routes',()=>{
  const robots=read('robots.txt').replaceAll('\r\n','\n');const sitemap=read('sitemap.xml');assert.equal(robots,`User-agent: *\nAllow: /\n\nSitemap: ${config.siteUrl}sitemap.xml\n`);assert.equal([...sitemap.matchAll(/<url>/g)].length,18);assert.ok(sitemap.includes('<loc>'+config.siteUrl+'work/kodinest.html</loc>'));assert.doesNotMatch(sitemap,/404\.html/);for(const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g))assert.ok(match[1].startsWith(config.siteUrl));
});

test('JSON-LD is valid and contains only approved Organization and Service facts',()=>{
  const structured=[];for(const file of pages())for(const match of readFileSync(file,'utf8').matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g))structured.push({file,value:JSON.parse(match[1])});
  assert.equal(structured.length,6);assert.deepEqual(new Set(structured.map(item=>item.value['@type'])),new Set(['Organization','Service']));
  for(const item of structured){const serial=JSON.stringify(item.value);for(const key of ['address','telephone','email','aggregateRating','review','founder','foundingDate','numberOfEmployees'])assert.ok(!serial.includes(`"${key}"`),`${item.file}: ${key}`);assert.equal(item.value['@context'],'https://schema.org')}
  const organization=structured.find(item=>item.value['@type']==='Organization')?.value;
  assert.equal(organization?.description,approvedOrganizationDescription);
  assert.doesNotMatch(organization.description,/\b(?:company|firm)\b/i);
  assert.equal(config.localBusinessAddress,'[TODO: address for LocalBusiness schema]');
});

test('built pages and metadata contain no superseded About or founder wording',()=>{
  for(const file of [...textFiles(root),...textFiles(resolve(project,'tests','fixtures'))]) {
    const html=readFileSync(file,'utf8');
    const route=relative(root,file);
    assert.doesNotMatch(html,supersededFounderWording,route);
    const outsideApprovedAbout=file===resolve(root,'index.html')
      ? html.replace("<p>NeuroNest is an independent brand in development. We take on a small number of projects at a time, and we tell you early if something is beyond what we can deliver well.</p>",'')
      : html;
    assert.doesNotMatch(outsideApprovedAbout,/independent brand in development/i,route);
  }
});

test('search verification stays disabled and published pages use the new domain',()=>{
  assert.equal(config.searchConsoleVerification,'[TODO: verification token]');
  for(const file of pages()) {
    const html=readFileSync(file,'utf8');
    assert.doesNotMatch(html,/<meta name="google-site-verification" content="\[TODO/);
    assert.doesNotMatch(html,/https?:\/\/bloggs254\.github\.io\/neuronest(?:\/|["'])/i,file);
  }
});

test('brand icons, manifest, social image and self-hosted fonts are complete',()=>{
  const files=[['social-preview.png',1200,630],['apple-touch-icon.png',180,180],['icon-192.png',192,192],['icon-512.png',512,512]];
  for(const [name,width,height] of files){const png=readFileSync(resolve(root,'assets/brand',name));assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),width);assert.equal(png.readUInt32BE(20),height)}
  assert.ok(existsSync(resolve(root,'assets/brand/favicon.ico')));assert.equal(JSON.parse(read('assets/brand/site.webmanifest')).icons.length,2);
  for(const font of ['inter-latin.woff2','plus-jakarta-sans-latin.woff2'])assert.ok(readFileSync(resolve(root,'assets/fonts',font)).length>1000);
  assert.ok(existsSync(resolve(root,'assets/fonts/Inter-OFL.txt')));assert.ok(existsSync(resolve(root,'assets/fonts/PlusJakartaSans-OFL.txt')));assert.match(read('assets/css/brand.css'),/font-display:\s*swap/);
});

test('header amber node has load, hover and scroll animations with reduced-motion gating',()=>{
  const css=read('assets/css/site.css');assert.match(css,/\.logo svg\{[^}]*overflow:visible/);assert.match(css,/\.logo \.amb\{animation:drop 1\.4s linear \.2s both\}/);assert.match(css,/\.logo:hover \.amb\{animation:hop 1s linear 1\}/);assert.match(css,/animation:drop 1\.4s linear \.2s both,catch linear/);assert.match(css,/animation-timeline:auto,--hero/);assert.match(css,/@media \(prefers-reduced-motion:no-preference\)/);assert.match(css,/\.logo \.amb\{transform-box:fill-box;transform-origin:50% 100%/);assert.doesNotMatch(css,/\.logo:hover svg|\.hero-n:hover/);for(const rule of css.matchAll(/\.logo:hover \.amb\{([^}]*)\}/g)){assert.match(rule[1],/animation:hop 1s linear 1/);assert.doesNotMatch(rule[1],/transform|scale|rotate/)}
});

test('contact publication is limited to the approved business address',()=>{
  assert.equal(existsSync(resolve(root,'.well-known/security.txt')),false);
  for(const file of pages()){const t=readFileSync(file,'utf8');assert.doesNotMatch(t,/neuronest@gmail\.com/i,file);for(const m of t.matchAll(/href="(tel:[^"]+)"/gi))assert.equal(m[1],'tel:+254747700610',`unapproved call link in ${file}`);for(const m of t.matchAll(/href="(https:\/\/wa\.me\/[^"]+)"/gi))assert.equal(m[1],'https://wa.me/254747700610',`unapproved WhatsApp link in ${file}`);for(const m of t.matchAll(/mailto:([^"?]+)/gi))assert.equal(m[1].toLowerCase(),'hello@neuronest.co.ke',`unapproved contact address in ${file}`);}
});
