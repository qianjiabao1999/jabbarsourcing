// 仅使用本机绘制的样图和内存中的双页 PDF，不发送表单或读用户资料。
import { chromium, webkit, firefox } from 'playwright';
import { recognitionCases } from './qa-store-cad.mjs';
import { stockCases } from './qa-store-stock.mjs';
import { plannerUpgrades, multiTabDrafts } from './qa-store-upgrades.mjs';
import { quoteEntrances, repeatedQuotes, adjustJourney } from './qa-store-editor.mjs';
import { quoteHandoff, openingCases, geometryCases, cropCase, rackCases, selectionCases } from './qa-store-journey.mjs';
import { plannerCart, foldedCart, areaActions } from './qa-store-cart.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const base=new URL(process.env.BASE_URL||'http://127.0.0.1:4173').origin;
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(base).hostname));
const locales=['zh','en','es','ar','fr','pt','ru','de','it','tr'];
const engine=process.env.PLANNER_ENGINE||'chromium';
const type={chromium,webkit,firefox,chrome:chromium}[engine];
const browser=await type.launch(engine==='chrome'?{channel:'chrome'}:{});
const problems=[];
function pdf(){
 const stream=['0 0 0 RG 6 w 240 34 m 28 34 l 28 424 l 525 424 l 525 34 l 315 34 l S','0 0 0 rg 124 230 17 17 re f','260 180 18 18 re f'].join('\n')+'\n';
 const entries=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 550 456] /Resources << >> /Contents 4 0 R >>',
  '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 550 456] /Resources << >> /Contents 4 0 R >>'];
 const offsets=[];let content='%PDF-1.4\n';
 entries.forEach((e,i)=>{offsets.push(content.length);content+=i+1+' 0 obj\n'+e+'\nendobj\n'});
 const at=content.length;
 content+='xref\n0 '+(entries.length+1)+'\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(entries.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n';
 return Buffer.from(content,'ascii');
}
async function download(p,selector){
 const [d]=await Promise.all([p.waitForEvent('download'),p.locator(selector).click()]);
 assert(!d.suggestedFilename().includes('no-public-name'));
 return readFile(await d.path());
}
async function exercise(locale,width,height){
 const label=engine+' '+locale+' '+width;
 const prefix=locale==='zh'?'/':'/'+locale+'/';
 const p=await browser.newPage({viewport:{width,height},isMobile:width<900&&engine!=='firefox',hasTouch:width<900,acceptDownloads:true,serviceWorkers:'block',reducedMotion:'reduce'});
 p.setDefaultTimeout(22000);
 const $=id=>p.locator('#'+id);
 const click=id=>$(id).click();
 const close=async id=>{await $(id).locator('[data-close]').click();await $(id).waitFor({state:'hidden'})};
 const read=async id=>($(id).textContent());
 const via=async id=>{await click('export');return download(p,'[data-out="'+id+'"]')};
 const marks=[];
 await p.addInitScript(()=>Object.defineProperty(navigator,'globalPrivacyControl',{value:true,configurable:true}));
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(['data:','blob:','about:'].includes(u.protocol))return r.continue();
  if(u.origin!==base||r.request().method()!=='GET'||r.request().postData()!=null){
   problems.push(label+' 非静态请求 '+u.pathname.slice(0,60));return r.abort();
  }
  if(u.pathname==='/api/consent-region')return r.fulfill({json:{policy:'quiet-denied',gpc:true}});
  marks.push(u.pathname+u.search);
  return r.continue();
 });
 p.on('pageerror',e=>problems.push(label+' '+e.message));
 p.on('response',r=>{if(r.status()>=400)problems.push(label+' HTTP '+r.status()+' '+new URL(r.url()).pathname)});
 const typography=async fields=>p.evaluate(fs=>fs.map(selector=>{
  const c=getComputedStyle(document.querySelector(selector));
  return [c.fontFamily,c.fontWeight,c.webkitFontSmoothing];
 }),fields);
 const fit=async()=>{
  const fail=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open], .head, .guide, .toolbar, .meter, .intro-actions, .planner-footer')]
   .filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className||e.localName));
  assert.deepEqual(fail,[],label+' 横向溢出 '+fail.join(','));
 };
 try{
  await p.goto(base+prefix);
  assert(!marks.some(x=>x.startsWith('/assets/store-planner/')&&!x.endsWith('.webp')),label+' 首页抢载模型');
  const fonts=await typography(['body','h1','#services-title','.company-metric-number','.inquiry-entry-button']);
  const entry=p.locator('.planner-entry');
  assert.equal(await entry.getAttribute('href'),'store-planner/');
  marks.length=0;
  await Promise.all([p.waitForURL(base+prefix+'store-planner/'),entry.click()]);
  await p.waitForFunction(()=>!document.querySelector('main').inert);
  await fit();
  assert.deepEqual(await typography(['body','h1','h2','.meter strong','#upload']),fonts,label+' 原站字体变更');
  const [pageFont,bodyFont,copyFont]=await typography(['html','body','.local-info']);
  assert.equal(pageFont[0],bodyFont[0],label+' 画布与正文的字族不同');
  assert.equal(copyFont[0],bodyFont[0],label+' 正文字体未继承');
  assert.equal(await p.locator('html').getAttribute('dir'),locale==='ar'?'rtl':'ltr');
  assert.equal(await p.locator('header .locale').inputValue(),locale);
  assert.equal(await p.locator('footer a.main').getAttribute('href'),prefix+'inquiry/');
  assert.equal(await read('wall-n'),'27');
  assert.equal(await read('isle-n'),'9');
  assert.equal(await read('cash-n'),'1');
  // 有柱示例缩至 8 ㎡ 会阻挡入口；回车触发失焦时不能吞掉警告或覆盖旧方案。
  const messages=JSON.parse(await read('messages'));
  await quoteEntrances(p,fit);
  if(locale==='zh'&&width===390)await repeatedQuotes(p);
  // 初始页按面积新建无柱空场，只有明确选择双柱示例时才会缩放原柱。
  await $('area').fill('10000.01');assert.equal(await read('area-info'),messages.areaHelp);
  assert(await $('quote-plan').isDisabled()&&await $('export').isDisabled());
  await $('area').fill('8');await $('area').press('Enter');
  assert.equal(await $('area').inputValue(),'8');
  assert.equal(await read('area-info'),'');
  assert(await $('quote-plan').isEnabled());
  const auto=JSON.parse((await via('project')).toString());
  assert(auto.options.areaOnly&&auto.options.smart&&auto.options.area===8);
  assert.deepEqual(auto.plan.blocks,[]);assert(auto.assignments.length>0);
  await p.waitForFunction(t=>document.querySelector('#draft-open').textContent===t,messages.draftReady);
  await click('samples');await p.locator('#sample-list button').first().click();
  await $('area').fill('8');await $('area').press('Enter');
  assert.equal(await $('area').inputValue(),'120');
  assert.equal(await read('area-info'),messages.obstruction);
  assert(await $('export').isDisabled()&&await $('quote-plan').isDisabled());
  assert.equal(await read('wall-n'),'27');
  assert.equal(await read('isle-n'),'9');
  await $('area').press('Escape');
  assert.equal(await read('area-info'),'');
  await $('area').fill('0');
  assert(await $('export').isDisabled()&&await $('quote-plan').isDisabled());
  await click('restore-area');
  assert.equal(await $('area').inputValue(),'120');
  assert(await $('export').isEnabled()&&await $('quote-plan').isEnabled());
  const has3d=await $('view').isVisible();
  if(!has3d)assert(await $('fallback').isVisible());
  await click('details-button');
  assert.equal(await p.locator('#parts table:first-child tr').count(),8);
  assert.match(await read('parts-tip'),/336/);
  await fit();await close('details');
  if(has3d){
   await p.locator('[data-view=inside]').click();
   await p.locator('[data-walk=forward]').click();
   await p.locator('[data-view=orbit]').click();
  }
  await p.locator('[data-view=plan]').click();
  assert(await $('flat').isVisible());
  await stockCases(p,{via,download,messages,fit,full:['zh','ar'].includes(locale)});
  await click('samples');await fit();
  const picture=await download(p,'#sample-download');
  await close('samples-dlg');
  const start=marks.length;
  assert(!marks.some(x=>x.includes('/pdf-')),label+' 提前加载 PDF');
  await $('file').setInputFiles({name:'no-public-name.png',mimeType:'image/png',buffer:picture});
  await $('edit').waitFor();await fit();
  assert.equal(await $('target').inputValue(),'');
  await click('apply');assert.match(await read('edit-msg'),/8/);
  await $('target').fill(locale==='ar'?'١٢٨٫٥':'128,5');
  await click('apply');await $('edit').waitFor({state:'hidden'});
  assert.equal(await $('area').inputValue(),'128.5');
  await $('fronts').selectOption('hook');
  const data=await via('project');
  const saved=JSON.parse(data.toString());
  assert.equal(saved.options.area,128.5);
  assert.equal(saved.options.fronts,'hook');
  assert(!/no-public-name|data:image|data:application/.test(data.toString()));
  assert.deepEqual(Object.keys(saved.plan).sort(),['blocks','door','outline']);
  assert(saved.assignments.some(v=>v[2]==='real_hook'));
  await click('samples');await p.locator('#sample-list button').last().click();
  assert.equal(await $('area').inputValue(),'54');
  // 无柱店型可用相同面积，验证正常改动和下限。
  await $('area').fill('８．００');await $('area').press('Enter');
  assert.equal(await read('area-info'),'');
  assert.equal(await read('wall-n'),'5');
  assert.equal(await read('isle-n'),'0');
  await $('project-file').setInputFiles({name:'project.json',mimeType:'application/json',buffer:data});
  await p.waitForFunction(()=>document.getElementById('area').value==='128.5');
  const after=JSON.parse((await via('project')).toString());
  for(const k of ['options','assignments','custom'])assert.deepEqual(after[k],saved[k]);
  assert.deepEqual(marks.slice(start),[],label+' 图片导入和恢复不可联网');
  if(['zh','en','ar'].includes(locale)){
   await $('file').setInputFiles({name:'no-public-name.pdf',mimeType:'application/pdf',buffer:pdf()});
   await $('edit').waitFor();assert.match(await read('scan-status'),/2/);
   await $('target').fill('96');
   await click('apply');await $('edit').waitFor({state:'hidden'});
   assert.equal(await $('area').inputValue(),'96');
   assert(marks.slice(start).every(x=>/^\/assets\/store-planner\/pdf-(?:worker-)?[\d.]+\.js$/.test(x)),label+' PDF 只可加载同源解析器');
   assert((await via('plan')).byteLength>400);
  }
  await fit();
  await quoteHandoff(p,{base,prefix,messages,fit,label});
  if(locale==='zh'){
   await openingCases(p,via);
   await cropCase(p,via);
   if(width===1440)await rackCases(p,via);
   await adjustJourney(p,{via,fit,has3d,messages});
   if(width===390)await plannerUpgrades(p,{via,fit,has3d,messages});
  }
  console.log('%s：入口、原站字体、七款、%s、导入、恢复和报价交接通过',label,has3d?'3D':'平面回退');
  return has3d;
 }finally{await p.close()}
}
try{
 const group=process.env.PLANNER_VIEW||'all';
 assert(['phone','desktop','all'].includes(group));
 const sizes=[];
 if(group!=='desktop'){
  await selectionCases(browser,base);
  await plannerCart(browser,base);
  await foldedCart(browser,base);
  await areaActions(browser,base);
  await geometryCases(browser);
  sizes.push([390,844]);
 }
 if(group!=='phone'){
  await recognitionCases(browser,base);
  await multiTabDrafts(browser,base);
  sizes.push([1440,900]);
 }
 let count=0;
 for(const size of sizes){
  for(const code of locales)if(await exercise(code,...size))count++;
 }
 assert.deepEqual(problems,[]);
 console.log('完成 %d 组，其中 3D 可用 %d 组。',sizes.length*locales.length,count);
}finally{await browser.close()}
