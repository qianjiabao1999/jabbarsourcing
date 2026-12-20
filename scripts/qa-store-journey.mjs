// 只用现场生成的测试图；询价页只读字段，不允许真实提交。
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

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
 const [q]=await Promise.all([ctx.waitForEvent('page',{timeout:18000}),p.click('#quote-next')]);
 try{
  q.on('pageerror',e=>errors.push(e.message.slice(0,140)));
  await q.waitForURL(base+prefix+'inquiry/',{timeout:18000});
  await q.locator('#inquiry-plan-notice').waitFor({timeout:18000});
  assert.equal(await q.textContent('#inquiry-plan-notice'),messages.quoteReady,label);
  assert.equal(await q.inputValue('[name=note]'),data,label);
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
  if(prefix==='/'){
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
 const h=kind==='narrow'?27:kind==='wide'?108:54;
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
 if(!['wall','partition','two','L','U','skew','many','empty'].includes(kind)){
 for(const x of kind==='square'||kind==='outline'?[234,390]:[300,660]){g.fillStyle='#141414';if(kind==='hollow'||kind==='outline'){g.lineWidth=3;g.strokeRect(x-12,348,24,24)}else g.fillRect(x-13,347,26,26)}
 }
 g.restore();if(kind==='border'||kind==='frame'){g.lineWidth=kind==='frame'?3:8;g.strokeRect(30,20,900,800)}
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
export async function geometryCases(browser){
 const files=['scan','plan','models','fixtures','fixture-stock'];
 const source=files.map(x=>"export * from './scripts/store-planner/"+x+".js';").join('\n');
 const built=await build({stdin:{contents:source,resolveDir:process.cwd()},platform:'browser',bundle:true,format:'iife',globalName:'plannerCheck',write:false});
 const p=await browser.newPage();
 try{
  const markup=await readFile('store-planner/index.html','utf8');
  await p.setContent(markup.match(/<script id="messages" type="application\/json">[\s\S]*?<\/script>/)[0]);
  await p.addScriptTag({content:built.outputFiles[0].text});
  const cases=['clean','border','frame','two','L','U','skew','square','outline','narrow','wide','many','wall','partition'];
  for(const kind of cases){
   const row=await sketch(p,kind,true);
   const detail=kind+': '+JSON.stringify(row);
   assert(row.confident&&Math.abs(row.w-720)<6&&Math.abs(row.d-600)<6,detail);
   assert.equal(row.n,kind==='U'?8:kind==='L'?6:4,detail);
   const expected=['wall','partition'].includes(kind)?1:kind==='many'?36:['two','L','U','skew'].includes(kind)?0:2;
   assert.equal(row.blocks,expected,detail);
   assert.equal(row.extra,kind==='two'?1:0,detail);
   if(kind==='skew')assert(row.corrected,detail);
   if(!['L','U'].includes(kind))assert(Math.abs(row.width-(kind==='narrow'?.9:kind==='wide'?3.6:1.8))<.08,detail);
  }
  const checks=await p.evaluate(()=>{
   const G=window.plannerCheck;
   const closed=G.layout({...G.SAMPLES[0],blocks:[[.1,3.8,11.9,4.2]]},{series:'real'});
   const errors=[];
   let combinations=0;
   for(const f of G.FIXTURES)for(let k=0;k<6;k++)for(let d=0;d<3;d++){
    const {output,misses}=G.positions(f.id,k,G.PRODUCTS,d);
    if(!output.length||misses)errors.push([f.key,k,d,misses]);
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
  assert.equal(checks.combinations,126);
  assert.deepEqual(checks.errors,[]);
  console.log('14 种图纸、封闭区域过滤和 126 组货架陈列检查通过。');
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
  assert(await p.isVisible('#export-limit'));
  assert(await p.isEnabled('[data-out=project]')&&await p.isEnabled('[data-out=plan]'));
  await p.locator('#output [data-close]').click();
 }finally{p.off('dialog',accept)}
}
