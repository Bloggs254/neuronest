import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire('C:/Users/Joe/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const { chromium }=require('playwright');
const base=process.env.REVIEW_BASE_URL||'http://127.0.0.1:4216/';
const out=path.join(root,'docs','m3-2d-logo-evidence');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const frames=[];

async function captureFrame(label,atMs){
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  await page.goto(base,{waitUntil:'load'});
  await page.evaluate(()=>scrollTo(0,0));
  await page.waitForTimeout(atMs);
  const values=await page.evaluate(()=>Object.fromEntries(['.hero-vis','.hero-n','.n-draw','.nd1','.nd2','.nd3','.landing-pulse','.signal-right','.signal-diagonal','.signal-left','.node','.pkt'].map(selector=>{
    const style=getComputedStyle(document.querySelector(selector));
    return [selector,{opacity:Number(style.opacity),transform:style.transform,strokeDashoffset:style.strokeDashoffset,animationName:style.animationName,animationDuration:style.animationDuration,animationDelay:style.animationDelay,animationFillMode:style.animationFillMode}];
  })));
  if(atMs<1500&&['.landing-pulse','.signal-right','.signal-diagonal','.signal-left','.node','.pkt'].some(selector=>values[selector].opacity!==0))throw new Error(`Hero amber appeared early at ${atMs}ms`);
  if(errors.length)throw new Error(`Browser errors at ${atMs}ms: ${errors.join('; ')}`);
  const clip=await page.locator('.hero-vis').boundingBox();
  if(!clip)throw new Error(`Hero visual has no capture bounds at ${atMs}ms`);
  await page.screenshot({path:path.join(out,`${label}.png`),clip});
  frames.push({label,atMs,values,errors});
  await page.close();
}

for(const [label,atMs] of [
  ['01-0.3s-nodes',300],
  ['02-0.8s-connect',800],
  ['03-1.2s-lines',1200],
  ['04-1.6s-ball-drop',1600],
  ['05-2.2s-landing-pulse',2200],
  ['06-3.2s-hop-dot',3200],
  ['07-3.6s-right-signal',3600],
  ['08-4.2s-diagonal-signal',4200],
  ['09-4.8s-left-signal',4800]
])await captureFrame(label,atMs);

const hover=await browser.newPage({viewport:{width:1280,height:900}});
await hover.goto(base,{waitUntil:'load'});
await hover.waitForTimeout(1800);
await hover.locator('.logo').hover();
await hover.waitForTimeout(80);
const hoverState=await hover.evaluate(()=>{
  const svg=getComputedStyle(document.querySelector('.logo svg'));
  const amb=getComputedStyle(document.querySelector('.logo .amb'));
  return {svgTransform:svg.transform,ambAnimation:amb.animationName,ambTransform:amb.transform};
});
if(hoverState.svgTransform!=='none'||hoverState.ambAnimation!=='hop')throw new Error(`Unexpected header hover state: ${JSON.stringify(hoverState)}`);
await hover.locator('.logo').screenshot({path:path.join(out,'10-header-hover-bounce.png')});
frames.push({label:'10-header-hover-bounce',atMs:1880,values:hoverState});
await hover.close();

const heroHover=await browser.newPage({viewport:{width:1280,height:900}});
await heroHover.goto(base,{waitUntil:'load'});
await heroHover.waitForTimeout(4200);
await heroHover.locator('.hero-n').hover();
await heroHover.waitForTimeout(80);
const heroHoverState=await heroHover.evaluate(()=>{
  const hero=getComputedStyle(document.querySelector('.hero-n'));
  return {transform:hero.transform,cursor:hero.cursor};
});
if(heroHoverState.transform!=='none'||heroHoverState.cursor==='pointer')throw new Error(`Unexpected hero hover state: ${JSON.stringify(heroHoverState)}`);
await heroHover.locator('.hero-vis').screenshot({path:path.join(out,'11-hero-hover-still.png')});
frames.push({label:'11-hero-hover-still',atMs:4280,values:heroHoverState});
await heroHover.close();

const reduced=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
const reducedPage=await reduced.newPage();
await reducedPage.goto(base,{waitUntil:'load'});
const reducedState=await reducedPage.evaluate(()=>({
  heroAnimation:getComputedStyle(document.querySelector('.hero-n')).animationName,
  nodeAnimation:getComputedStyle(document.querySelector('.node')).animationName,
  nodeOpacity:getComputedStyle(document.querySelector('.node')).opacity,
  pktDisplay:getComputedStyle(document.querySelector('.pkt')).display,
  pulseOpacity:getComputedStyle(document.querySelector('.landing-pulse')).opacity,
  signalOpacity:getComputedStyle(document.querySelector('.signal-right')).opacity
}));
if(reducedState.heroAnimation!=='none'||reducedState.nodeAnimation!=='none'||reducedState.nodeOpacity!=='1'||reducedState.pktDisplay!=='none'||reducedState.pulseOpacity!=='0'||reducedState.signalOpacity!=='0')throw new Error(`Unexpected reduced-motion state: ${JSON.stringify(reducedState)}`);
await reducedPage.locator('.hero-vis').screenshot({path:path.join(out,'12-reduced-motion-still.png')});
frames.push({label:'reduced-motion',atMs:0,values:reducedState});
await reduced.close();

const mobile=await browser.newPage({viewport:{width:390,height:844}});
const mobileErrors=[];
mobile.on('pageerror',error=>mobileErrors.push(error.message));
mobile.on('console',message=>{if(message.type()==='error')mobileErrors.push(message.text())});
await mobile.goto(base,{waitUntil:'load'});
await mobile.waitForTimeout(3200);
const mobileState=await mobile.evaluate(()=>{
  const node=document.querySelector('.hero-vis .node').getBoundingClientRect();
  const copy=document.querySelector('.hero-copy p').getBoundingClientRect();
  const overlaps=node.left<copy.right&&node.right>copy.left&&node.top<copy.bottom&&node.bottom>copy.top;
  return {overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,overlaps,signalOpacity:getComputedStyle(document.querySelector('.signal-right')).opacity};
});
if(mobileErrors.length||mobileState.overflow>1||mobileState.overlaps)throw new Error(`Unexpected mobile state: ${JSON.stringify({mobileErrors,mobileState})}`);
await mobile.screenshot({path:path.join(out,'13-mobile-390.png'),fullPage:false});
frames.push({label:'13-mobile-390',atMs:3200,values:{...mobileState,errors:mobileErrors}});
await mobile.close();

await browser.close();
await writeFile(path.join(out,'frame-states.json'),JSON.stringify({capturedAt:new Date().toISOString(),frames},null,2));
console.log(`Captured and timing-checked ${frames.length-1} requested states plus reduced motion.`);
