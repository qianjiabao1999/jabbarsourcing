// 只用现场生成的测试图；询价页只读字段，不允许真实提交。
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {detailChecks} from './qa-store-detail.mjs';

// 独立浏览器上下文：选品、修改、撤销与原报价的字段隔离。不允许真实提交。
async function selectionContext(browser,base,viewport={width:390,height:844},isMobile=false){
 assert(['127.0.0.1','localhost','[::1]'].includes(new URL(base).hostname));
 const context=await browser.newContext({viewport,isMobile,hasTouch:true,serviceWorkers:'block',reducedMotion:'reduce'});
 const errors=[];
 context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
 await context.route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());
  if(['data:','blob:','about:'].includes(u.protocol))return r.continue();
  if(req.method()!=='GET'){errors.push(req.method());return r.abort()}
  if(u.origin!==base)return r.abort();
  if(u.pathname==='/api/consent-region')return r.fulfill({json:{policy:'quiet-denied',gpc:true}});
  if(u.pathname.startsWith('/api/'))return r.abort();
  return r.continue();
 });
 return {context,errors};
}

// 改柜后先失效一款、再补满九款。选品上限和待复核清单不可共用同一个长度限制。
export async function restoredCart(browser,base,viewport){
 const {context,errors}=await selectionContext(browser,base,viewport);
 try{
  const p=await context.newPage();
  const open=async()=>{
   await p.waitForSelector('main:not([inert])');await p.click('#quote-plan');
   if(!await p.isVisible('#pick-options'))await p.click('#quote-picks > summary');
  };
  const pick=async(id,n)=>{
   await p.check('[data-pick-product="'+id+'"]');
   await p.fill('[data-pick-qty="'+id+'"]',String(n));
  };
  const chosen=p.locator('[data-pick-product]:checked');
  const verify=async()=>{
   assert.equal(await chosen.count(),9);
   assert.equal(await p.textContent('#cart-total'),'100');
   assert.equal(await p.inputValue('[data-pick-qty=perfume]'),'20');
   assert.equal(await p.isChecked('[data-pick-product=bowl]'),false);
   assert(await p.isDisabled('[data-pick-product=bowl]'));
   assert(await p.isVisible('#pick-feedback'));
   assert.match(await p.textContent('#pick-feedback'),/#1 · 10/,'待复核商品的原柜号和原数量仍在');
  };
  await p.goto(base+'/store-planner/');await open();
  for(const id of ['bowl','mug','flask','cleaner','pump','wash','lidded','basket','towel'])await pick(id,10);
  await p.click('#pick-options section:has([data-pick-product=bowl]) summary');
  await p.click('#pick-options [data-rack="1"]');
  assert.equal(await p.textContent('#cart-total'),'90');
  await p.click('#quote-review [data-close]');
  await p.click('#jump-open');await p.fill('#jump-number','1');await p.click('#jump-plan');
  await p.press('#flat','Enter');await p.selectOption('#shelf-cat','1');await p.click('#save-shelf');
  await open();
  assert.equal(await chosen.count(),8);
  assert.equal(await p.textContent('#cart-total'),'80');
  await pick('perfume',20);await verify();
  await p.reload();await open();await verify();
  await p.click('#quote-review [data-close]');
  await p.locator('select.locale:visible').first().selectOption('en');
  await p.waitForURL(base+'/en/store-planner/');await open();await verify();
  // 模拟更新前同一版号中仍存在的临时购物篮，不依赖任何外部账号或存档。
  const legacy=await p.evaluate(()=>{
   const key='jabbar.planner.cart.v1',record=JSON.parse(sessionStorage.getItem(key));
   record.picks.push(...record.unmatched);delete record.unmatched;
   sessionStorage.setItem(key,JSON.stringify(record));
   return record;
  });
  await p.reload();await open();await verify();
  await p.uncheck('[data-pick-product=perfume]');
  await p.reload();await open();
  assert.equal(await chosen.count(),8,'有空位也不自动补回失效商品');
  assert.equal(await p.textContent('#cart-total'),'80');
  assert.match(await p.textContent('#pick-feedback'),/#1 · 10/);
  const basket='jabbar.planner.cart.v1',once='jabbar.planner.picksOnce';
  for(const [storage,record] of [
   [basket,{...legacy,needsReview:false}],
   [once,{...legacy,next:'en',edit:'different-session'}]
  ]){
   await p.evaluate(([basket,storage,record])=>{
    sessionStorage.removeItem(basket);
    sessionStorage.setItem(storage,JSON.stringify(record));
   },[basket,storage,record]);
   await p.reload();await open();
   assert.equal(await chosen.count(),0,'拒绝无复核标志的超额旧记录及其他编辑会话');
  }
  // 切语时草稿丢失：即使同名商品和柜号在备用方案中存在，也不迁入原选品。
  await pick('flask',77);await p.click('#quote-review [data-close]');
  await p.addInitScript(()=>{
   if(location.pathname==='/store-planner/')sessionStorage.removeItem('jabbar.planner.current');
  });
  await p.locator('select.locale:visible').first().selectOption('zh');
  await p.waitForURL(base+'/store-planner/');await p.waitForSelector('main:not([inert])');
  assert(await p.isDisabled('#quote-plan'));await p.click('#keep-plan');await open();
  assert.equal(await chosen.count(),0,'保留当前方案不能带入丢失草稿的 77 件商品');
  assert.deepEqual(errors,[]);
 }finally{await context.close()}
}

// 与平板一致的触摸指针：从柜号进入画布后，往返分屏、横屏和竖屏。
export async function tabletWorkspace(browser,base){
 const {context,errors}=await selectionContext(browser,base,{width:834,height:1194},browser.browserType().name()!=='firefox');
 try{
  const p=await context.newPage();
  await p.goto(base+'/store-planner/');
  await p.waitForSelector('main:not([inert])');
  await p.click('#jump-open');await p.fill('#jump-number','1');
  await p.click(await p.isVisible('#jump-orbit')?'#jump-orbit':'#jump-plan');
  for(const [width,height] of [[834,1194],[1194,834],[507,820],[1180,820],[834,1194]]){
   await p.setViewportSize({width,height});
   await p.waitForFunction(()=>{
    const toolbar=document.querySelector('#preview .toolbar'),cta=document.querySelector('#quote-preview-cta');
    return toolbar.getBoundingClientRect().top>=0&&cta.offsetWidth>0&&
     [cta,...toolbar.querySelectorAll('button')].filter(el=>el.offsetWidth).every(el=>{
      const r=el.getBoundingClientRect();
      return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
     });
   });
   if(width===1194){
    await p.click('#quote-preview-cta');
    await p.waitForSelector('#quote-review[open]');
    await p.click('#quote-review [data-close]');
   }
  }
  await p.click('#jump-open');assert.equal(await p.inputValue('#jump-number'),'1');
  await p.click('#navigator [data-close]');
  await p.evaluate(()=>window.addEventListener('resize',()=>{
   window.dispatchEvent(new WheelEvent('wheel',{deltaY:210}));
   window.scrollBy({top:210,behavior:'instant'});
  },{once:true}));
  await p.setViewportSize({width:1194,height:834});
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
  assert(await p.locator('#preview').evaluate(el=>el.getBoundingClientRect().top<-80),'转屏后手动滚动不被拉回');
  await p.click('#pack-open');await p.selectOption('#pack-item','notebook');
  assert.match(await p.textContent('#pack-item option:checked'),/仅摆放/);
  assert(await p.isDisabled('#pack-mode')&&await p.isDisabled('#pack-apply'));
  assert(await p.isHidden('#pack-hint')&&await p.isHidden('#pack-inputs'));
  assert.match(await p.textContent('#pack-note'),/168 mm[\s\S]*层板/);
  await p.selectOption('#pack-item','pocketCup');await p.selectOption('#pack-mode','both');
  assert(await p.isVisible('#pack-hint')&&await p.isEnabled('#pack-apply'));
  await p.fill('#pack-hole','6');
  assert(await p.isDisabled('#pack-apply'),'可试挂商品也不能放宽挂孔限制');
  assert.deepEqual(errors,[]);
 }finally{await context.close()}
}

export async function selectionCases(browser,base){
 await restoredCart(browser,base);
 await tabletWorkspace(browser,base);
 const {context,errors}=await selectionContext(browser,base);
 const p=await context.newPage(),qty='[data-pick-qty="flask"]';
 const launch=async()=>{
  const [q]=await Promise.all([context.waitForEvent('page'),p.click('#quote-next')]);
  await q.waitForSelector('#inquiry-plan-card');
  await p.locator('#quote-review').waitFor({state:'hidden'});
  return q;
 };
 try{
  await p.goto(base+'/store-planner/');
  await p.waitForFunction(()=>!document.querySelector('main').inert);
  await p.focus('#quote-plan');await p.keyboard.press('Enter');
  await p.waitForSelector('#quote-review[open]');await p.keyboard.press('Escape');
  await p.locator('#quote-review').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>document.activeElement.id),'quote-plan','主动取消后焦点回到原入口');
  await p.click('#quote-plan');
  if(!await p.isVisible('#pick-options'))await p.click('#quote-picks > summary');
  await p.check('[data-pick-product=flask]');
  assert.equal(await p.inputValue(qty),'','陈列量不能预填采购量');
  for(const value of ['','0','1.5','1000000','100¹','①','100①','10⁴','¹⁹','1️⃣']){
   await p.fill(qty,value);await p.click('#quote-next');
   assert(await p.isVisible('#pick-error-flask'));
   assert.equal(context.pages().length,1);
  }
  await p.fill(qty,'۱2３');
  assert.equal(await p.innerText('#cart-total'),'123','波斯、普通及全角十进制数字可混合输入');
  await p.fill(qty,'１２');
  const field=p.locator('#pick-options section:has([data-pick-product=flask])');
  await field.locator('summary').click();
  for(const n of [32,28])await field.locator('[data-rack="'+n+'"]').click();
  await p.check('[data-pick-product=bowl]');await p.fill('[data-pick-qty=bowl]','٢٠');
  assert((await p.innerText('#pick-preview')).includes('#28, #32'));
  const tag=(await p.inputValue('#quote-summary')).match(/[a-f0-9]{16}/)[0];
  for(const [locale,path] of [['ar','/ar/'],['zh','/']]){
   await p.click('#quote-review [data-close]');
   await Promise.all([p.waitForURL(base+path+'store-planner/'),p.selectOption('header .locale',locale)]);
   await p.waitForFunction(()=>!document.querySelector('main').inert);
   await p.click('#quote-plan');
   assert((await p.inputValue('#quote-summary')).includes(tag));
   assert.equal(await p.inputValue(qty),'12');
   assert((await p.innerText('#pick-preview')).includes('#28, #32'));
  }
  await p.check('#only-racks');
  assert(await p.isHidden('#pick-preview'));
  const plain=await launch();
  assert.equal(await plain.locator('.inquiry-product-row').count(),0);
  // 不能先调用 focus/fill：设计页收到回执关窗，曾使新标签页第一次点击丢失焦点。
  await plain.click('#inquiry-plan-memo');
  await plain.keyboard.insertText('First input');
  assert.equal(await plain.inputValue('#inquiry-plan-memo'),'First input','新询价页第一次点留言就能输入');
  assert((await plain.inputValue('[name=note]')).endsWith('\nFirst input'));
  assert.equal(await plain.evaluate(()=>{
   const key='jabbar.planner.edit';
   sessionStorage.setItem(key,'cancelled');
   window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
   return sessionStorage.getItem(key);
  }),null,'历史缓存返回询价页要取消旧的回改标记');
  await plain.close();
  await p.click('#quote-plan');await p.check('#include-goods');
  const q=await launch();
  const items=q.locator('.inquiry-product-row');
  assert.equal(await items.count(),2);
  const first=items.filter({hasText:'#28, #32'});
  assert.equal(await first.locator('[data-item-field=quantity]').inputValue(),'12');
  const other=items.filter({hasNotText:'#28, #32'});
  assert.equal(await other.locator('[data-item-field=quantity]').inputValue(),'20');
  await q.click('[name=contact]');await q.keyboard.insertText('qa@example.invalid');
  assert.equal(await q.inputValue('[name=contact]'),'qa@example.invalid','选品后第一次点联系方式就能输入');
  assert(!await other.evaluate(el=>el.open),'已填好的选品默认折叠');
  // 长清单的快捷操作只移动焦点，不提交；目标必须避开吸顶栏。
  const send='.inquiry-review-rail .inquiry-review-jump',back='form > .inquiry-review-jump';
  for(const [button,target,focus] of [[send,back,'.inquiry-direct-panel'],[back,'.inquiry-review > summary','.inquiry-review > summary']]){
   assert.equal(await q.getAttribute(button,'type'),'button');
   await q.click(button);
   await q.waitForFunction(([s,f])=>{
    const el=document.querySelector(s),r=el.getBoundingClientRect();
    return document.activeElement===document.querySelector(f)&&r.top>=document.querySelector('header.site-nav').getBoundingClientRect().bottom-1&&
      el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
   },[target,focus]);
  }
  await other.locator('summary').first().click();
  await other.locator('[data-item-field=quantity]').fill('888');
  await q.fill('[name=quantity]','41');
  const memo=q.locator('#inquiry-plan-memo');
  const allowance=1499-(await q.inputValue('[name=note]')).length;
  await memo.fill('a'.repeat(allowance+9));
  assert.equal(await memo.getAttribute('aria-invalid'),'true');
  assert((await q.textContent('#inquiry-plan-space')).includes('9'));
  await memo.fill('QA only');
  assert.equal(await memo.getAttribute('aria-invalid'),null);
  // 慢资源可让首次 pageshow 晚于回改按钮点击，不能清掉刚写入的编辑标记。
  await q.evaluate(()=>document.addEventListener('click',()=>{
   window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:false}));
  },{once:true}));
  await q.click('#inquiry-plan-edit');
  await q.waitForURL(base+'/store-planner/');
  await q.waitForFunction(()=>!document.querySelector('main').inert);
  assert(await q.isVisible('#return-design.editing'),'回改时不能退回普通新建设计');
  await q.click('#quote-plan');
  if(!await q.isVisible('#pick-options'))await q.click('#quote-picks > summary');
  assert.equal(await q.inputValue(qty),'12');
  assert(await q.isDisabled('[data-pick-product=bowl]'));
  await q.fill(qty,'44');await q.click('#quote-next');
  await q.waitForURL(base+'/inquiry/');
  await q.waitForSelector('#inquiry-plan-card');
  assert.equal(await items.count(),2);
  assert.equal(await first.locator('[data-item-field=quantity]').inputValue(),'44');
  assert.equal(await other.locator('[data-item-field=quantity]').inputValue(),'888');
  assert.equal(await q.inputValue('[name=quantity]'),'41');
  assert.equal(await memo.inputValue(),'QA only');
  // 反复回改同一笔报价，手动改过的碗仍要锁定，不能又追加一行同款。
  for(const amount of ['45','46']){
   await q.click('#inquiry-plan-edit');
   await q.waitForURL(base+'/store-planner/');
   await q.waitForFunction(()=>!document.querySelector('main').inert);
   await q.click('#quote-plan');
   if(!await q.isVisible('#pick-options'))await q.click('#quote-picks > summary');
   assert(await q.isDisabled('[data-pick-product=bowl]'));
   assert((await q.innerText('#pick-preview')).includes('#28, #32'));
   await q.fill(qty,amount);await q.click('#quote-next');
   await q.waitForURL(base+'/inquiry/');await q.waitForSelector('#inquiry-plan-card');
   assert.equal(await items.count(),2);
   assert.equal(await first.locator('[data-item-field=quantity]').inputValue(),amount);
   assert.equal(await other.locator('[data-item-field=quantity]').inputValue(),'888');
   assert.equal(await memo.inputValue(),'QA only');
  }
  // 旧报价内已下架的自动选品不再作为新商品发送。手动改过的行与客户留言必须保留。
  const prior=await q.evaluate(()=>JSON.parse(sessionStorage.getItem('jabbarInquiryDraftV1')));
  const {fields,storePlan}=prior;
  storePlan.note+='\n旧分类';
  storePlan.tokens.note.push('\n',['pantry']);
  fields.note=storePlan.note+'\nQA only';
  for(const key of ['snack','can','cereal','miniTin']){
   const pick={key,racks:[],quantity:'18',product:'旧款 · '+key};
   storePlan.picks.push(pick);
   fields.additionalProducts.push({originPick:pick,product:pick.product,quantity:key==='can'?'39':'18',referenceUrl:''});
  }
  const old=await context.newPage();
  await old.goto(base+'/inquiry/');
  await old.evaluate(record=>sessionStorage.setItem('jabbarInquiryDraftV1',JSON.stringify(record)),prior);
  await old.reload();await old.waitForSelector('#inquiry-plan-card');
  assert.equal(await old.locator('.inquiry-product-row').count(),3);
  assert.deepEqual(await old.locator('[data-item-field=quantity]').evaluateAll(fields=>fields.map(e=>e.value).sort()),['39','46','888']);
  assert.equal(await old.inputValue('#inquiry-plan-memo'),'QA only');
  assert((await old.inputValue('[name=note]')).endsWith('待确认\nQA only'));
  assert((await old.textContent('#inquiry-plan-card')).includes('请重新核对'));
  // 同版方案、相同商品保留已确认的另询范围；改数量不重置，替换或新增商品须重新核对。
  const revise=async only=>{
   await q.click('#inquiry-plan-edit');
   await q.waitForURL(base+'/store-planner/');
   await q.waitForFunction(()=>!document.querySelector('main').inert);
   await q.click('#quote-plan');
   if(only)await q.check('#only-racks');
   else assert.match(await q.textContent('#racks-label'),/附加商品另询/);
   await q.click('#quote-next');
   await q.waitForURL(base+'/inquiry/');await q.waitForSelector('#inquiry-plan-card');
  };
  await revise(true);
  const action=name=>q.locator('[data-scope-action='+name+']');
  await q.click('.inquiry-product-add');
  assert.equal(await items.count(),2);
  assert.equal(await q.locator('#inquiry-scope-review li').count(),1,'空白编辑行不计入另询商品');
  await action('rackPark').click();
  assert.equal(await items.count(),0);
  await q.reload();
  assert.equal(await action('rackRestore').textContent(),'恢复暂存的 1 款');
  await action('rackRestore').click();
  assert.equal(await items.count(),1,'恢复不能带回空行');
  await action('rackKeep').click();
  await q.reload();await q.waitForSelector('#inquiry-plan-card');
  await revise(false);
  assert(await q.isHidden('#inquiry-scope-review'));
  assert(await q.isEnabled('#inquiry-plan-edit'));
  assert.equal(await q.inputValue('[data-item-field=quantity]'),'888');
  assert.equal(await q.inputValue('[name=quantity]'),'41');
  assert.equal(await memo.inputValue(),'QA only');
  await items.locator('summary').click();
  await q.fill('[data-item-field=quantity]','882');
  assert(await q.isEnabled('#inquiry-plan-edit'));
  await q.fill('[data-item-field=product]','QA replacement');
  assert(await action('rackKeep').isVisible());
  await q.reload();await action('rackKeep').click();
  await q.click('.inquiry-product-add');
  await q.locator('[data-item-field=product]').last().fill('QA second');
  assert(await q.isDisabled('#inquiry-plan-edit'));
  await action('rackSkip').click();
  assert.equal(await items.count(),0);
  assert.equal(await action('rackRestore').textContent(),'撤销排除的 2 款');
  await action('rackRestore').click();
  assert.equal(await items.count(),2);
  // 大店导览只改变视角；切换入口和货区不能改变原货架清单。
  if(await p.isVisible('#view')){
   await q.close();await p.bringToFront();
   p.on('dialog',d=>d.type()==='confirm'?d.accept():d.dismiss());
   await p.click('#samples');await p.fill('#fresh-area','10000');await p.click('#fresh-build');
   const entry=p.locator('#zone-guide [data-zone=entry]');
   await entry.waitFor();
   const total=await p.textContent('#count-total');
   assert.match(total,/3241/);
   // 外屏重叠分区仍有布局尺寸，不能让 Tab 卡在隐藏的针脚前。
   await p.setViewportSize({width:318,height:720});
   await p.click('#expand');await p.waitForSelector('#zone-more');
   await p.focus('#expand');
   const reached=new Set();
   for(let i=0;i<30;i++){
    await p.keyboard.press('Tab');
    const id=await p.evaluate(()=>document.activeElement.id);
    reached.add(id);
    if(id==='expand')break;
   }
   for(const id of ['zoom-in','jump-open','zone-more','expand'])assert(reached.has(id),'全屏必须能到达 '+id);
   await p.focus('#zoom-in');await p.keyboard.press('Shift+Tab');
   assert(await p.evaluate(()=>document.activeElement.matches('#zone-guide button')));
   await p.keyboard.press('Tab');assert(await p.locator('#zoom-in:focus').count());
   await p.setViewportSize({width:390,height:844});
   await entry.click();await p.waitForSelector('#preview[data-mode=inside]');
   const spot=i=>p.locator('#spots [data-spot="'+i+'"]');
   await spot(0).focus();await p.keyboard.press('Tab');
   await p.waitForFunction(()=>{
    const el=document.activeElement,r=el.getBoundingClientRect(),rail=document.querySelector('#spots').getBoundingClientRect();
    return el.dataset.spot==='1'&&r.left>=rail.left-1&&r.right<=rail.right+1&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   });
   assert.equal(await spot(0).getAttribute('aria-pressed'),'true','只浏览焦点不应切换机位');
   await p.keyboard.press('Enter');assert.equal(await spot(1).getAttribute('aria-pressed'),'true');
   await p.keyboard.press('Escape');
   await p.click('#whole-store');await entry.waitFor();
   const pin=p.locator('#zone-guide button:not([data-zone=entry]):visible').first();
   const number=(await pin.getAttribute('title')).split('#')[1],cat=await pin.getAttribute('data-zone');
   const prior=number==='1'?'2':'1';
   await p.click('#jump-open');await p.fill('#jump-number',prior);await p.click('#jump-orbit');
   await p.waitForSelector('#zone-current');
   await p.click('#whole-store');await entry.waitFor();
   await pin.click();
   await p.waitForSelector('#whole-store');assert(await entry.isHidden());
   await p.waitForSelector('#zone-current');
   assert.equal(await p.textContent('#zone-current bdi'),'#'+number);
   await p.click('#zone-current');
   assert.equal(await p.inputValue('#number-find'),number);
   assert.equal(await p.inputValue('#number-filter'),cat);
   await p.click('#stock-map [data-close]');
   assert.equal(await p.getAttribute('#overlay-btn','aria-haspopup'),'dialog');
   await p.click('#overlay-btn');
   assert.equal(await p.inputValue('#jump-number'),number,'查找界面应以当前分区柜号为准');
   assert.equal(await p.textContent('#jump-recent bdi'),'#'+prior,'上次查找应单列');
   await p.click('#jump-recent');
   assert.equal(await p.inputValue('#jump-number'),prior);
   await p.click('#navigator [data-close]');
   // 编号图临时查看其他柜后取消保留原镜头，明确定位才切换到新柜。
   const other=number==='2703'?'1':'2703';
   const chooseOther=async()=>{
    await p.click('#zone-current');
    await p.selectOption('#number-filter','');
    await p.fill('#number-find',other);
   };
   await chooseOther();await p.click('#number-edit');
   await p.waitForSelector('#shelf[open]');
   assert((await p.textContent('#shelf-info')).startsWith('#'+other+' '));
   await p.click('#shelf [data-close]');await p.click('#stock-map [data-close]');
   assert.equal(await p.textContent('#zone-current bdi'),'#'+number,'取消调整后不能偷换镜头柜号');
   await chooseOther();await p.click('#number-locate');
   await p.waitForFunction(()=>document.querySelector('#draft-open').textContent===JSON.parse(document.querySelector('#messages').textContent).draftReady);
   await p.reload();await p.waitForSelector('#preview[data-mode=plan] #flat');
   assert((await p.getAttribute('#flat','aria-label')).startsWith('#'+other+' '),'刷新应保留平面柜号，切换后仍须定位对应近景');
   await p.click('[data-view=orbit]');await p.waitForSelector('#zone-current');
   await p.waitForFunction(no=>document.querySelector('#zone-current bdi').textContent==='#'+no,other);
   const restored=async()=>{
    await p.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#loading').hidden);
    await p.waitForSelector('#zone-current');
    assert.equal(await p.textContent('#zone-current bdi'),'#'+other,'仅同一草稿的原版本续接近景柜号');
   };
   await p.waitForFunction(()=>document.querySelector('#draft-open').textContent===JSON.parse(document.querySelector('#messages').textContent).draftReady);
   await p.reload();await restored();
   for(const [locale,path] of [['ar','/ar/'],['zh','/']]){
    await Promise.all([p.waitForURL(base+path+'store-planner/'),p.selectOption('header .locale',locale)]);
    await restored();
   }
   await p.click('#whole-store');await entry.waitFor();
   assert(await p.isHidden('#zone-current'));
   assert.equal(await p.getAttribute('#overlay-btn','aria-pressed'),'true');
   assert.equal(await p.textContent('#count-total'),total);
   assert(await p.isHidden('#whole-store'));
   await p.click('#quote-plan');assert.match(await p.textContent('#quote-overview'),/3241/);
  }
  assert.deepEqual(errors,[]);
 }finally{await context.close()}
}

