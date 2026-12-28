// 无客户资料的合成临界案例；只读报价核对框，绝不发送询价。
import assert from 'node:assert/strict';

// 仅清理本测试独占的浏览器上下文。刷新或存储降级后允许保留独立副本；
// 每次删除都要核对其余草稿，不能把异步重绘时短暂的空列表当成删除成功。
async function deleteTestDrafts(p){
 const cards=p.locator('#draft-list>div'),titles=cards.locator('strong');
 await titles.first().waitFor();
 const remaining=await titles.allTextContents();
 assert(remaining.length>0);
 assert.equal(new Set(remaining).size,remaining.length);
 while(remaining.length>1){
  await cards.first().locator('.action').click();
  remaining.shift();
  await p.waitForFunction(n=>document.querySelectorAll('#draft-list>div').length===n,remaining.length);
  assert.deepEqual(await titles.allTextContents(),remaining);
 }
 await p.locator('#draft-list .action').first().click();
 await p.locator('#draft-list>div').waitFor({state:'detached'});
}

function boundary(extra){
 const plan={outline:[[777.5,129.5],[777.5,629.5],[139.5,629.5],[139.5,129.5]],blocks:[],
  door:{edge:1,t:.5011755485893417,ratio:.16927899686520376,extra:[]}};
 const options={area:31.9,theme:0,spacing:1.2,style:'modern',direction:'along',walls:true,cash:true,exhibits:true,series:'real',fronts:'mix'};
 const assignments=[
  ['wall-0-0',0,'real_display'],['wall-0-1',0,'real_hook'],['wall-2-0',4,'real_display'],['wall-2-1',4,'real_hook'],
  ['wall-2-2',4,'real_display'],['wall-2-3',5,'real_display'],['wall-3-1',0,'real_display'],['wall-3-2',0,'real_display'],
  ['wall-3-3',2,'real_hook'],['wall-3-4',2,'real_display'],['island-0',2,'real_center']
 ];
 const model={format:'jabbar.store',version:'1.0.0',plan,options,assignments,manual:[],custom:{},meshes:{}};
 if(extra){
  assignments.push(['extra-1',4,'real_center']);
  model.manual.push('extra-1');
  model.placements={dropped:[],rows:[['extra-1','real_center',4,[-1.65,-1.2],[1,0]]]};
 }
 return model;
}
// 120 ㎡七款示例：用真实刷新和界面柜号区分主动查柜、普通浏览和净距复核。
async function resumeRackViews(p,messages){
 const reload=async mode=>{
  await p.reload();
  await p.waitForFunction(()=>!document.querySelector('main').inert);
  assert.equal(await p.textContent('#draft-event'),messages.viewResumed);
  assert.equal(await p.getAttribute('#preview','data-mode'),mode);
 };
 const checkRack=async number=>{
  await p.click('#jump-open');
  assert.equal(await p.inputValue('#jump-number'),String(number),'查柜和漫游的目标柜号须一致');
  await p.click('#navigator [data-close]');
 };
 const selected=()=>p.locator('#spots [data-spot][aria-pressed=true]').allTextContents();
 const walk=()=>p.click('[data-view=inside]');
 await walk();
 const entry=await selected();
 assert.equal(entry.length,1);
 for(const [number,mode] of [[28,'plan'],[31,'orbit']]){
  await p.click('#jump-open');await p.fill('#jump-number',String(number));await p.click('#jump-'+mode);
  await checkRack(number);await reload(mode);
  await walk();await checkRack(number);
  assert.notDeepEqual(await selected(),entry,'明确查柜后刷新再漫游不能回到入口');
 }
 const near=await selected();
 await reload('inside');assert.deepEqual(await selected(),near);await checkRack(31);
 // 同一个 #31，从漫游切回平面或由净距选中时，都不是新的查柜指令。
 await p.click('[data-view=plan]');await reload('plan');
 await walk();assert.deepEqual(await selected(),entry,'普通浏览不能自动跳到上次查柜');
 for(const [id,number] of [['locate-aisle',35],['locate-gap',31]]){
  await p.click('#'+id);const label=await p.textContent('#notes');
  assert(label.startsWith('#'+number+' '));
  await reload('plan');
  assert.equal(await p.getAttribute('#'+id,'aria-current'),'location');
  assert.equal(await p.getAttribute('#flat','aria-label'),label);
  assert.equal(await p.textContent('#notes'),label);
  await walk();assert.deepEqual(await selected(),entry,'净距定位不能触发查柜');
  assert(await p.isHidden('#notice'),'净距复核不应误报无可达近景');
 }
 await p.click('[data-view=orbit]');
}

