import assert from 'node:assert/strict';

// A cart belongs to the current tab, plan and inquiry revision. Never submit it.
export async function plannerCart(browser,base,locale='zh',width=390){
 for(const areaOnly of [false,true])await cartCase(browser,base,locale,width,areaOnly);
 await pausedDraftCart(browser,base,locale,width);
}
async function plannerPage(browser,base,width){
 assert(['127.0.0.1','localhost','[::1]'].includes(new URL(base).hostname));
 const p=await browser.newPage({viewport:{width,height:844},hasTouch:width<900,
  isMobile:width<900&&browser.browserType().name()!=='firefox',reducedMotion:'reduce',serviceWorkers:'block'});
 await p.context().route('**/*',route=>{
  const r=route.request(),u=new URL(r.url());
  if(['blob:','data:'].includes(u.protocol))return route.continue();
  if(u.origin!==new URL(base).origin||r.method()!=='GET')return route.abort();
  if(u.pathname==='/api/consent-region')return route.fulfill({json:{policy:'quiet-denied',gpc:true}});
  if(u.pathname.startsWith('/api/'))return route.abort();
  return route.continue();
 });
 return p;
}
async function cartCase(browser,base,locale,width,areaOnly){
 const p=await plannerPage(browser,base,width);
 const errors=[],dialogs=[];
 let accept=false;
 p.on('pageerror',e=>errors.push(e.message));
 p.on('dialog',async d=>{
  dialogs.push(d.message());
  if(accept)await d.accept();else await d.dismiss();
 });
 try{
  await p.goto(base+(locale==='zh'?'/':'/'+locale+'/')+'store-planner/');
  const t=JSON.parse(await p.textContent('#messages'));
  const ready=()=>p.waitForSelector('main:not([inert])');
  const saved=()=>p.waitForFunction(label=>document.querySelector('#draft-open').textContent===label,t.draftReady);
  const open=async()=>{
   await ready();await p.click('#quote-plan');
   if(!await p.isVisible('#pick-options'))await p.click('#quote-picks > summary');
  };
  const close=()=>p.click('#quote-review [data-close]');
  const choose=async(id,n,racks=[])=>{
   const section=p.locator('#pick-options section:has([data-pick-product='+id+'])');
   await section.locator('[data-pick-product]').check();
   await section.locator('[data-pick-qty]').fill(String(n));
   if(!racks.length)return;
   const button=section.locator('summary');
   await button.click();
   for(const rack of racks)await section.locator('[data-rack="'+rack+'"]').click();
   await button.click();
  };
  const verify=async(product,racks=true)=>{
   assert.equal(await p.locator('[data-pick-product]:checked').count(),2);
   assert.equal(await p.textContent('#cart-total'),'102');
   assert.equal(await p.inputValue('[data-pick-qty=flask]'),'77');
   assert.equal(await p.inputValue('[data-pick-qty='+product+']'),'25');
   if(racks){
    const codes=await p.locator('#pick-preview .cart-product bdi').allTextContents();
    assert.deepEqual(codes.sort(),['#1','#28, #32']);
   }
   const tag=(await p.inputValue('#quote-summary')).match(/[a-f0-9]{16}/)?.[0];
   assert(tag);return tag;
  };
  const undo=()=>p.locator('#undo-design:visible,#undo-placement:visible').first().click();
  const area=async value=>{
   await p.fill('#area',String(value));await p.click('#apply-area');
  };
  if(areaOnly){
   await ready();await area(133);await saved();await open();
   await choose('flask',77);await choose('mug',25);
   const first=await verify('mug',false);
   await close();await area(134);
   assert(dialogs.pop().includes(t.reflowPicks));
   await p.click('#restore-area');await open();
   assert.equal(await verify('mug',false),first);
   await close();accept=true;await area(134);await saved();
   assert(dialogs.pop().includes(t.reflowPicks));
   await open();assert.notEqual(await verify('mug',false),first);
   assert((await p.textContent('#pick-feedback')).includes(t.pickReview));
   await p.fill('[data-pick-qty=flask]','78');await close();
   accept=false;await undo();assert.equal(dialogs.pop(),t.undoPicks);
   assert.equal(await p.inputValue('#area'),'134');
   await open();assert.equal(await p.inputValue('[data-pick-qty=flask]'),'78');await close();
   accept=true;await undo();assert.equal(dialogs.pop(),t.undoPicks);
   assert.equal(await p.inputValue('#area'),'133');await saved();
   await open();await verify('mug',false);assert(!await p.isVisible('#pick-feedback'));
   await close();await p.reload();await open();await verify('mug',false);
   assert.deepEqual(errors,[]);return;
  }
  await open();await choose('flask',77,[28,32]);await choose('bowl',25,[1]);
  const original=await verify('bowl');
  await close();await saved();await p.reload();await open();
  assert.equal(await verify('bowl'),original);
  await close();await saved();await p.click('#draft-open');await p.locator('#draft-list .bare').first().click();
  await open();assert.equal(await verify('bowl'),original);await close();
  assert.deepEqual(dialogs,[],'同版恢复不应要求替换或删除选品');
  await p.click('#samples');
  const other=p.locator('#sample-list button').last();
  await other.click();assert(await other.isVisible());
  assert(dialogs.pop().includes(t.switchPicks));
  accept=true;await other.click();
  assert(dialogs.pop().includes(t.switchPicks));
  await open();assert.equal(await p.locator('[data-pick-product]:checked').count(),0);
  await close();await undo();await saved();await p.reload();await open();await verify('bowl');await close();
  await area(133);await saved();await open();
  // The recomputed room must not silently expand selected racks to all racks.
  assert(await p.isVisible('#pick-feedback'));
  await close();await undo();await open();await verify('bowl');await close();
  assert.deepEqual(errors,[]);
 }finally{await p.close()}
}