// 从无来源的设计器弹窗进入体积工具再回来，不能误删同标签页新选中的商品。
async function importSheet(q,base,prefix){
 const XLSX=createRequire(import.meta.url)('../assets/vendor/xlsx.full.min.js');
 const book=XLSX.utils.book_new();
 const rows=[['Product','SKU','Quantity (pcs)','Unit price (USD)'],['Cup','C-01',500,2]];
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Order');
 await q.goto(base+prefix+'calculator/');
 await q.click('[data-calculator-mode=excel]');
 if(await q.locator('[data-order-load]').count())await q.click('[data-order-load]');
 await q.setInputFiles('[data-order-file]',{
  name:'cups.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer:Buffer.from(XLSX.write(book,{type:'base64',bookType:'xlsx'}),'base64')
 });
 await q.click('[data-order-items]');await q.locator('.order-item-line input').first().check();
 await q.click('[data-order-import]');await q.waitForURL(base+prefix+'inquiry/');
}
async function appendSheet(q,base,prefix,qty,note,original){
 // 保持询价页不动，原标签页先改到下一版，之后仍须取回报价时的版本。
 const switchStyle=page=>page.locator('#style').evaluate(el=>{
  el.value=el.value==='modern'?'warm':'modern';el.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await switchStyle(original);
 await importSheet(q,base,prefix);
 await q.click('[data-import-append]');await q.reload();
 await q.locator('[data-item-field=quantity]').waitFor({state:'attached'});
 assert.equal(await q.inputValue('[name=quantity]'),qty);
 assert.equal(await q.inputValue('#inquiry-overall-quantity'),'');
 assert.match(await q.inputValue('[data-item-field=quantity]'),/^500\s/);
 assert.equal(await q.inputValue('[name=note]'),note);
 assert(await q.isHidden('#inquiry-plan-delta'));
 // 带有附加商品的询价，回改时只更新方案，不改姓名、留言、买家数量或附加商品。
 const contact='fixture@example.invalid',personal='Keep aisle 2 clear.';
 await q.fill('[name=contact]',contact);await q.fill('[name=quantity]','75 racks');
 await q.fill('#inquiry-plan-memo',personal);
 assert.equal(await q.inputValue('[name=note]'),note+'\n'+personal);
 await q.click('#inquiry-plan-edit');await q.waitForURL(base+prefix+'store-planner/');
 await q.waitForFunction(()=>!document.querySelector('main').inert);
 const messages=JSON.parse(await q.textContent('#messages'));
 assert.equal(await q.textContent('#return-status'),messages.editSession);
 assert.notEqual(await q.inputValue('#style'),await original.inputValue('#style'));
 await switchStyle(q);
 await q.click('#quote-plan');
 assert.equal(await q.textContent('#quote-privacy'),messages.revisePrivacy);
 const revised=await q.inputValue('#quote-summary');
 assert.notEqual(revised,note);
 assert.equal(await q.textContent('#quote-next'),messages.updateDesign);
 await q.click('#quote-next');await q.waitForURL(base+prefix+'inquiry/');
 await q.locator('#inquiry-plan-card').waitFor();
 assert.equal(await q.inputValue('[name=note]'),revised+'\n'+personal);
 assert.equal(await q.inputValue('[name=contact]'),contact);
 assert.equal(await q.inputValue('[name=quantity]'),'75 racks');
 assert.match(await q.inputValue('[data-item-field=quantity]'),/^500\s/);
 // 重新打开设计室并另作编辑，不能覆盖刚刚交接的修订版。
 await q.goto(base+prefix+'store-planner/');
 await q.waitForFunction(()=>!document.querySelector('main').inert);
 await switchStyle(q);
 await q.waitForFunction(text=>document.querySelector('#draft-open').textContent===text,messages.draftReady);
 await q.goto(base+prefix+'inquiry/');
 await q.locator('#inquiry-plan-edit').waitFor();
 assert.equal(await q.inputValue('[name=note]'),revised+'\n'+personal);
 await q.fill('[name=note]','Edited by buyer: '+personal);
 await q.click('#inquiry-plan-edit');
 await q.waitForURL(base+prefix+'store-planner/');
 await q.waitForFunction(()=>!document.querySelector('main').inert);
 assert.equal(await q.textContent('#return-status'),messages.editSession);
 await q.click('#quote-plan');
 assert.equal(await q.inputValue('#quote-summary'),revised);
 await q.click('#quote-next');await q.waitForURL(base+prefix+'inquiry/');
 const review=q.locator('#inquiry-plan-merge');
 await review.locator('textarea').fill(personal);
 await q.reload();await review.waitFor();
 assert.equal(await review.locator('textarea').inputValue(),personal);
 assert(await q.isDisabled('#inquiry-plan-edit'));
 assert.equal(await q.inputValue('[name=note]'),'Edited by buyer: '+personal);
 await review.locator('.plan-edit').click();
 await q.reload();await q.locator('#inquiry-plan-card').waitFor();
 assert(!await review.count());
 assert.equal(await q.inputValue('[name=note]'),revised+'\n'+personal);
 assert.equal(await q.inputValue('[name=quantity]'),'75 racks');
 assert.equal(await q.inputValue('[name=contact]'),contact);
 await importSheet(q,base,prefix);
 assert(!(await q.isChecked('[data-keep-plan-note]')));
 await q.click('[data-import-replace]');await q.reload();
 await q.locator('[name=product]').waitFor();
 assert.match(await q.inputValue('[name=product]'),/Cup/);
 assert.equal(await q.inputValue('[name=note]'),personal);
 assert.equal(await q.inputValue('[name=contact]'),contact);
 assert(await q.isHidden('#inquiry-plan-card'));
}

export async function quoteHandoff(p,{base,prefix,messages,fit,label}){
 const ctx=p.context(),posts=[],errors=[];
 const requests=async r=>{
  const req=r.request(),url=new URL(req.url());
  if(req.method()!=='GET'){posts.push(req.method());return r.abort()}
  if(url.origin!==base)return r.abort();
  if(url.pathname==='/api/consent-region')return r.fulfill({json:{policy:'quiet-denied',gpc:true}});
  if(url.pathname.startsWith('/api/'))return r.abort();
  return r.continue();
 };
 await ctx.route('**/*',requests);
 const button=p.locator('#quote-plan'),dlg=p.locator('#quote-review');
 await button.click();
 await fit();
 const data=await p.inputValue('#quote-summary');
 assert(data.includes((await p.inputValue('#area'))+' m²'));
 assert(!/no-public-name|\.png|\.pdf|data:image|\.glb/i.test(data));
 await dlg.locator('[data-close]').click();
 assert.equal(ctx.pages().length,1);
 await button.click();
 if(await p.isVisible('#review-scope')){
  // 外部工程不应默认沿用本机报价选择。先取消一次，再明确确认界面上的范围。
  const cancel=p.waitForEvent('dialog');
  const action=p.click('#quote-next');
  const prompt=await cancel;
  assert.equal(prompt.type(),'confirm');
  assert(prompt.message().includes(messages.confirmScope));
  await prompt.dismiss();await action;
  assert.equal(ctx.pages().length,1);
  assert(await dlg.isVisible());
  p.once('dialog',d=>d.accept());
 }
 const [q]=await Promise.all([ctx.waitForEvent('page',{timeout:18000}),p.click('#quote-next')]);
 try{
  q.on('pageerror',e=>errors.push(e.message.slice(0,140)));
  await q.waitForURL(base+prefix+'inquiry/',{timeout:18000});
  await q.locator('#inquiry-plan-notice').waitFor({timeout:18000});
  assert.equal(await q.textContent('#inquiry-plan-notice'),messages.quoteReady,label);
  assert.equal(await q.inputValue('[name=note]'),data,label);
  assert(data.length<=1300,label+' 方案要给买家留出留言空间');
  assert(await q.isVisible('#inquiry-plan-card'));
  assert.equal(await q.inputValue('#inquiry-plan-memo'),'');
  await q.click('.plan-toggle');assert.equal(await q.textContent('.plan-body'),data);
  await q.click('.plan-toggle');assert(await q.isHidden('.plan-body'));
  assert.equal(await q.inputValue('[name=product]'),data.split('\n')[0]);
  const qty=await q.inputValue('[name=quantity]');
  assert(qty&&data.includes(qty));
  assert.equal(await q.inputValue('[name=contact]'),'');
  assert(await q.locator('[name=note]').isVisible());
  assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  assert.equal(await q.evaluate(()=>!!window.opener),false);
  assert.deepEqual(posts,[]);
  assert.deepEqual(errors,[]);
  await dlg.waitFor({state:'hidden'});
  const planned=Number(qty.match(/\d+/)?.[0]);
  assert(planned>0,label+' 缺少原方案节数');
  await q.fill('[name=quantity]',qty.replace(String(planned),String(planned+5)));
  await q.fill('[name=product]',data.split('\n')[0]+' / Lagos');
  assert((await q.innerText('#inquiry-plan-delta')).includes('+5'),label+' 改名应保留方案关联');
  assert.equal(await q.inputValue('[name=note]'),data);
  const adjusted=await q.inputValue('[name=quantity]');
  await q.click('.inquiry-product-add');
  assert.equal(await q.inputValue('#inquiry-overall-quantity'),'');
  assert.equal(await q.inputValue('[name=quantity]'),adjusted);
  assert((await q.innerText('#inquiry-plan-delta')).includes('+5'));
  await q.click('.inquiry-item-remove');
  assert.equal(await q.inputValue('[name=quantity]'),adjusted);
  assert((await q.innerText('#inquiry-plan-delta')).includes('+5'));
  await q.fill('[name=quantity]',qty);
  await q.fill('[name=product]',data.split('\n')[0]);
  assert(await q.isHidden('#inquiry-plan-delta'));
  if(prefix==='/en/'){
   await appendSheet(q,base,prefix,qty,data,p);
   assert.deepEqual(posts,[]);assert.deepEqual(errors,[]);
  }
  if(prefix==='/'){
   const baseline=Number(qty.match(/^\d+/)?.[0]);
   assert(baseline>0);
   const revised=String(baseline+4),details=data+'\nQA: 预留一排';
   await q.fill('[name=quantity]',revised);
   await q.fill('[name=note]',details);
   const delta=q.locator('#inquiry-plan-delta');
   await delta.waitFor();
   assert((await delta.innerText()).includes('+4'));
   assert(await q.isHidden('#inquiry-quantity-hint'));
   assert.equal(await q.getAttribute('[name=quantity]','aria-describedby'),'inquiry-plan-delta');
   assert.equal(await q.inputValue('[name=note]'),details);
   for(const amount of [revised+' kg',baseline+' kg',revised+' 箱','50%']){
    await q.fill('[name=quantity]',amount);
    assert((await delta.innerText()).includes(messages.checkUnits),amount);
    assert(!/[+]\d/.test(await delta.innerText()));
    assert.equal(await q.inputValue('[name=quantity]'),amount);
   }
   await q.fill('[name=quantity]',revised);
   await q.click('.inquiry-product-add');
   assert(await q.isHidden('.inquiry-total-allocate'));
   assert.equal(await q.inputValue('#inquiry-overall-quantity'),'');
   assert.equal(await q.inputValue('[name=quantity]'),revised);
   assert((await delta.innerText()).includes('+4'));
   await q.click('.inquiry-item-remove');
   assert.equal(await q.inputValue('[name=quantity]'),revised);
   assert((await delta.innerText()).includes('+4'));
   assert.equal(await q.inputValue('[name=note]'),details);
   await q.fill('[name=quantity]',qty);assert(await delta.isHidden());
   assert(await q.isVisible('#inquiry-quantity-hint'));
   await q.fill('[name=quantity]',revised);
   await q.click('#inquiry-plan-unlink');
   assert(await delta.isHidden());
   await q.click('.inquiry-product-add');
   assert.equal(await q.inputValue('#inquiry-overall-quantity'),'');
   assert.equal(await q.inputValue('[name=quantity]'),revised);
   await q.click('.inquiry-item-remove');
   assert.equal(await q.inputValue('[name=note]'),details);
   assert.equal(await q.inputValue('[name=quantity]'),revised);
   await q.click('.inquiry-draft-clear');await q.click('.inquiry-clear-confirm');
   assert(await q.isHidden('#inquiry-plan-notice'));
   assert.equal(await q.inputValue('[name=product]'),'');
  }
 }finally{await q.close();await ctx.unroute('**/*',requests)}
}

async function sketch(p,kind,analyze=false){
 const url=await p.evaluate(({kind,analyze})=>{
 const c=document.createElement('canvas');c.width=960;c.height=840;
 const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
 g.save();if(kind==='skew'){g.translate(480,420);g.rotate(8*Math.PI/180);g.translate(-480,-420)}
 const h=kind==='narrow'?27:kind==='wide'?108:kind==='storefront'?245:54;
 g.strokeStyle='#181818';g.lineWidth=9;g.lineJoin='miter';g.beginPath();
 g.moveTo(480-h,720);g.lineTo(120,720);g.lineTo(120,120);
 if(kind==='L'){g.lineTo(600,120);g.lineTo(600,360);g.lineTo(840,360)}
 else{if(kind==='U'){g.lineTo(360,120);g.lineTo(360,420);g.lineTo(600,420);g.lineTo(600,120)}
 if(kind==='two'){g.lineTo(428,120);g.moveTo(532,120)}
 g.lineTo(840,120)}
 g.lineTo(840,720);g.lineTo(480+h,720);g.stroke();
 if(kind==='wall'||kind==='partition'){g.beginPath();g.moveTo(kind==='wall'?120:210,345);g.lineTo(450,345);g.stroke()}
 if(kind==='many'){
 g.fillStyle='#141414';
 for(let i=0;i<6;i++)for(let j=0;j<6;j++)g.fillRect(168+i*120,158+j*100,15,15);
 }
 if(!['wall','partition','two','L','U','skew','many','empty','storefront','title'].includes(kind)){
 for(const x of kind==='square'||kind==='outline'?[234,390]:[300,660]){g.fillStyle='#141414';if(kind==='hollow'||kind==='outline'){g.lineWidth=3;g.strokeRect(x-12,348,24,24)}else g.fillRect(x-13,347,26,26)}
 }
 g.restore();if(kind==='border'||kind==='frame'){g.lineWidth=kind==='frame'?3:8;g.strokeRect(30,20,900,800)}
 if(kind==='title'){
  g.lineWidth=2;g.strokeRect(20,16,920,808);g.strokeRect(20,790,920,34);g.strokeRect(745,790,195,34);
  g.font='18px sans-serif';g.fillText('GROUND FLOOR PLAN  1:100',490,815);
 }
 if(analyze){
  const G=window.plannerCheck,result=G.trace(c);
  const {outline,door,blocks,confident,corrected}=result;
  const {w,d}=G.bounds(outline);
  return {w,d,confident,n:outline.length,blocks:blocks.length,corrected:!!corrected,extra:door.extra?.length||0,width:G.doorInfo(outline,door,120).width};
 }
 return c.toDataURL('image/png');
 },{kind,analyze});
 if(analyze)return url;
 const source=Buffer.from(url.split(',')[1],'base64');
 await p.setInputFiles('#file',{name:'check-'+kind+'.png',mimeType:'image/png',buffer:source});
 await p.locator('#edit').waitFor();
 await p.fill('#target',kind==='many'?'480':kind==='U'?'100':kind==='L'?'104':'120');
 await p.locator('#target').blur();

}

export async function openingCases(p,via){
 const accept=d=>d.accept();
 p.on('dialog',accept);
 try{
  await sketch(p,'two');
  const edit=p.locator('#edit'),width=p.locator('#door-width');
  assert.equal(await p.locator('#entry-pick option').count(),3);
  for(const v of ['0.30','13','abc']){
   await width.fill(v);await p.click('#apply');
   assert(await edit.isVisible());
   assert(await p.textContent('#edit-msg'));
  }
  await width.fill('１，２５');
  await p.selectOption('#entry-pick','1');
  await width.fill('١٫٥');
  await p.click('#apply');await edit.waitFor({state:'hidden'});
  const file=await via('project'),saved=JSON.parse(file.toString());
  assert.equal(saved.plan.door.fixed,1.25);
  assert.equal(saved.plan.door.extra[0].fixed,1.5);
  await p.fill('#area','128');await p.press('#area','Enter');
  await p.setInputFiles('#project-file',{name:'case.json',mimeType:'application/json',buffer:file});
  await p.waitForFunction(()=>document.querySelector('#area').value==='120');
  await p.click('#calibrate');assert.equal(await width.inputValue(),'1.25');
  await p.selectOption('#entry-pick','1');assert.equal(await width.inputValue(),'1.5');
  await p.click('#remove-exit');
  assert.equal(await p.locator('#entry-pick option').count(),2);
  await p.click('#undo');
  assert.equal(await p.locator('#entry-pick option').count(),3);
  await edit.locator('[data-close]').click();
 }finally{p.off('dialog',accept)}
}

// 在独立空白页运行与线上一致的几何模块，避免把调试接口暴露给访客。
async function regressionPlans(p){
 const cases=['base','double880','double900','double920','double960','grey','posts','partition','thin','slant','dimension','text','swing','units'];
 const reviews=['light','nearWhite','cross','slash','reverse','doubleLeaf','windows','arrow','axes','axes3','axes4','borderTable'];
 for(const kind of [...cases,...reviews]){
  const info=await p.evaluate(kind=>{
   const G=window.plannerCheck,c=document.createElement('canvas');
   c.width=Number(kind.slice(6))||960;c.height=840;
   const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
   const line=(points,w=10,col='#171717')=>{
    g.strokeStyle=col;g.lineWidth=w;g.beginPath();
    for(const [x,y] of points)g.lineTo(x,y);
    g.stroke();
   };
   line([[426,720],[120,720],[120,120],[840,120],[840,720],[534,720]]);
   if(kind==='windows'){
    g.fillRect(315,105,330,30);
    for(const y of [116,124])line([[314,y],[646,y]],1);
   }
   if(kind==='arrow'){
    line([[480,784],[480,646]],5);line([[460,672],[480,646],[500,672]],5);
   }
   if(kind==='doubleLeaf')for(const sign of [-1,1]){
    const x=480+54*sign;line([[x,720],[x,666]],3);
    g.beginPath();g.arc(x,720,54,sign>0?Math.PI:1.5*Math.PI,sign>0?1.5*Math.PI:2*Math.PI);g.stroke();
   }
   if(kind==='borderTable'){
    g.lineWidth=1;g.strokeRect(28,23,904,794);g.strokeRect(676,726,256,91);g.strokeRect(676,773,256,44);
   }
   if(['light','nearWhite','cross','axes','axes3','axes4','borderTable','slash','reverse'].includes(kind)){
    for(const x of [310,620])for(const y of [265,575]){
     if(kind==='slash'||kind==='reverse'){
      const sign=kind==='slash'?1:-1;
      g.lineWidth=2;g.strokeRect(x-16,y-16,32,32);
      line([[x-16,y-16*sign],[x+16,y+16*sign]],2);continue;
     }
     g.fillStyle=kind.startsWith('axes')?'#333':kind==='nearWhite'?'#f5f5f5':'#ddd';g.fillRect(x-16,y-16,32,32);
     if(kind==='cross'){
      g.lineWidth=1;g.strokeRect(x-16,y-16,32,32);
      for(const s of [-1,1])line([[x-16,y+16*s],[x+16,y-16*s]],1);
     }
    }
    if(kind==='axes'){
     for(const x of [310,620])line([[x,69],[x,780]],1);
     for(const y of [265,575])line([[60,y],[905,y]],1);
    }
    if(kind==='axes3'||kind==='axes4'){
     const stroke=kind==='axes3'?3:4;
     for(const x of [310,620])line([[x,69],[x,780]],stroke,'#999');
     for(const y of [265,575])line([[60,y],[905,y]],stroke,'#999');
    }
   }
   if(kind.startsWith('double'))line([[426,709],[131,709],[131,131],[829,131],[829,709],[534,709]],3);
   if(kind==='swing'){
    line([[426,720],[426,612]],4);
    g.lineWidth=2;g.beginPath();g.arc(426,720,108,-Math.PI/2,0);g.stroke();
   }
   if(kind==='slant')line([[161,269],[736,566]],12);
   if(kind==='thin'||kind==='partition')line([[161,269],[736,269]],kind==='thin'?1:12,kind==='thin'?'#111':'#bbb');
   g.fillStyle='#999';
   if(kind==='grey'||kind==='posts')for(const x of [254,330,630,706]){
    if(kind==='grey')g.fillRect(x-15,282,30,30);
    else g.fillRect(x-9,267,18,62);
   }
   g.fillStyle='#141414';
   if(kind==='dimension'){
    line([[120,280],[840,280]],3);
    for(const x of [120,300,660,840])line([[x,268],[x,292]],2);
    g.font='16px sans-serif';g.fillText('12 000',452,274);
   }
   if(kind==='text'){g.font='bold 32px sans-serif';g.fillText('SHOP  120 m²',366,321);g.fillText('STOCK',225,659)}
   if(kind==='units'){
    g.font='bold 16px monospace';g.fillText('SHOP   120 m²',236,356);g.fillText('STOCK',235,470);
    g.lineWidth=3;g.strokeRect(605,510,28,28);g.strokeRect(649,510,28,28);
    g.fillStyle='#aaa';g.fillRect(240,546,19,57);
   }
   const raw=G.trace(c);
   let m;
   try{m=G.layout(raw,{series:'real'})}
   catch(e){throw Error(kind+'：'+e.message+' '+JSON.stringify({outline:raw.outline,blocks:raw.blocks,door:raw.door}))}
   if(kind==='base')for(const fixed of [undefined,1.8]){
    const door={...raw.door,fixed},P=raw.outline,next=P.slice();
    next.splice(door.edge+1,0,G.mix(...G.edges(P)[door.edge],.75));
    const changed=G.remapDoors(P,next,door,120);
    const d=G.doorInfo(P,door,120).width-G.doorInfo(next,changed,120).width;
    const merged=G.mergeStraight({...raw,door:changed,outline:next},120);
    const after=G.layout(merged,{series:'real'});
    const ids=m=>m.units.map(r=>[r.id,r.cat,r.fixture,...r.c.map(n=>n.toFixed(4))]);
    if(Math.abs(d)>1e-6||JSON.stringify(ids(after))!==JSON.stringify(ids(G.layout({...raw,door},{series:'real'}))))throw Error('加点改变门宽或货架');
   }
   const covered=kind==='windows'?G.layout({...raw,windows:raw.windows.map(w=>({...w,sill:undefined}))},{series:'real'}):m;
   if(kind==='windows'){
    const {edge,t}=raw.windows[0];
    const door={...raw.door,extra:[{edge,t,fixed:1.9}]};
    const conflict=G.site({...raw,door},{area:120}).glazing;
    if(conflict?.pieces.length!==2)throw Error('未定位落地窗中的门洞');
    const split=G.site({...raw,door,windows:conflict.pieces},{area:120});
    if(split.glazing||Math.abs(split.windows.reduce((n,w)=>n+w.width,1.9)-m.windows[0].width)>.001)throw Error('门窗分段宽度不守恒');
   }
   return {coords:raw.blocks,n:m.blocks.length,angle:m.blocks[0]?.U,found:raw.found,count:m.info.count,
    legacyCount:covered.info.count,glass:m.windows.length,blockedWindow:m.units.some(r=>G.coversWindow(m,r)),reviewed:!!raw.review.columns,
    width:m.door.width,doors:m.openings.length,
    blocked:m.units.some(r=>m.blocks.some(b=>G.overlap(r,b)))};
  },kind);
  const expected=kind==='units'?3:['posts','grey','light','nearWhite','cross','slash','reverse','axes','axes3','axes4','borderTable'].includes(kind)?4:['slant','thin','partition'].includes(kind)?1:0;
  const msg=kind+': '+JSON.stringify(info);
  assert.equal(info.n,expected,msg);
  assert(info.found&&!info.blocked,msg);
  if(reviews.includes(kind))assert(info.doors===1&&Math.abs(info.width-1.8)<.06,msg);
  if(kind==='units')assert(info.coords.every(([,y])=>y>=500),msg);
  if(kind==='slant')assert(Math.abs(info.angle[1])>.3&&Math.abs(info.angle[0])>.6,msg);
  if(['slash','reverse','nearWhite'].includes(kind))assert(info.reviewed,msg);
  if(kind==='windows'){
   assert.equal(info.glass,1,msg);
   assert.equal(info.count,29,msg);
   assert(!info.blockedWindow,msg);
   assert.equal(info.legacyCount,36,msg);
  }else if(!expected)assert.equal(info.count,36,msg);
 }
 // 轻微倾斜时，墙体抗锯齿不能在室内多留一条禁放区。
 for(const angle of [0,.3,.6,1]){
  const result=await p.evaluate(angle=>{
   const G=window.plannerCheck,c=document.createElement('canvas');
   c.width=1000;c.height=880;
   const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
   g.translate(500,430);g.rotate(angle*Math.PI/180);g.translate(-500,-430);
   g.strokeStyle=g.fillStyle='#222';g.lineWidth=9;g.beginPath();
   for(const [x,y] of [[446,730],[140,730],[140,130],[860,130],[860,730],[554,730]])g.lineTo(x,y);
   g.stroke();
   for(const [x,y] of [[620,265],[305,275],[305,585],[695,585]])g.fillRect(x-16,y-16,32,32);
   const m=G.layout({...G.trace(c),refine:true},{area:120,series:'real'});
   return [m.blocks.length,m.info.count,m.units.some(r=>m.blocks.some(b=>G.overlap(r,b)))];
  },angle);
  assert.deepEqual(result,[4,34,false],'四柱图倾斜 '+angle+'°');
 }
 console.log('%d 种墙线、门窗、柱子与图纸标注及自动、固定门宽、4 组微倾角回归通过。',cases.length+reviews.length);
}

async function placementChecks(p){
 const result=await p.evaluate(()=>{
  const G=window.plannerCheck;
  const narrow=G.layout({outline:[[0,0],[2,0],[2,12],[0,12]],door:{edge:2,t:.5,fixed:1.3},blocks:[]},{area:24,series:'real',spacing:1.8});
  const m=G.layout(G.SAMPLES[0],{series:'real'});
  const r=G.createRack(m,'real_center',2);
  r.c=[-3.11,-2.4];r.U=[0,1];
  const next=G.adjustRack(m,r),added=next.units.find(u=>u.id===r.id);
  const restored=G.restorePlacements(m,JSON.parse(JSON.stringify(G.placements(next))));
  const original=G.adjustRack(restored,added,true);
  const bad=[];
  // 收银台离中柜很近，但两节架之间仍有数米通道。不能只报后一个数。
  const close=G.adjustRack(m,{...r,c:[2.79,-1.9],U:[1,0]});
  if(!close.cashTight||Math.abs(close.checkout.d-.035)>1e-6||
     close.checkout.rack!==r.id||!close.notes.some(s=>s.includes('0.035'))||
     !G.restorePlacements(m,G.placements(close)).cashTight)bad.push('checkout');
  if(G.layout(G.SAMPLES[0],{series:'real',cash:false}).checkout)bad.push('no checkout');
  const circle=(x,z)=>({c:[x,z],w:1.204,d:1.204,U:[1,0],fixture:'real_round'});
  const a=circle(0,0),b=circle(1.16,1.15);
  if(G.placementOverlap(a,b)||!G.placementOverlap(a,circle(.8,.8))||
   !G.placementOverlap(a,b,.45)||Math.abs(G.roundGap([a,b]).d-.429)>0.004)bad.push('round');
  for(const at of [[200,1],m.blocks[0].c,m.units[2].c,m.apron.c]){
   const copy=G.placements(next);copy.rows[0][3]=at;
   try{G.restorePlacements(m,copy);bad.push(at)}catch{}
  }
  const n=[];
  for(let k=0;k<6;k++)for(const def of G.FIXTURES)for(const shift of [1,2]){
   const slots=G.positions(def.id,k,G.PRODUCTS,2,shift);
   if(!slots.output.length||slots.misses)bad.push([def.key,k,shift]);
   for(const [i,o] of slots.output.entries()){
    const l=G.deckSpec(def.id,o.level),cell=o.cell;
    if(l.blocks.some(b=>G.overlap(cell,b))||o.item.h>l.clearance||
     G.footprint(cell).some(([x,z])=>l.radius?Math.hypot(x,z)>l.radius+.001:Math.abs(x-l.x)>l.w/2+.001||Math.abs(z)>l.d/2+.001)||
     slots.output.slice(i+1).some(q=>q.level===o.level&&G.overlap(cell,q.cell)))bad.push([def.key,k,shift,i]);
   }
   n.push(slots.output.length);
  }
  return {gap:narrow.facing?.d,n:n.length,bad,original:original.info.count,total:next.info.count,after:restored.info.count};
 });
 assert(Math.abs(result.gap-1.184)<1e-5,'相对架面净距');
 assert.deepEqual(result.bad,[]);
 assert.equal(result.original,36);assert.equal(result.total,37);assert.equal(result.after,37);
 assert.equal(result.n,84);
 console.log('通道净距、手工增删、存档约束和额外 84 组轮换陈列通过。');
}

async function areaCases(p){
 const tests=await p.evaluate(()=>{
  const G=window.plannerCheck;
  const valid=[['10,000','en'],['１０，０００','zh'],['١٠٬٠٠٠','ar'],['10.000','de'],
   ['10.000','es'],['10.000','it'],['10.000','pt'],['10.000','tr'],['10 000','fr'],['10 000','ru']];
  if(valid.some(([raw,lang])=>G.readArea(raw,8,lang)!==10000))throw Error('分组面积数值解析错误');
  for(const raw of ['7.99','10000.01','10001','10.001','1e4','8.999','10 00']){
   if(!Number.isNaN(G.readArea(raw,8,'zh')))throw Error('错误面积被接受：'+raw);
  }
  const sizes=[8,8.01,24,120,1501,10000];
  return sizes.map(area=>{
   const input={...G.estimatedRoom(area),areaOnly:true};
   const m=G.recommend(input,{...G.CONFIG,area,series:'real',smart:true,spacing:area<9?1.8:1.2});
   const grid=G.nearby(),kinds=new Set();
   for(const r of m.units){
    if(!G.fits(m.outline,r)||G.overlap(r,m.apron,.06))throw Error('越界或入口受阻');
    if(grid.around(r).some(t=>G.placementOverlap(r,t,-.0002)))throw Error('柜体重叠');
    grid.add(r);
    if(r.fixture)kinds.add(r.fixture);
   }
   if(m.blocks.length||!m.info.count||m.removed.length||m.cashTight||
      m.facing?.d<m.config.spacing-1e-5||m.radial?.d<m.config.spacing-1e-5)throw Error('自动排架净距或连通性异常：'+area);
   return {area:m.area,count:m.info.count,kinds:kinds.size};
  });
 });
 for(const row of tests)if(row.area>=120)assert.equal(row.kinds,7);
 assert(tests.at(-1).count>3000&&tests.at(-1).count<=9999);
 const modern=await p.evaluate(async()=>{
  const G=window.plannerCheck;
  const check=async(area,strategy,room={})=>{
   const input={...G.estimatedRoom(area,room),areaOnly:true};
   const options={...G.CONFIG,area,series:'real',strategy,smart:true};
   const phases=[],m=await G.phasedLayout(input,options,n=>phases.push(n));
   if(phases.join(',')!=='1,2')throw Error('未分阶段计算双向方案');
   const index=G.nearby(),types=new Map();
   for(const r of m.units){
    if(!G.fits(m.outline,r)||G.overlap(r,m.apron,.06))throw Error('遮挡入口或越界：'+strategy);
    if(index.around(r).some(t=>G.placementOverlap(r,t,-.0002)))throw Error('货架与展台重叠：'+strategy);
    index.add(r);
    if(r.fixture)types.set(r.fixture,(types.get(r.fixture)||0)+1);
   }
   if(m.removed.length||m.cashTight||m.facing?.d<1.2-1e-5||m.radial?.d<1.2-1e-5)throw Error('通道过窄：'+strategy);
   const features=['table','steps','round','end'].map(k=>types.get('real_'+k)||0);
   return {n:m.info.count,cash:m.info.cash,kinds:types.size,features,
    width:m.box.w,depth:m.box.d,door:m.door.width,offset:input.door.t};
  };
  return [await check(100,'balanced'),await check(10000,'balanced'),await check(10000,'capacity'),
   await check(10000,'experience'),await check(360,'balanced',{width:15,door:2,side:-1})];
 });
 const [small,large,capacity,experience,measured]=modern;
 assert(small.n>=29&&small.kinds===7,'小店必须尝试转向补位');
 for(const m of [large,capacity,experience]){
  assert(m.kinds===7&&m.cash>1&&m.features.every(n=>n>1),'大店分散设置展示、边柜和收银区');
 }
 assert(capacity.n>large.n&&large.n>experience.n);
 assert(experience.features.reduce((s,n)=>s+n)>capacity.features.reduce((s,n)=>s+n));
 assert(Math.abs(measured.width-15)<1e-5&&Math.abs(measured.depth-24)<1e-5);
 assert(measured.door===2&&measured.offset>.5);
 console.log('十语面积输入、8–10,000 ㎡ 无图混排、通道和柜位检查通过。');
}

async function mixedCabinets(p){
 const checks=await p.evaluate(()=>{
  const G=window.plannerCheck;
  return [[1,0],[0,1],[-1,0],[0,-1]].map(([u,v])=>{
   const words=[],boxes=[];
   function add(x,spec,width,depth,label=[]){
    boxes.push({x,y:100,w:u?width:depth,h:u?depth:width,closed:true,outlined:true,corners:4});
    words.push({t:spec,x,y:100,u,v,h:6});
    label.forEach((t,j)=>words.push({t,x:x+u*j*6-6*v,y:100+v*j*6+6*u,u,v,h:6}));
   }
   add(100,'1000*375',100,37.5,['挂摆边柜']);
   add(300,'新型挂摆通用中柜1200*660*1420',120,66);
   add(500,'1000*660*1400',100,66,['中柜']);
   add(700,'1000*660*1400',100,66,['挂','摆','中','柜']);
   add(900,'挂摆边柜1030*360*2660',103,36);
   add(1100,'1000*375',100,37.5,['端头挂钩']);
   const {hits}=G.cabinetMarks({words,lines:[],boxes},100);
   return hits.map(r=>{
    const m=r.mixed&&G.mixedMount({type:r.kind,size:r.h||2.18,w:r.w,d:r.d});
    return [r.kind,!!r.mixed,m?.faces||0,m?.levels||0,m?.count||0,G.matchingModels(r).map(f=>f.key)];
   });
  });
 });
 for(const actual of checks)assert.deepEqual(actual,[
  ['wall',true,1,2,40,[]],['island',true,2,2,40,[]],['island',false,0,0,0,[]],
  ['island',true,2,2,32,[]],['wall',true,1,2,48,['hook']],['wall',false,0,0,0,[]]
 ]);
}

export async function geometryCases(browser){
 const files=['scan','plan','models','fixtures','fixture-stock','arrange','drawn-layout','recommend','limits','nearby','cabinet-marks','cad-details','classic-stock','clearance','peg-stock','distant-goods'];
 const source=files.map(x=>"export * from './scripts/store-planner/"+x+".js';").join('\n');
 const built=await build({stdin:{contents:source,resolveDir:process.cwd()},platform:'browser',bundle:true,format:'iife',globalName:'plannerCheck',write:false});
 const p=await browser.newPage();
 try{
  const markup=await readFile('store-planner/index.html','utf8');
  await p.setContent(markup.match(/<script id="messages" type="application\/json">[\s\S]*?<\/script>/)[0]);
  await p.addScriptTag({content:built.outputFiles[0].text});
  await detailChecks(p);
  // 人造单格：软件预览只在全景和远处切换。原位置、精模矩阵和导出数据保持不变。
  await p.evaluate(()=>{
   const resources=new Set(),far=window.plannerCheck.distantGoods(resources);
   const group={id:1,add(o){this.merged=o}};
   const cell=far.bin(group,3,4),matrix=new Float32Array([.2,0,0,0,0,.3,0,0,0,0,.1,0,3,1,4,1]);
   const original=matrix.slice();
   const mesh={count:1,instanceMatrix:{array:matrix},instanceColor:{array:new Float32Array([1,.3,.6])}};
   cell.meshes.push(mesh);far.finish();
   const shape=group.merged.geometry,positions=shape.attributes.position;
   if(positions.count!==4||shape.index.count!==12||Math.abs(positions.getX(0)-3.1)>1e-5||
      Math.abs(positions.getY(0)-1.15)>1e-5||Math.abs(positions.getZ(0)-4.05)>1e-5||
      shape.attributes.color.getX(0)!==1)throw Error('远景空间、朝向或颜色不符');
   const expect=(camera,w,lite)=>{
    mesh.visible=true; // 每帧先按陈列进度恢复原件，再按相机选择档位。
    far.update(camera,w);
    if(group.merged.visible!==lite||mesh.visible===lite||
       !original.every((v,i)=>v===matrix[i]))throw Error('近景、远景或导出档位不符');
   };
   const orbit={right:50,left:-50};
   const inside={isPerspectiveCamera:true,position:{x:4,z:64},projectionMatrix:{elements:[1]}};
   expect(orbit,390,true);
   expect({left:-8,right:8},390,false);
   expect(inside,390,true);
   expect({...inside,projectionMatrix:{elements:[5]}},390,false);
   expect({...inside,position:{x:4,z:7}},390,false);
   expect(orbit,390,true);
   expect(null,0,false);
   for(const item of resources)item.dispose();
  });
  await areaCases(p);
  await mixedCabinets(p);
  await regressionPlans(p);
  await placementChecks(p);
  // 区分独立新增、接在原排末端、删除中段、转向和展台，不依赖来源标记计数。
  const rows=await p.evaluate(()=>{
   const G=window.plannerCheck,room={outline:[[0,0],[9,0],[9,7],[0,7]],blocks:[],openings:[]};
   const rack=(id,x,y,drawing)=>({id,w:1,d:.75,type:'island',c:[x,y],U:[1,0],drawing});
   const a=rack('a',2,2,'island'),b=rack('b',3,2),c=rack('c',4,2,'acrylic');
   const extra=rack('d',3,5),table=rack('t',6,2,'table'),turn={...b,U:[0,1]};
   const count=(...units)=>G.reviewDrawing({...room,units}).rows;
   return [count(a,b),count(a,b,c,extra),count(a,c),count(a,turn,c),count(a,table),G.sameRun([a,b,c,extra],c).length];
  });
  assert.deepEqual(rows,[1,2,2,3,1,3]);
  const origins=await p.evaluate(()=>{
   const basis=patch=>window.plannerCheck.drawingBasis({drawn:true,area:56,paperArea:56,units:[],...patch});
   return [basis({}),basis({units:[{manual:true}]}),basis({units:[{placed:true}]}),
    basis({dropped:['a']}),basis({area:51}),basis({drawn:false})];
  });
  assert.deepEqual(origins,['cadOriginal','cadOriginal','revisedPlan','revisedPlan','revisedPlan','cadAuto']);
  const cases=['clean','border','frame','two','L','U','skew','square','outline','narrow','wide','many','wall','partition','storefront','title'];
  for(const kind of cases){
   const row=await sketch(p,kind,true);
   const detail=kind+': '+JSON.stringify(row);
   assert(row.confident&&Math.abs(row.w-720)<6&&Math.abs(row.d-600)<6,detail);
   assert.equal(row.n,kind==='U'?8:kind==='L'?6:4,detail);
   const expected=['wall','partition'].includes(kind)?1:kind==='many'?36:['two','L','U','skew','title','storefront'].includes(kind)?0:2;
   assert.equal(row.blocks,expected,detail);
   assert.equal(row.extra,kind==='two'?1:0,detail);
   if(kind==='skew')assert(row.corrected,detail);
   if(!['L','U'].includes(kind))assert(Math.abs(row.width-(kind==='narrow'?.9:kind==='wide'?3.6:kind==='storefront'?490/60:1.8))<.08,detail);
  }
  const checks=await p.evaluate(()=>{
   const G=window.plannerCheck;
   const r={fixture:'real_round',id:'circle',w:1.204,d:1.204,c:[0,0],U:[1,0]};
   const other={...r,id:'round2',c:[1.04,1.044]};
   const actual=G.roundGap([r,other]);
   if(Math.abs(actual.d-(Math.hypot(...other.c)-1.204))>1e-6||G.facingGap([r,other],[],[]))throw Error('圆架应按圆周而不是方形外框测距');
   const closed=G.layout({...G.SAMPLES[0],blocks:[[.1,3.8,11.9,4.2]]},{series:'real'});
   const errors=[];
   let combinations=0;
   const retired=['snack','can','cereal','miniTin'];
   if(G.UNASSIGNED!==6||G.PRODUCTS.length!==23||G.PRODUCTS.some(p=>retired.includes(p.id)))errors.push('商品库含已下架品类或数量不符');
   if(G.PRODUCTS.filter(p=>p.cat===4).map(p=>p.id).join()!=='notebook,pencilBox,penCase')errors.push('05 区应为文具');
   for(const f of G.FIXTURES)for(let d=0;d<3;d++){
    if(G.positions(f.id,G.UNASSIGNED,G.PRODUCTS,d).output.length)errors.push([f.key,'待确认不应自动铺货']);
    combinations++;
   }
   for(const f of G.FIXTURES)for(let k=0;k<G.UNASSIGNED;k++)for(let d=0;d<3;d++){
    const {output,misses}=G.positions(f.id,k,G.PRODUCTS,d);
    if(!output.length||misses||output.some(o=>o.item.cat!==k))errors.push([f.key,k,d,misses]);
    combinations++;
    for(const [i,o] of output.entries()){
     const l=G.deckSpec(f.id,o.level),cell=o.cell;
     const outside=G.footprint(cell).some(([x,z])=>l.radius?Math.hypot(x,z)>l.radius+.001:Math.abs(x-l.x)>l.w/2+.001||Math.abs(z)>l.d/2+.001);
     if(outside||o.item.h>l.clearance+.001||l.blocks.some(b=>G.overlap(cell,b))||
      output.slice(i+1).some(q=>q.level===o.level&&G.overlap(cell,q.cell)))errors.push([f.key,k,d,i]);
    }
   }
   return {removed:closed.removed.length,count:closed.info.count,behind:closed.units.filter(r=>r.c[1]<closed.blocks[0].c[1]).length,combinations,errors:errors.slice(0,5)};
  });
  assert(checks.removed>0&&checks.count>0&&checks.behind===0,JSON.stringify(checks));
  assert.equal(checks.combinations,147);
  assert.deepEqual(checks.errors,[]);
  console.log('16 种图纸、圆架测距、中岛排数、封闭区域过滤和 147 组货架陈列检查通过。');
 }finally{await p.close()}
}

export async function cropCase(p,via){
 const accept=d=>d.accept();p.on('dialog',accept);
 try{
  const url=await p.evaluate(()=>{
   const c=document.createElement('canvas');c.width=960;c.height=840;
   const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,960,840);
   g.lineWidth=9;g.strokeStyle='black';g.fillStyle='black';
   for(const x of [50,550]){
    g.beginPath();g.moveTo(x+149,720);g.lineTo(x,720);g.lineTo(x,120);g.lineTo(x+360,120);g.lineTo(x+360,720);g.lineTo(x+211,720);g.stroke();
   }
   g.fillRect(675,410,26,26);
   return c.toDataURL();
  });
  await p.setInputFiles('#file',{name:'two-shops.png',mimeType:'image/png',buffer:Buffer.from(url.split(',')[1],'base64')});
  const edit=p.locator('#edit'),map=p.locator('#map');
  await edit.waitFor();await p.fill('#target','60');await p.locator('#target').blur();
  assert(await p.isVisible('#verify-box'));
  await p.click('#apply');assert(await edit.isVisible());
  const crop=async()=>{
   await p.click('#crop');
   const {width:w,height:h}=await map.boundingBox(),s=Math.min((w-18)/960,(h-18)/840);
   for(const [u,v] of [[490,48],[950,780]])await map.click({position:{x:w/2+(u-480)*s,y:h/2+(v-420)*s}});
  };
  await crop();
  assert(await p.isHidden('#verify-box'),await p.textContent('#scan-status'));
  const initial=await p.textContent('#scan-status');
  await p.click('#clear-blocks');
  assert.notEqual(await p.textContent('#scan-status'),initial);
  await p.click('#undo');assert.equal(await p.textContent('#scan-status'),initial);
  await p.click('#undo');assert(await p.isVisible('#verify-box'));
  await crop();await p.click('#apply');await edit.waitFor({state:'hidden'});
  const j=JSON.parse((await via('project')).toString());
  assert.equal(j.plan.blocks.length,1);assert.equal(j.plan.outline.length,4);
  assert.equal(j.options.area,60);
 }finally{p.off('dialog',accept)}
}

export async function rackCases(p,via){
 const accept=d=>d.accept();p.on('dialog',accept);
 try{
  await p.click('#samples');await p.locator('#sample-list button').first().click();
  await p.click('#locate-gap');await p.press('#flat','Enter');
  await p.selectOption('#shelf-cat','4');await p.click('#save-shelf');
  const before=JSON.parse((await via('project')).toString());
  assert.equal(before.manual.length,1);
  const item=j=>j.assignments.find(a=>a[0]===before.manual[0]);
  assert.equal(item(before)[1],4);
  await p.click('label:has(#cash)');
  const after=JSON.parse((await via('project')).toString());
  assert.deepEqual(after.manual,before.manual);assert.deepEqual(item(after),item(before));
  await p.click('#undo-design');assert(await p.isChecked('#cash'));
  const goods=async n=>{
   await p.fill('#area',String(n));await p.press('#area','Enter');
   const stock=await p.textContent('#parts p');
   return [...stock.matchAll(/\d+/g)].reduce((a,b)=>a+Number(b[0]),0);
  };
  const first=await goods(318),second=await goods(319);
  assert(first>0&&second>=first,'预览精度不应减少明细');
  await goods(664);await p.click('#export');
  assert(await p.isDisabled('[data-out=store]'));
  assert(await p.isHidden('[data-out=store]'));
  assert(await p.isVisible('#export-limit'));
  assert(await p.isEnabled('[data-out=project]')&&await p.isEnabled('[data-out=plan]'));
  assert(await p.isVisible('[data-out=shell]')&&await p.isVisible('[data-out=portion]'));
  assert(await p.locator('#export-batch option').count()>1);
  assert(await p.isVisible('[data-out=kit]')&&await p.isVisible('[data-out=manifest]'));
  await p.locator('#output [data-close]').click();
  const manifest=JSON.parse((await via('manifest')).toString());
  const ids=manifest.batches.flatMap(b=>b.units.map(u=>u.id));
  assert.equal(ids.length,manifest.unitCount);assert.equal(new Set(ids).size,ids.length);
  assert(manifest.batches.every((b,i)=>b.room===(i===0)&&b.name.includes(manifest.edition)));
  assert(!JSON.stringify(manifest).includes('no-public-name'));
  // 在打包首帧前改变面积，不能发送过期的模型，也不能误报为录像操作。
  const messages=JSON.parse(await p.textContent('#messages'));
  const downloads=[],track=d=>downloads.push(d.suggestedFilename());
  p.on('download',track);
  try{
   await p.click('#export');
   await p.evaluate(()=>{
    document.querySelector('[data-out=kit]').click();
    document.querySelector('#cancel-export').click();
   });
   await p.waitForFunction(text=>document.querySelector('#notice').textContent===text,messages.exportCancelled);
   assert(await p.isEnabled('#export')&&await p.isHidden('#export-process'));
   assert.deepEqual(downloads,[]);
   await p.click('#export');
   await p.evaluate(()=>{
    document.querySelector('[data-out=kit]').click();
    const area=document.querySelector('#area');
    area.value='661';area.dispatchEvent(new Event('input',{bubbles:true}));
   });
   await p.waitForFunction(text=>document.querySelector('#notice').textContent===text,messages.exportInterrupted);
   assert.notEqual(messages.exportInterrupted,messages.cancelled);
   assert(await p.isDisabled('#export')&&await p.isDisabled('#quote-plan'));
   await p.click('#restore-area');
   assert.equal(await p.inputValue('#area'),'664');
   assert.deepEqual(downloads,[]);
  }finally{p.off('download',track)}
  const part=await via('portion');
  assert.equal(part.toString('ascii',0,4),'glTF');
  assert.equal(await p.textContent('#notice'),messages.batchReady.replace('{0}','1').replace('{1}',String(manifest.total)));
 }finally{p.off('dialog',accept)}
}
