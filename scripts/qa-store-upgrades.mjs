// 无客户资料的合成临界案例；只读报价核对框，绝不发送询价。
import assert from 'node:assert/strict';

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
   for(const key of ['plan','assignments','manual','placements','options'])assert.deepEqual(restored[key],original[key],key);
  }
  const invalid=boundary(false);invalid.assignments[1]=invalid.assignments[0];
  await upload(invalid);await p.locator('#file-alert').waitFor();
  for(const id of ['quote-plan','quote-list','quote-details'])assert(await p.isDisabled('#'+id));
  assert.equal(await p.getAttribute('footer .main','aria-disabled'),'true');
  await p.click('#keep-plan');assert(await p.isEnabled('#quote-plan'));
  await choose(0);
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
  await p.click('[data-view="plan"]');await p.click('#expand');
  for(const key of ['Tab','Shift+Tab','Shift+Tab','Tab','Tab']){
   await p.keyboard.press(key);
   assert(await p.evaluate(()=>document.activeElement.closest('#preview')!==null));
  }
  await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>document.activeElement.id),'expand');
  await choose(0);await p.click('#locate-gap');await p.press('#flat','Enter');
  await p.click('#move-rack');await p.click('#place-rack');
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
   await p.check('#only-racks');assert((await p.inputValue('#quote-summary')).includes(messages.racksOnly));
   await p.click('#quote-stock');await fit();
   assert(await p.isChecked('#issues-only'));assert.equal(await p.locator('#stock-list section.missing').count(),26);
   await p.click('#stock-list section:first-child button:first-of-type');assert(await p.isVisible('#flat'));
  }
  await p.click('#draft-open');
  await p.locator('#draft-list .action').first().click();
  await p.locator('#draft-list>div').waitFor({state:'detached'});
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
