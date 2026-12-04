import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/Joe/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/package.json');
const { chromium }=require('playwright');
const base=process.env.REVIEW_BASE_URL||'http://127.0.0.1:4173/';
const out=process.env.REVIEW_OUTPUT_DIR||path.join(root,'docs','about-copy-evidence');
await mkdir(out,{recursive:true});

const browser=await chromium.launch({executablePath:process.env.REVIEW_BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const results=[];
for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  const response=await page.goto(base,{waitUntil:'networkidle'});
  const about=page.locator('#about');
  await about.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  const metrics=await about.evaluate(section=>({
    heading:section.querySelector('h2')?.textContent,
    paragraphs:[...section.querySelectorAll('.founder-copy > p')].map(node=>node.textContent),
    pageOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    sectionOverflow:section.scrollWidth-section.clientWidth
  }));
  await about.screenshot({path:path.join(out,`about-${width}.png`)});
  const faq=page.locator('#faq');
  const aiQuestion=faq.getByText('Do you use AI to build websites?',{exact:true});
  await aiQuestion.click();
  const faqMetrics=await faq.evaluate(section=>({
    secondQuestion:section.querySelectorAll('summary')[1]?.textContent,
    answerVisible:section.querySelectorAll('details')[1]?.open===true,
    overflow:section.scrollWidth-section.clientWidth
  }));
  await faq.screenshot({path:path.join(out,`faq-${width}.png`)});
  results.push({width,status:response?.status(),errors,...metrics,faq:faqMetrics});
  await page.close();
}
await browser.close();
await writeFile(path.join(out,'browser-results.json'),JSON.stringify(results,null,2));
if(results.some(result=>result.status!==200||result.errors.length||result.pageOverflow>1||result.sectionOverflow>1||result.heading!=='About NeuroNest'||result.paragraphs.length!==4||result.faq.secondQuestion!=='Do you use AI to build websites?'||!result.faq.answerVisible||result.faq.overflow>1))process.exitCode=1;
console.log(JSON.stringify(results,null,2));