export async function plannerUpgrades(p,{via,messages,fit,has3d}){
 const upload=async model=>{
  await p.setInputFiles('#project-file',{name:'no-public-name.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(model))});
  await p.waitForFunction(()=>!document.querySelector('#open-project').disabled);
 };
 const ask=d=>d.accept();
 p.on('dialog',ask);
 const choose=async n=>{await p.click('#samples');await p.locator('#sample-list button').nth(n).click()};
 try{
  for(const extra of [false,true]){
   const original=boundary(extra);
   await upload(original);
   assert(await p.isHidden('#file-alert'));
   assert.equal(await p.inputValue('#area'),'31.9');
   await p.click('#calibrate');await p.click('#apply');
   const restored=JSON.parse((await via('project')).toString());
   // 旧版 4 为已下架品类。迁移后柜号、柜型及手动坐标必须保持，不能误订新版 4 的文具。
   assert.equal(restored.version,'1.1.0');
   original.manual=original.assignments.filter(([id,cat])=>cat===4||original.manual.includes(id)).map(([id])=>id);
   for(const row of original.assignments)if(row[1]===4)row[1]=6;
   if(extra)original.placements.rows[0][2]=6;
   for(const key of ['plan','assignments','manual','placements','options'])assert.deepEqual(restored[key],original[key],key);
  }
  const storefront=boundary(false);
  storefront.version='1.1.0';
  storefront.plan.windows=[{edge:3,t:.53,ratio:.22}];
  await upload(storefront);
  await p.click('#calibrate');await p.selectOption('#entry-pick','-2');
  assert.equal(await p.textContent('#width-name'),messages.windowWidth);
  assert(await p.isDisabled('#door-width'));
  assert(Math.abs(Number(await p.inputValue('#door-width'))-1.4)<.02);
  assert.equal(await p.inputValue('#glass-use'),'free');
  await p.selectOption('#glass-use','low');await p.fill('#sill','3.5');
  await p.click('#apply');assert(await p.isVisible('#edit'));
  assert.equal(await p.textContent('#edit-msg'),messages.sillRange);
  assert.equal(await p.getAttribute('#sill','aria-invalid'),'true');
  await p.fill('#sill','١٫٢');assert.equal(await p.getAttribute('#sill','aria-invalid'),'false');
  await p.selectOption('#glass-use','free');
  await p.click('#window-role');assert.equal(await p.inputValue('#entry-pick'),'1');
  assert.equal(await p.textContent('#width-name'),messages.doorWidth);
  assert(await p.isEnabled('#door-width'));
  await p.click('#window-role');assert.equal(await p.inputValue('#entry-pick'),'-2');
  await p.click('#apply');
  const again=JSON.parse((await via('project')).toString());
  assert.equal(again.plan.windows[0].edge,3);
  assert(Math.abs(again.plan.windows[0].ratio-.22)<1e-6);
  assert.deepEqual(again.assignments,storefront.assignments);
  const invalid=boundary(false);invalid.assignments[1]=invalid.assignments[0];
  await upload(invalid);await p.locator('#file-alert').waitFor();
  for(const id of ['quote-plan','quote-list','quote-details','quote-preview-cta','export','movie'])assert(await p.isDisabled('#'+id));
  assert.equal(await p.getAttribute('footer .main','aria-disabled'),'true');
  await p.reload();await p.waitForFunction(()=>!document.querySelector('main').inert);
  await p.locator('#keep-plan').waitFor();
  for(const id of ['quote-plan','quote-list','quote-details','quote-preview-cta','export','movie'])assert(await p.isDisabled('#'+id));
  assert.equal(await p.getAttribute('footer .main','aria-disabled'),'true');
  await p.click('#keep-plan');assert(await p.isEnabled('#quote-plan'));
  assert(await p.isEnabled('#export'));
  await choose(0);
  await p.click('#calibrate');await p.fill('#target','8');await p.click('#apply');
  assert.equal(await p.textContent('#edit-msg'),messages.obstruction);
  await p.click('#locate-block');assert(await p.isEnabled('#blue-minus'));
  assert(await p.isVisible('#edit'));assert.equal(await p.textContent('#edit-msg'),messages.obstruction);
  await p.fill('#target','120');assert(await p.isHidden('#locate-block'));
  await p.keyboard.press('Escape');await p.locator('#edit').waitFor({state:'hidden'});
  await p.uncheck('#show-pegs');
  const hiddenPegs=JSON.parse((await via('project')).toString());
  assert.equal(hiddenPegs.options.showPegs,false);
  await p.check('#show-pegs');await upload(hiddenPegs);
  assert(!await p.isChecked('#show-pegs'));await p.check('#show-pegs');
  await p.click('#add-rack');await p.click('#rotate-rack');
  await p.press('#position-map','ArrowRight');
  const coords=await p.textContent('#position-values');
  await p.selectOption('#position-model','real_round');assert.equal(await p.textContent('#position-values'),coords);
  await p.selectOption('#position-model','real_center');assert.equal(await p.textContent('#position-values'),coords);
  await p.click('#place-rack');await p.locator('#position').waitFor({state:'hidden'});
  const readCount=async()=>Number(await p.textContent('#isle-n'))+Number(await p.textContent('#wall-n'));
  assert.equal(await readCount(),37);
  await p.fill('#area','24');await p.waitForTimeout(710);
  assert.equal(await p.inputValue('#area'),'24');assert.equal(await readCount(),37);
  assert(await p.isDisabled('#quote-plan'));
  await p.click('#restore-area');
  const saved=async()=>{
   try{
    await p.waitForFunction(text=>document.querySelector('#draft-open').textContent===text,messages.draftReady);
   }catch(e){
    const hint=await p.textContent('#draft-open');
    throw Error('未确认写入草稿：'+hint,{cause:e});
   }
  };
  await saved();
  await p.reload();
  await p.waitForFunction(()=>!document.querySelector('main').inert);
  assert.equal(await readCount(),37);
  // 暂存中的新面积不能被陈列编辑清空；快捷面板复用同一份表单。
  await p.fill('#area','135');await p.click('#quick-stock');
  await p.locator('#stock-list section .bare').first().click();
  await p.selectOption('#shelf-cat',(await p.inputValue('#shelf-cat'))==='1'?'2':'1');
  assert.equal(await p.locator('#display-preview section').count(),2);
  await p.click('#save-shelf');await p.keyboard.press('Escape');
  await p.click('#quick-edit');await p.locator('#quick-panel #area').waitFor();
  assert.equal(await p.inputValue('#area'),'135');
  await p.selectOption('#theme','2');await p.selectOption('#theme','0');
  assert.equal(await p.inputValue('#area'),'135');assert.equal(await readCount(),37);
  assert((await p.innerText('#area-info')).includes('120'));
  for(const id of ['quote-plan','quote-list','quote-details','export'])assert(await p.isDisabled('#'+id));
  await p.click('#restore-area');await p.keyboard.press('Escape');
  await p.locator('aside #area').waitFor();assert.equal(await p.inputValue('#area'),'120');
  await p.click('#quote-plan');await p.check('#only-racks');await p.keyboard.press('Escape');
  await p.click('#calibrate');await p.click('#apply');await saved();
  await p.click('#quote-plan');assert(await p.isChecked('#only-racks'));await p.keyboard.press('Escape');
  await p.reload();await p.waitForFunction(()=>!document.querySelector('main').inert);
  await p.click('#quote-plan');assert(await p.isChecked('#only-racks'));await p.keyboard.press('Escape');
  const prior=await p.evaluate(()=>sessionStorage.getItem('jabbar.planner.current'));
  assert(prior);
  await p.click('[data-view="plan"]');await p.click('#expand');
  for(const key of ['Tab','Shift+Tab','Shift+Tab','Tab','Tab']){
   await p.keyboard.press(key);
   assert(await p.evaluate(()=>document.activeElement.closest('#preview')!==null));
  }
  await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>document.activeElement.id),'expand');
  await choose(0);await saved();
  assert.notEqual(await p.evaluate(()=>sessionStorage.getItem('jabbar.planner.current')),prior);
  await p.click('#draft-open');
  await p.locator('#draft-list strong').filter({hasText:'#'+prior.slice(-5).toUpperCase()}).waitFor();
  await p.keyboard.press('Escape');await p.click('#quote-plan');
  assert(!await p.isChecked('#only-racks'),'新示例不能沿用旧草稿报价范围');await p.keyboard.press('Escape');
  if(has3d)await resumeRackViews(p,messages);
  await p.click('#locate-gap');await p.press('#flat','Enter');
  await p.click('#move-rack');await p.click('#place-rack');
  if(has3d){
   await p.click('#add-rack');await p.click('#place-rack');assert.equal(await readCount(),37);
   await p.click('#models');await p.locator('#commit-model').waitFor();
   assert(await p.locator('#commit-model').evaluate(e=>{
    const {x,y,width,height}=e.getBoundingClientRect();
    return e.contains(document.elementFromPoint(x+width/2,y+height/2));
   }),'应用按钮需在打开模型库时可见');
   await p.click('#commit-model');await p.locator('#lab').waitFor({state:'hidden'});
   await p.click('#undo-placement');assert.equal(await readCount(),36,'空应用不得占用撤销记录');
  }
  await p.selectOption('#theme','2');
  assert(!JSON.parse((await via('project')).toString()).assignments.some(row=>row[1]===5));
  await choose(1);await p.click('#add-rack');await p.selectOption('#position-model','real_table');
  await p.click('#place-rack');assert.equal(await readCount(),118);
  assert(!await p.locator('#gap-measured').evaluate(e=>e.classList.contains('tight')));
  await p.click('#undo-placement');assert.equal(await readCount(),117);
  await choose(3);await p.selectOption('#series','classic');await p.selectOption('#theme','4');
  if(await p.isChecked('#exhibits'))await p.click('label:has(#exhibits)');
  if(has3d){
   await p.click('#models');
   for(const id of ['gift','bear','duck','roadster']){
    await p.selectOption('#model-id',id);
    await p.fill('#size-h','400');await p.fill('#size-d','370');await p.fill('#size-w','400');
   }
   await p.selectOption('#model-id','island');await p.selectOption('#trial','5');
   await p.waitForFunction(text=>document.querySelector('#trial-fit').textContent.includes(text),messages.overHeight);
   await p.click('#commit-model');await p.locator('#lab').waitFor({state:'hidden'});
   await p.click('#quote-plan');
   assert.match(await p.textContent('#quote-stock'),/124/);
   assert(!await p.isChecked('#attach-fit'));
   const spec=messages.gift+' · 400 × 370 × 400 mm';
   assert(!(await p.inputValue('#quote-summary')).includes(spec));
   await p.check('#attach-fit');assert((await p.inputValue('#quote-summary')).includes(spec));
   await p.keyboard.press('Escape');await saved();
   assert(!Object.hasOwn(JSON.parse((await via('project')).toString()).options,'attachFit'));
   await p.click('#quote-plan');
   assert(await p.isChecked('#attach-fit'));
   assert((await p.inputValue('#quote-summary')).includes(spec));
   await p.check('#only-racks');assert((await p.inputValue('#quote-summary')).includes(messages.racksOnly));
   assert(await p.isHidden('#attach-fit')&&!await p.isChecked('#attach-fit'));
   assert.equal(await p.textContent('#quote-stock'),messages.localStock);
   const summary=await p.inputValue('#quote-summary');
   assert(!summary.includes(messages.noStock.replace('{0}','124'))&&!summary.includes(spec));
   await p.click('#quote-stock');await fit();
   assert(await p.isChecked('#issues-only'));assert.equal(await p.locator('#stock-list section.missing').count(),26);
   await p.click('#stock-products');await fit();
   assert.equal(await p.locator('#unshown details.missing').count(),4);
   assert((await p.innerText('#unshown')).includes(messages.noFitSKU));
   await p.click('#stock-products');await p.uncheck('#issues-only');
   await p.click('#stock-next');await p.locator('#stock-list [aria-current] .bare').click();
   await p.locator('#shelf').waitFor();await p.keyboard.press('Escape');
   assert(await p.isVisible('#stock-check'));assert(!await p.isChecked('#issues-only'));
   await p.click('#return-quote');await p.locator('#quote-review').waitFor();
   assert(await p.isChecked('#only-racks'));
   assert((await p.inputValue('#quote-summary')).includes(messages.racksOnly));
   await p.click('#quote-stock');await p.check('#issues-only');
   await p.click('#stock-list section:first-child button:first-of-type');assert(await p.isVisible('#flat'));
   await p.click('#stock-return');await p.keyboard.press('Escape');
   await p.locator('#quote-review').waitFor();assert(await p.isChecked('#only-racks'));
   await p.keyboard.press('Escape');
  }
  await saved();
  await p.click('#draft-open');
  await deleteTestDrafts(p);
  await p.uncheck('#draft-enabled');await p.keyboard.press('Escape');
  await p.reload();await p.waitForFunction(()=>!document.querySelector('main').inert);
  assert.equal(await readCount(),36);assert(await p.isHidden('#draft-notice'));
  // 在主存储不可用的独立环境重做一次保存与恢复，不能冒用前面的记录。
  await p.addInitScript(()=>Object.defineProperty(window,'indexedDB',{configurable:true,get(){throw new DOMException('unavailable','SecurityError')}}));
  await p.reload();await p.waitForFunction(()=>!document.querySelector('main').inert);
  await p.click('#draft-open');await p.check('#draft-enabled');await p.keyboard.press('Escape');
  await p.click('#add-rack');await p.click('#place-rack');await saved();
  await p.reload();await p.waitForFunction(()=>!document.querySelector('main').inert);
  assert.equal(await readCount(),37);
 }finally{p.off('dialog',ask)}
}

