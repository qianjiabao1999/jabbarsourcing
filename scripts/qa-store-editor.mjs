// 不发出真实询价。入口只打开确认框；表单交接仍由 quoteHandoff 独立验证。
import assert from 'node:assert/strict';

async function visible(p,selector){
 const ok=await p.locator(selector).evaluate(e=>{
  const r=e.getBoundingClientRect(),el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
  return r.top>=-.5&&r.bottom<=innerHeight+.5&&r.width>0&&r.height>0&&e.contains(el)&&e.scrollWidth<=e.clientWidth+2;
 });
 assert(ok,selector+' 需要完整可见且可点击');
}
const close=async(p,id)=>{
 await p.click('#'+id+' [data-close]');await p.locator('#'+id).waitFor({state:'hidden'});
};
// 在同一轮事件中重新打开，确保旧 close 到达后，新对话框仍可用。
async function reopen(p,id,source){
 await p.evaluate(async([name,from])=>{
  const d=document.getElementById(name),origin=document.getElementById(from);
  const done=new Promise(r=>d.addEventListener('close',r,{once:true}));
  d.close();
  if(from==='flat')origin.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
  else origin.click();
  await done;
 },[id,source]);
 assert(await p.isVisible('#'+id),id+' 快速重开');
}
// 同一份方案反复核对时，文字、数量和图应稳定，不能每次创建一整套画布。
export async function repeatedQuotes(p){
 const result=await p.evaluate(async()=>{
  const open=document.querySelector('#quote-plan'),dialog=document.querySelector('#quote-review');
  const note=document.querySelector('#quote-summary'),root=document.querySelector('#quote-items');
  const seen=new Set();
  let expected;
  for(let i=0;i<24;i++){
   open.click();await new Promise(requestAnimationFrame);
   const images=root.querySelectorAll('canvas');
   if(!dialog.open||images.length!==7||!note.value||i&&note.value!==expected)return {failed:i};
   expected=note.value;
   images.forEach(el=>seen.add(el));
   dialog.close();
   await new Promise(requestAnimationFrame);
  }
  return {canvases:seen.size};
 });
 assert(result.canvases>=7&&result.canvases<=14,'重复报价缩略图或清单异常：'+JSON.stringify(result));
}
export async function quoteEntrances(p,fit){
 await p.evaluate(()=>window.scrollTo(0,0));
 await visible(p,'#quote-plan');
 const natural=await p.locator('#details-button').evaluate(e=>e.getBoundingClientRect().width>138);
 assert(natural,'明细按钮不能挤成单字竖排');
 let expected;
 for(const selector of ['#quote-plan','#quote-details','footer .main']){
  if(selector==='#quote-details'){
   await p.click('#details-button');await visible(p,'#quote-details');
  }
  await p.click(selector);
  await p.locator('#quote-review').waitFor();
  await visible(p,'#quote-next');await fit();
  const data=await p.inputValue('#quote-summary');
  assert(data.length<=1500&&data.includes('120 m²')&&data.includes('REAL-HOOK'));
  assert.equal(await p.locator('#quote-items li canvas').count(),7);
  assert.equal((await p.locator('#quote-items bdi').allTextContents()).reduce((s,t)=>s+Number(t.slice(1)),0),36);
  if(selector==='#quote-plan'){
   // 仅比对 textContent 会漏掉阿语双向重排造成的「36 120」错位。
   const order=await p.locator('#quote-overview').evaluate(e=>{
    if(!document.documentElement.lang.startsWith('ar'))return true;
    const area=e.querySelector('bdi[dir="ltr"]')?.firstChild,qty=e.lastChild;
    if(area?.textContent!=='120 m²'||!qty?.textContent.startsWith(' · 36 '))return false;
    const x=(node,value)=>{
     const range=document.createRange(),i=node.data.indexOf(value);
     range.setStart(node,i);range.setEnd(node,i+value.length);
     const r=range.getBoundingClientRect();
     return r.left+r.width/2;
    };
    return x(qty,'36')<x(qty,'·')&&x(qty,'·')<x(area,'120')&&x(area,'120')<x(area,'m²');
   });
   assert(order,'阿语货架数与面积需要分隔，面积数字和单位需相邻');
   await reopen(p,'quote-review','quote-plan');
   assert.equal(await p.inputValue('#quote-summary'),data,'快速重开不能清空报价');
  }
  if(expected)assert.equal(data,expected);
  expected=data;await close(p,'quote-review');
 }
 await p.evaluate(()=>window.scrollTo(0,0));
}
export async function adjustJourney(p,{via,fit,has3d,messages}){
 const trigger=d=>d.accept();
 p.on('dialog',trigger);
 const snapshot=async()=>JSON.parse((await via('project')).toString());
 const inspect=async()=>{await p.click('#locate-gap');await p.press('#flat','Enter');await p.locator('#shelf').waitFor()};
 try{
  await p.click('#samples');await p.locator('#sample-list button').first().click();
  await p.selectOption('#series','real');
  await inspect();await p.click('#copy-rack');
  assert(await p.isEnabled('#place-rack'),'默认副本应避开封路的空位');
  await p.click('#place-rack');await p.locator('#position').waitFor({state:'hidden'});
  assert.equal(await p.textContent('#isle-n'),'10');
  await p.click('#undo-placement');assert.equal(await p.textContent('#isle-n'),'9');
  await p.click('#add-rack');await fit();
  assert.equal(await p.locator('#position-model option').count(),7);
  await p.click('#rotate-rack');await p.selectOption('#move-step','.01');
  await p.press('#position-map','ArrowRight');await p.selectOption('#position-cat','3');
  await p.click('#place-rack');await p.locator('#position').waitFor({state:'hidden'});
  const added=await snapshot();
  assert.equal(added.assignments.length,37);
  assert.equal(added.placements.rows[0][2],3);
  assert.equal(added.placements.rows[0][4][1],1);
  await p.selectOption('#style','warm');assert.deepEqual((await snapshot()).placements,added.placements);
  await inspect();await fit();
  if(has3d){
   const initial=await p.inputValue('#shelf-cat');
   await p.selectOption('#shelf-cat','4');
   await p.click('#front-open');await fit();
   assert(await p.isVisible('#closeup #model-preview'));
   assert((await p.textContent('#front-caption')).includes(messages.stationery));
   await p.click('#front-plus');await p.click('#bench-reset');await close(p,'closeup');
   await close(p,'shelf');await p.press('#flat','Enter');
   assert.equal(await p.inputValue('#shelf-cat'),initial);
  }else assert(await p.isHidden('#front-open'));
  await reopen(p,'shelf','flat');
  await p.click('#move-rack');assert(await p.isVisible('#position'),'重新选架后仍能移动');
  await p.press('#position-map','ArrowRight');await p.click('#place-rack');
  await p.locator('#position').waitFor({state:'hidden'});
  const moved=await snapshot();
  assert.equal(moved.placements.rows.length,2);
  await inspect();await p.click('#delete-rack');
  const deleted=await snapshot();
  assert.equal(deleted.assignments.length,36);
  await p.click('#undo-placement');
  assert.deepEqual((await snapshot()).placements,moved.placements);
  await p.click('#undo-placement');
  assert.deepEqual((await snapshot()).placements,added.placements);
  await p.setInputFiles('#project-file',{name:'edited.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(deleted))});
  await p.waitForFunction(text=>document.querySelector('#source-name').textContent===text,messages.savedPlan);
  const restored=await snapshot();
  assert.deepEqual(restored.placements,deleted.placements);assert.deepEqual(restored.assignments,deleted.assignments);
  await p.click('#add-rack');
  await p.locator('#position-map').click({position:{x:5,y:5}});
  assert(await p.isDisabled('#place-rack'));await close(p,'position');
  await p.click('#samples');await p.locator('#sample-list button').first().click();
  await p.selectOption('#series','classic');await p.selectOption('#theme','4');
  if(!await p.isChecked('#exhibits'))await p.click('label:has(#exhibits)');
  const goods=await p.textContent('#parts p');
  assert(goods&&goods.match(/\d+/g)?.length>=3);
  await p.click('#quote-list');
  const special=await p.inputValue('#quote-summary');
  assert(special.includes('TOYS')&&!special.includes('ISLAND'));
  await close(p,'quote-review');
  await p.click('label:has(#exhibits)');await p.click('#quote-plan');
  const normal=await p.inputValue('#quote-summary');
  assert(!normal.includes('TOYS')&&normal.includes('ISLAND'));await close(p,'quote-review');
  await p.click('#samples');await p.locator('#sample-list button').last().click();
  await p.fill('#area','8');await p.press('#area','Enter');
  for(const id of ['walls','cash'])if(await p.isChecked('#'+id))await p.click('label:has(#'+id+')');
  assert.equal(await p.textContent('#quote-plan'),messages.manualPlan);
  await p.click('#quote-plan');assert((await p.inputValue('#quote-summary')).includes(messages.manualQty));
  assert.equal(await p.textContent('#quote-overview'),messages.manualNote,'空方案不能残留上一次的面积和节数');
  await close(p,'quote-review');
 }finally{p.off('dialog',trigger)}
}
