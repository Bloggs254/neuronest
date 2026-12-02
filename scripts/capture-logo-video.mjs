import { createRequire } from 'node:module';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire('C:/Users/Joe/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const { chromium }=require('playwright');
const base=process.env.REVIEW_BASE_URL||'http://127.0.0.1:4217/';
const out=path.join(root,'docs','m3-2d-logo-evidence');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const results=[];

for(const viewport of [{name:'desktop',width:1280,height:720},{name:'mobile',width:390,height:844}]){
  const context=await browser.newContext({viewport:{width:viewport.width,height:viewport.height},recordVideo:{dir:out,size:{width:viewport.width,height:viewport.height}}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  await page.goto(base,{waitUntil:'load'});
  await page.evaluate(()=>scrollTo(0,0));
  const metrics=await page.evaluate(()=>new Promise(resolve=>{
    const selectors=['.signal-right','.signal-diagonal','.signal-left'];
    const maxOpacity=Object.fromEntries(selectors.map(selector=>[selector,0]));
    const intervals=[];let started;let previous;
    const tick=now=>{
      if(started===undefined){started=now;previous=now}
      else{intervals.push(now-previous);previous=now}
      for(const selector of selectors)maxOpacity[selector]=Math.max(maxOpacity[selector],Number(getComputedStyle(document.querySelector(selector)).opacity));
      if(now-started<7200)requestAnimationFrame(tick);
      else{
        const sorted=[...intervals].sort((a,b)=>a-b);
        resolve({frames:intervals.length,averageInterval:intervals.reduce((sum,value)=>sum+value,0)/intervals.length,p95Interval:sorted[Math.floor(sorted.length*.95)]||0,longFrames:intervals.filter(value=>value>34).length,maxOpacity,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth});
      }
    };
    requestAnimationFrame(tick);
  }));
  const video=page.video();
  await context.close();
  const originalVideo=await video.path();
  const savedVideo=path.join(out,`${viewport.name}-logo-sequence.webm`);
  await video.saveAs(savedVideo);
  if(path.resolve(originalVideo)!==path.resolve(savedVideo))await unlink(originalVideo);
  if(errors.length||metrics.overflow>1||Object.values(metrics.maxOpacity).some(value=>value<.45))throw new Error(`${viewport.name} sequence failed: ${JSON.stringify({errors,metrics})}`);
  results.push({...viewport,errors,metrics});
}

await browser.close();
await writeFile(path.join(out,'video-metrics.json'),JSON.stringify({capturedAt:new Date().toISOString(),results},null,2));
console.log(JSON.stringify(results,null,2));