// 只使用本测试新建的临时浏览器上下文，不与访问者数据或其他测试共享存储。
export async function multiTabDrafts(browser,base){
 const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce'});
 const errors=[];
 ctx.on('page',p=>{
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>d.accept());
 });
 await ctx.route('**/*',r=>{
  const url=new URL(r.request().url());
  if(['blob:','data:'].includes(url.protocol))return r.continue();
  if(url.origin!==base||r.request().method()!=='GET'||url.pathname.startsWith('/api/'))return r.abort();
  return r.continue();
 });
 // 同时开两页只测试持久化，关闭硬件渲染以减少移动内存占用。
 await ctx.addInitScript(()=>{
  const get=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){
   return type.startsWith('webgl')?null:get.call(this,type,...args);
  };
 });
 const ready=p=>p.waitForFunction(()=>document.querySelector('main')?.inert===false);
 const visit=async()=>{
  const page=await ctx.newPage();await page.goto(base+'/store-planner/');await ready(page);return page;
 };
 const saved=p=>p.waitForFunction(()=>document.querySelector('#draft-open').textContent===JSON.parse(document.querySelector('#messages').textContent).draftReady);
 const add=async p=>{await p.click('#add-rack');await p.click('#place-rack');await saved(p)};
 const count=p=>p.evaluate(()=>Number(document.querySelector('#isle-n').textContent)+Number(document.querySelector('#wall-n').textContent));
 try{
  const a=await visit();await add(a);assert.equal(await count(a),37);
  const b=await visit();await b.click('#draft-resume');
  await b.locator('#draft-notice').waitFor({state:'hidden'});assert.equal(await count(b),37);
  await b.reload();await ready(b);
  await Promise.all([b.waitForURL(base+'/en/store-planner/'),b.selectOption('header .locale','en')]);await ready(b);
  await add(b);assert.equal(await count(b),38);
  await b.click('#draft-open');
  const old=b.locator('#draft-list>div').filter({hasText:'Total: 37'});
  await old.waitFor();assert.equal(await b.locator('#draft-list>div').count(),2);
  await old.locator('.action').click();await old.waitFor({state:'detached'});
  await a.bringToFront();
  await a.waitForFunction(()=>document.querySelector('#draft-open').textContent===JSON.parse(document.querySelector('#messages').textContent).draftDeleted);
  await add(a);await a.reload();await ready(a);
  assert.equal(await count(a),38);assert(await a.isEnabled('#quote-plan'));
  await a.click('#draft-open');await a.locator('#draft-list strong').nth(1).waitFor();
  assert.equal(new Set(await a.locator('#draft-list strong').allTextContents()).size,2);
  await deleteTestDrafts(a);
  await a.keyboard.press('Escape');await a.reload();await ready(a);
  assert.equal(await count(a),36);assert(await a.isHidden('#draft-notice'));
  assert.deepEqual(errors,[]);
  console.log('跨页恢复、刷新、换语、删除后另存与重载通过。');
  await a.close();await b.close();
  // 仿真浏览器复制标签页：仅复制此临时上下文的示例草稿引用，两页从同一版本同时修改。
  await ctx.addInitScript(()=>Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('unavailable','SecurityError')}}));
  const first=await visit();await add(first);
  const ref=await first.evaluate(()=>sessionStorage.getItem('jabbar.planner.current'));
  assert(ref);
  const second=await ctx.newPage();
  await second.addInitScript(id=>{
   const name='jabbar.planner.current';
   if(!sessionStorage.getItem(name))sessionStorage.setItem(name,id);
  },ref);
  await second.goto(base+'/store-planner/');await ready(second);assert.equal(await count(second),37);
  await second.click('#add-rack');
  await Promise.all([first.uncheck('#show-pegs'),second.click('#place-rack')]);
  await Promise.all([saved(first),saved(second)]);
  await Promise.all([first.reload(),second.reload()]);await Promise.all([ready(first),ready(second)]);
  assert.equal(await count(first),37);assert(!await first.isChecked('#show-pegs'));
  assert.equal(await count(second),38);assert(await second.isChecked('#show-pegs'));
  assert.deepEqual(errors,[]);
  console.log('主库不可用时复制标签页并发编辑、恢复及挂品设置隔离通过。');
  await first.close();
  await second.fill('#area','135');await second.reload();await ready(second);
  assert.equal(await second.inputValue('#area'),'135');assert(await second.isDisabled('#quote-plan'));
  assert.match(await second.textContent('#draft-open'),/120.*135/);
  await second.click('#restore-area');assert.equal(await second.inputValue('#area'),'120');
  const current=()=>second.evaluate(()=>sessionStorage.getItem('jabbar.planner.current'));
  const prior=await current(),ask=second.waitForEvent('dialog');
  await second.click('#start-over');assert.match((await ask).message(),/38.*36/);
  await saved(second);await second.reload();await ready(second);
  assert.equal(await count(second),36);assert.notEqual(await current(),prior);
  await second.click('#draft-open');
  const preserved=second.locator('#draft-list>div').filter({hasText:'#'+prior.slice(-5).toUpperCase()});
  await preserved.waitFor();assert.match(await preserved.innerText(),/38/);
  assert.deepEqual(errors,[]);
  console.log('待用面积不进入报价，重置另存并保留旧版通过。');
  await second.close();
  const follow=await visit();
  const inspect=async()=>{
   await follow.click('#check-stock');
   await follow.locator('#stock-list section button.bare').first().click();
   await follow.locator('#shelf').waitFor();
  };
  await inspect();await follow.selectOption('#same-id','real_hook');
  await follow.selectOption('#shelf-cat','3');await follow.click('#save-shelf');
  await saved(follow);await follow.keyboard.press('Escape');
  await inspect();await follow.click('#follow-theme');await saved(follow);
  await follow.keyboard.press('Escape');await follow.reload();await ready(follow);
  await follow.selectOption('#theme','4');await saved(follow);
  await inspect();assert.equal(await follow.inputValue('#same-id'),'real_hook');
  assert.equal(await follow.inputValue('#shelf-cat'),'5');assert(await follow.isHidden('#follow-theme'));
  await follow.keyboard.press('Escape');await follow.keyboard.press('Escape');
  await follow.click('#quote-plan');
  assert.match(await follow.inputValue('#quote-summary'),/REAL-HOOK .* × 8 .*\n[\s\S]*玩具礼品 × 36/);
  assert.deepEqual(errors,[]);
  console.log('跟随全店品类与手选柜型独立恢复通过。');
  await follow.close();
  const checkout=await visit();
  await checkout.click('#draft-open');await checkout.uncheck('#draft-enabled');
  await checkout.keyboard.press('Escape');await checkout.click('#quote-plan');
  await checkout.check('#only-racks');await checkout.keyboard.press('Escape');
  await Promise.all([checkout.waitForURL(base+'/en/store-planner/'),checkout.selectOption('header .locale','en')]);
  await ready(checkout);await checkout.click('#quote-plan');
  assert(await checkout.isChecked('#only-racks'));
  assert.equal(await checkout.evaluate(()=>sessionStorage.getItem('jabbar.planner.current')),null);
  await checkout.keyboard.press('Escape');await checkout.click('#draft-open');
  assert(!await checkout.isChecked('#draft-enabled'));
  assert.deepEqual(errors,[]);
  console.log('暂停自动保存的示例换语不丢报价范围、不恢复写入。');
 }finally{await ctx.close()}
}