// 关闭自动保存后仍可手动打开另一份草稿。只有本次撤销能暂用内存中的旧选品。
export async function pausedDraftCart(browser,base,locale='zh',width=390){
 const p=await plannerPage(browser,base,width),errors=[],prompts=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('dialog',d=>{prompts.push(d.message());return d.accept()});
 try{
  await p.goto(base+(locale==='zh'?'/':'/'+locale+'/')+'store-planner/');
  const t=JSON.parse(await p.textContent('#messages'));
  const open=async()=>{
   await p.waitForSelector('main:not([inert])');await p.click('#quote-plan');
   if(!await p.isVisible('#pick-options'))await p.click('#quote-picks > summary');
  };
  const close=()=>p.click('#quote-review [data-close]');
  const saved=()=>p.waitForFunction(label=>document.querySelector('#draft-open').textContent===label,t.draftReady);
  const undo=()=>p.locator('#undo-design:visible,#undo-placement:visible').first().click();
  const pick=async()=>{
   await open();await p.check('[data-pick-product=flask]');await p.fill('[data-pick-qty=flask]','77');
   const box=p.locator('#pick-options section:has([data-pick-product=flask])');
   await box.locator('summary').click();await box.locator('[data-rack="28"]').click();await close();
  };
  const verify=async n=>{
   await open();assert.equal(await p.textContent('#cart-total'),String(n));
   assert.equal(await p.locator('[data-pick-product]:checked').count(),n?1:0);
   if(n)assert.equal(await p.textContent('#pick-preview .cart-product bdi'),'#28');
   await close();
  };
  const toggle=async on=>{
   await p.click('#draft-open');await p.setChecked('#draft-enabled',on);await p.keyboard.press('Escape');
  };
  const paused=async()=>{
   assert(!await p.isChecked('#draft-enabled'));
   assert.equal(await p.textContent('#draft-open'),t.draftPaused);
   assert(await p.evaluate(()=>['current','copy','cart.v1','picksOnce'].every(k=>sessionStorage.getItem('jabbar.planner.'+k)===null)));
  };
  const restore=async()=>{
   await p.click('#draft-open');await p.click('#draft-list .bare');
   await p.locator('#draft-manager').waitFor({state:'hidden'});
   assert(prompts.pop().includes(t.switchPicks));await paused();
  };
  const localDrafts=async()=>{
   const {origins}=await p.context().storageState({indexedDB:true});
   const data=origins.find(item=>item.origin===base);
   return JSON.stringify([data.localStorage.filter(r=>r.name.startsWith('jabbar.planner.draft.')),
    data.indexedDB?.filter(db=>db.name==='jabbar-store-drafts')]);
  };
  await pick();await saved();await toggle(false);await paused();
  const initial=await localDrafts();
  await restore();await verify(0);await undo();await verify(77);await paused();
  assert(await localDrafts()===initial,'暂停时打开和撤销都不应写回本机草稿');
  await p.reload();await verify(0);await paused();
  await pick();await restore();
  await p.clock.setFixedTime(new Date(await p.evaluate(()=>Date.now())+31*60000));
  await undo();await verify(0);await paused();
  await pick();await restore();await p.click('#draft-open');await p.click('#draft-list .action');
  await p.locator('#draft-list>div').waitFor({state:'detached'});
  assert.equal(prompts.pop(),t.draftRemove);await p.keyboard.press('Escape');
  await undo();await verify(0);await paused();
  // 主动停用必须清掉停用前生成的撤销选品，不能借此恢复已忘记的清单。
  await toggle(true);await saved();await pick();await p.click('#samples');await p.locator('#sample-list button').last().click();
  assert(prompts.pop().includes(t.switchPicks));await saved();await toggle(false);
  await undo();await verify(0);await paused();
  assert.deepEqual(prompts,[]);assert.deepEqual(errors,[]);
 }finally{await p.close()}
}

async function foldControls(p){
 const cd=await p.context().newCDPSession(p);
 return async(width,height,orientation='',maskLength=0)=>{
  const offset=Math.floor(((orientation==='vertical'?width:height)-maskLength)/2);
  await cd.send('Emulation.setDeviceMetricsOverride',{mobile:true,width,height,deviceScaleFactor:1,
   screenWidth:width,screenHeight:height,...(orientation?{displayFeature:{orientation,offset,maskLength},devicePosture:{type:'folded'}}:{})});
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 };
}

