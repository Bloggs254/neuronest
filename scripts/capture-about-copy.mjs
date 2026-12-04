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
for(const width of [360,390,1280]){
  const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  const response=await page.goto(base,{waitUntil:'networkidle'});
  const contact=page.getByRole('banner').getByRole('link',{name:'Contact',exact:true});
  const menu=page.getByRole('button',{name:'Menu',exact:true});
  const topContact=await contact.boundingBox();
  const topMenu=width<=960?await menu.boundingBox():null;
  const sameRow=width>960||Boolean(topMenu&&topContact&&Math.abs(topMenu.y-topContact.y)<1);
  const contactFits=Boolean(topContact&&topContact.x>=0&&topContact.x+topContact.width<=width&&topContact.height>=44);
  if(width!==360)await page.locator('.hero').screenshot({path:path.join(out,`hero-${width}.png`),animations:'disabled'});
  const about=page.locator('#about');
  await about.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  const metrics=await about.evaluate(section=>({
    heading:section.querySelector('h2')?.textContent,
    paragraphs:[...section.querySelectorAll('.founder-copy > p')].map(node=>node.textContent),
    pageOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    sectionOverflow:section.scrollWidth-section.clientWidth
  }));
  const purpose=page.locator('.about-purpose');
  const layout=await about.evaluate(section=>{
    const rect=selector=>section.querySelector(selector).getBoundingClientRect();
    const copy=rect('.founder-copy'), glance=rect('.about-glance');
    const mission=rect('.about-purpose article:first-child'), vision=rect('.about-purpose article:last-child');
    return {glanceBelow:glance.top>=copy.bottom,glanceLeft:glance.right<=copy.left,cardsStacked:vision.top>=mission.bottom,cardsAligned:Math.abs(vision.top-mission.top)<1,cardsBelow:mission.top>=Math.max(copy.bottom,glance.bottom)};
  });
  if(width!==360){
    await about.screenshot({path:path.join(out,`about-${width}.png`)});
    await purpose.screenshot({path:path.join(out,`mission-vision-${width}.png`)});
  }
  const faq=page.locator('#faq');
  const websiteQuestion=faq.getByText('Who builds my website?',{exact:true});
  await websiteQuestion.click();
  const faqMetrics=await faq.evaluate(section=>({
    secondQuestion:section.querySelectorAll('summary')[1]?.textContent,
    answerVisible:section.querySelectorAll('details')[1]?.open===true,
    overflow:section.scrollWidth-section.clientWidth
  }));
  if(width!==360)await faq.screenshot({path:path.join(out,`faq-${width}.png`)});
  const stickyHeader=page.locator('.site-header');
  const stickyContact=await contact.boundingBox();
  const headerHeight=(await stickyHeader.boundingBox())?.height;
  const contactVisibleOnScroll=Boolean(stickyContact&&stickyContact.y>=0&&stickyContact.y+stickyContact.height<=headerHeight);
  if(width!==360)await stickyHeader.screenshot({path:path.join(out,`header-${width}.png`)});
  if(width<=960)await menu.click();
  await contact.click();
  const contactReached=new URL(page.url()).hash==='#contact';
  const menuClosed=width>960||await menu.getAttribute('aria-expanded')==='false';
  results.push({width,status:response?.status(),errors,...metrics,faq:faqMetrics,layout,sameRow,contactFits,headerHeight,contactVisibleOnScroll,contactReached,menuClosed});
  await page.close();
}
await browser.close();
await writeFile(path.join(out,'browser-results.json'),JSON.stringify(results,null,2));
for(const result of results){
  const {width,layout,faq}=result;
  const expectedLayout=layout.cardsBelow&&(width<=760
    ? layout.glanceBelow&&layout.cardsStacked
    : layout.glanceLeft&&layout.cardsAligned);
  if(result.status!==200||result.errors.length||result.pageOverflow>1||result.sectionOverflow>1||
    result.heading!=='About NeuroNest'||result.paragraphs.length!==4||faq.secondQuestion!=='Who builds my website?'||
    !faq.answerVisible||faq.overflow>1||!expectedLayout||!result.sameRow||!result.contactFits||
    !result.contactVisibleOnScroll||!result.contactReached||!result.menuClosed)process.exitCode=1;
}
console.log(JSON.stringify(results,null,2));