// 上下折叠：模拟真实的视口分段，确保输入框在下屏完整可点，而非仅有 DOM 尺寸。
export async function foldedCart(browser,base,locale='en'){
 if(browser.browserType().name()!=='chromium')return;
 const p=await plannerPage(browser,base,360);
 const path=base+(locale==='zh'?'/':'/'+locale+'/');
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const pose=await foldControls(p);
 const line='[data-pick-qty=flask]';
 const visible=async selector=>assert(await p.locator(selector).evaluate(el=>{
  const box=el.closest('dialog').getBoundingClientRect(),r=el.getBoundingClientRect();
  return r.height>=42&&r.y>=box.y-1&&r.bottom<=box.bottom+1&&
   el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
 }),locale+' '+selector+' 被遮挡');
 try{
  await pose(360,740,'horizontal');await p.goto(path+'store-planner/');
  await p.waitForSelector('main:not([inert])');await p.tap('#quote-plan');
  assert(await p.locator('#quote-review').evaluate(el=>{
   const r=el.getBoundingClientRect();
   return matchMedia('(vertical-viewport-segments: 2)').matches&&r.y>=370&&r.bottom<=740&&el.scrollHeight>el.clientHeight;
  }));
  await p.tap('#read-quote');
  assert((await p.textContent('#reading-content')).includes(await p.inputValue('#quote-summary')));
  await p.tap('#quote-reading [data-close]');
  await p.tap('#quote-picks > summary');await visible('#quote-picks > summary');
  await p.tap('[data-pick-product=flask]');await p.tap(line);await p.keyboard.insertText('47');
  await visible(line);
  for(const size of [[360,780,'horizontal'],[393,852,'horizontal',20],[768,720,'vertical',28],[390,844],[844,390],[360,740,'horizontal']]){
   await pose(...size);
   await visible(line);
   assert(await p.locator(line).evaluate(el=>el===document.activeElement));
   assert.equal(await p.inputValue(line),'47');
  }
  await p.keyboard.insertText('5');
  assert.equal(await p.textContent('#cart-total'),'475');
  const [quote]=await Promise.all([p.context().waitForEvent('page'),p.tap('#quote-next')]);
  await quote.locator('#inquiry-plan-card').waitFor();
  assert.equal(quote.url(),path+'inquiry/');
  assert.equal(await quote.locator('[data-item-field=quantity]').first().inputValue(),'475');
  assert.deepEqual(errors,[]);
 }finally{await p.close()}
}

export async function areaActions(browser,base,locale='zh'){
 const p=await plannerPage(browser,base,390);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const folding=browser.browserType().name()==='chromium';
 const pose=folding?await foldControls(p):(width,height)=>p.setViewportSize({width,height});
 const click=selector=>p.tap(selector,{timeout:9000});
 const pending=async()=>{
  assert(await p.isDisabled('#quote-plan'));
  const box=await p.evaluate(()=>{
   const el=id=>document.getElementById(id);
   const [field,apply,restore]=['area','apply-area','restore-area'].map(id=>el(id).getBoundingClientRect());
   return {gap:apply.top-field.bottom,delta:restore.top-apply.bottom,first:apply.height,second:restore.height,
    overflow:['apply-area','restore-area','area-actions'].some(id=>el(id).scrollWidth>el(id).clientWidth+1)};
  });
  assert(box.gap>=0&&box.gap<=180&&box.delta<=10&&box.first>=44&&box.second>=44&&!box.overflow,locale+' '+JSON.stringify(box));
 };
 try{
  await p.goto(base+(locale==='zh'?'/':'/'+locale+'/')+'store-planner/');
  await p.waitForSelector('main:not([inert])');
  await p.fill('#area','133');await pending();await click('#restore-area');
  assert.equal(await p.inputValue('#area'),'120');
  await click('#quick-edit');await p.fill('#area','133');await pending();
  await pose(844,390);await pending();
  await click('#quick-panel [data-close]');
  await p.waitForSelector('aside #area');await pending();
  await pose(390,844);await pending();await click('#apply-area');
  await p.waitForSelector('#quote-plan:enabled');
  assert.equal(await p.inputValue('#area'),'133');
  if(folding){
   await pose(360,740,'horizontal');await click('#quick-edit');
   await p.fill('#area','134');await pending();await click('#restore-area');
   assert.equal(await p.inputValue('#area'),'133');
   await click('#quick-panel [data-close]');
   await p.waitForSelector('aside #area');await pose(768,720,'vertical',28);
  }
  await p.fill('#area','134');await pending();await p.press('#area','Enter');
  await p.waitForSelector('#quote-plan:enabled');
  assert.equal(await p.inputValue('#area'),'134');assert(await p.isHidden('#area-actions'));
  await p.fill('#area','10001');assert(await p.isHidden('#apply-area'));
  assert(await p.isDisabled('#quote-plan'));await click('#restore-area');
  assert.equal(await p.inputValue('#area'),'134');
  assert.deepEqual(errors,[]);
 }finally{await p.close()}
}
