// 合成尺寸链、坐标和柜位，不引用客户图纸、名称、尺寸表或截图。
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

export function vectorPDF({rotate=0,scale=25,dimensions=true,conflict=false,empty=false,stairs=false,large=false,mixed=false,dense=false,detail=''}={}){
 const ops=['0.3 w 0 0 0 RG'];
 function line(x,y,X,Y){ops.push(x+' '+y+' m '+X+' '+Y+' l S')}
 function print(t,x,y,vertical=false){
  const offset=t.length*.9;
  const anchor=vertical?[x+1,y-offset]:[x-offset,y-1];
  ops.push('BT /F1 3 Tf '+(vertical?'0 1 -1 0':'1 0 0 1')+' '+anchor.join(' ')+' Tm ('+t+') Tj ET');
 }
 function dimension(a,b,y){
  if(!dimensions)return;
  line(a,y,b,y);
  for(const x of [a,b])line(x,y-2.5,x,y+2.5);
  print(String(Math.round(1000*(b-a)/scale)),(a+b)/2,y+2.5);
 }
 const rooms=detail==='limit'?[[80,150,50,90],[900,150,100.01,100]]:
  detail?[[52,103,14,12]]:large?[[52,103,100,100]]:[[52,103,7,8],[402,122,9,7]];
 for(const [i,[x,y,W,H]] of rooms.entries()){
  const X=x+W*scale,Y=y+H*scale;
  ops.push([x,y,W*scale,H*scale].join(' ')+' re S');
  dimension(x,X,y-14);dimension(x,X,Y+14);
  if(empty||large||mixed||detail){
   line(x-12,y,x-12,Y);
   for(const v of [y,Y])line(x-14.5,v,x-9.5,v);
   print(String(H*1000),x-14.5,(y+Y)/2,true);
   if(empty||mixed&&i||detail==='limit')continue;
  }
  const unit=(a,b,w,d,vertical=false)=>{
   const cx=x+a*scale,cy=y+b*scale;
   const [u,v]=(vertical?[d,w]:[w,d]).map(n=>n*.001*scale);
   ops.push([cx-u/2,cy-v/2,u,v].join(' ')+' re S');
   print(w+'x'+d,cx,cy,vertical);
  };
  if(detail){
   const box=(a,b,w,d,label,paint='S')=>{
    ops.push([x+(a-w/2)*scale,y+(b-d/2)*scale,w*scale,d*scale].join(' ')+' re '+paint);
    if(label)print(label,x+a*scale,y+b*scale);
   };
   if(detail==='rows'){
    for(const b of [3,6,9])for(let a=3;a<=10;a++)box(a,b,1,.7,a===3&&b===3?'1000x700':'');
   }else if(detail==='posts'){
    box(2,3,1.02,.68,'1020x680');box(5,7,1.03,.36,'1030x360');
    box(2.5,3.36,.6,.6,'','f');box(10,8,.6,.6,'','f');
   }else if(detail==='mounts'){
    box(2,3,.95,.38,'HookShelves950x380');box(6,3,1.1,.68,'HookShelves1100x680x1450');
    box(10,3,1.1,.68,'1100x680');
   }else if(detail==='types'){
    box(2,2,1.03,.36,'Display1030x360x2660');box(5,2,1.03,.36,'Hook1030x360x2660');
    box(8,2,1.02,.68,'Center1020x680H1420','B');box(11,2,1.204,1.204,'Round1204x1204x1017');
    box(3,8,2.4,1.2,'End2400x1200x1275');box(7,8,2.406,1.206,'Table2406x1206x1295');
    box(11,8,2.4,1.2,'Steps2400x1200x1250');
   }
   continue;
  }
  if(mixed){
   unit(2.5,2,1000,700);unit(4.5,4,1000,700,true);continue;
  }
  if(dense){
   for(let j=0;j<40;j++)for(let i=0;i<60;i++)unit(3+i+4*Math.floor(i/10),3+j*2.4,1000,700);
   continue;
  }
  for(const dx of [.5,1.5,W-1.5,W-.5]){
   unit(dx,.2,1000,400);unit(dx,H-.2,1000,400);
  }
  for(const dy of [2,3,H-3,H-2]){
   unit(.2,dy,1000,400,true);unit(W-.2,dy,1000,400,true);
  }
  for(let j=0;j<3;j++)unit(2.5+j,2,1000,700);
  if(i)unit(6,4.8,1000,700,true);
  if(stairs&&!i){
   // 四面墙都无出入口，两个方向的等距踏步形成一处转角楼梯。
   for(const n of [0,1,2]){
    const dx=2.5+n,dy=1+3*n;
    unit(dx,.2,1000,400);unit(dx,H-.2,1000,400);
    unit(.2,dy,1000,400,true);unit(W-.2,dy,1000,400,true);
   }
   for(let n=0;n<6;n++){
    const u=x+(3.65+n*.3)*scale,v=y+(5.95-n*.3)*scale;
    line(x+2.55*scale,v,x+3.65*scale,v);line(u,y+5.95*scale,u,y+7.05*scale);
   }
  }
  if(conflict)unit(2.8,2.25,1000,700);
 }
 const stream=ops.join('\n')+'\n';
 const entries=[
  '<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+(large?'2700 2700':'820 480')+'] /Rotate '+rotate+' /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
  '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'
 ];
 let pdf='%PDF-1.4\n';
 const refs=['0000000000 65535 f '];
 entries.forEach((obj,i)=>{
  refs.push(String(pdf.length).padStart(10,'0')+' 00000 n ');
  pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';
 });
 const at=pdf.length;
 pdf+='xref\n0 '+refs.length+'\n'+refs.join('\n')+'\ntrailer\n<< /Size '+refs.length+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n';
 return Buffer.from(pdf,'ascii');
}

// 用迟到的同源接收端复现旧交接错误。只代替新窗口，不改计时器和消息通道。
async function expiredQuote(p){
 const channel=await p.evaluate(()=>{
  const open=window.open;
  let id='';
  window.open=href=>{id=new URL(href,location.href).hash.slice(6);return null};
  try{document.getElementById('quote-next').click()}finally{window.open=open}
  return id;
 });
 assert.match(channel,/^[0-9a-f]{32}$/);
 assert(await p.isDisabled('#only-racks'));
 await p.locator('#quote-manual').waitFor({timeout:16000});
 await p.check('#include-goods');
 const sent=await p.evaluate(id=>new Promise(resolve=>{
  const link=new BroadcastChannel('jabbar-plan-'+id);
  const timer=setTimeout(()=>{link.close();resolve(false)},350);
  link.onmessage=()=>{clearTimeout(timer);link.close();resolve(true)};
  link.postMessage('ready');
 }),channel);
 assert.equal(sent,false,'旧接收端不能拿到已失效或之后修改的摘要');
 await p.check('#only-racks');
}

async function sheetLabels(p,msg,edited=false){
 if(!await p.isVisible('#view'))return;
 await p.click('#export');
 await p.evaluate(()=>{
  const ctx=CanvasRenderingContext2D.prototype,print=ctx.fillText,lines=[];
  ctx.fillText=function(value,...args){
   if(this.canvas.width===2260)lines.push(String(value));
   return print.call(this,value,...args);
  };
  window.finishSheet=()=>{ctx.fillText=print;delete window.finishSheet;return lines};
 });
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('[data-out=sheet]')]);
 const lines=await p.evaluate(()=>window.finishSheet());
 assert((await readFile(await file.path())).length>1000);
 assert(lines.includes(msg.fixtureUnits),'原图必须按中柜与展台的统一口径输出');
 if(edited){
  assert(lines.some(t=>t.includes(msg.revisedPlan)),'改动柜位须标明手动校准');
  assert(!lines.some(t=>t.includes(msg.cadOriginal)),'校准后的方案图不能再标为原图');
 }else assert(lines.some(t=>t.includes(msg.cadOriginal)),'方案图不能沿用上一方案的方向');
}

// 测试的是实际选择文件、浏览器中的 PDF.js、渲染和工程交接，不从页面直接调用识别函数。
export async function recognitionCases(browser,base){
 const p=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true,serviceWorkers:'block',reducedMotion:'reduce'});
 const errors=[],requests=[];
 p.setDefaultTimeout(25000);
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.context().route('**/*',r=>{
  const req=r.request(),u=new URL(req.url());
  if(['data:','blob:','about:'].includes(u.protocol))return r.continue();
  if(u.origin!==base||req.method()!=='GET'){errors.push(req.method());return r.abort()}
  requests.push(u.pathname);return r.continue();
 });
 const $=id=>p.locator('#'+id),click=id=>$(id).click();
 const ready=()=>p.waitForFunction(()=>!document.querySelector('main').inert&&document.querySelector('#loading').hidden);
 const read=async()=>{
  await click('export');
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('[data-out="project"]')]);
  const raw=await readFile(await d.path(),'utf8');assert(!raw.includes('private-name'));
  return JSON.parse(raw);
 };
 const apply=async()=>{
  await $('verify-trace').check();await click('apply');
  await $('edit').waitFor({state:'hidden'});
 };
 const upload=async opts=>{
  await $('file').setInputFiles({name:'private-name.pdf',mimeType:'application/pdf',buffer:vectorPDF(opts)});
  await $('edit').waitFor();
 };
 const load=async data=>{
  await $('project-file').setInputFiles({name:'anonymous.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
 };
 try{
  await p.goto(base+'/store-planner/');await ready();
  const msg=JSON.parse(await $('messages').textContent());
  // 未应用的输入不能被新工程或图纸的文件选择器吞掉，也不能用于询价。
  let openedFiles=0;
  p.on('filechooser',()=>{openedFiles++});
  for(const id of ['open-project','upload']){
   await $('area').fill('143');await click(id);
   assert.equal(await $('area').inputValue(),'143');
   assert(await $('quote-plan').isDisabled());assert.equal(openedFiles,0);
    assert(await $('quote-preview-cta').isDisabled());
   assert(await $('area').evaluate(el=>el===document.activeElement));
   await p.keyboard.press('Escape');
   if(await $('quick-panel').isVisible())await p.keyboard.press('Escape');
   await p.locator('aside #area').waitFor();
  }
  await $('area').fill('153');await click('apply-area');
  await $('theme').selectOption('4');
  await p.waitForFunction(t=>document.querySelector('#draft-open').textContent===t,msg.draftReady);
  await p.reload();await ready();
  assert.equal(await $('area').inputValue(),'153');
  await click('start-over');
  await p.waitForFunction(()=>document.querySelector('#theme').value==='0');
  assert.equal(await $('area').inputValue(),'153');
  await click('restore-initial');
  await p.waitForFunction(()=>document.querySelector('#area').value==='120');
  assert.equal(await $('theme').inputValue(),'0');
  await click('quote-plan');
  assert((await $('quote-summary').inputValue()).includes('120 m²'));
  await p.keyboard.press('Escape');
  const n=requests.length;
  await upload({});
  assert.equal(await $('cad-part').locator('option').count(),2);
  assert.equal(await $('target').inputValue(),'56');
  assert.equal(await $('cad-mode').inputValue(),'original');
  assert.equal(await $('zone-thumbs').locator('canvas').count(),2);
  assert.equal(await $('apply-text').textContent(),msg.checkFirst);
  assert(await $('verify-trace').evaluate(el=>{
   const b=el.getBoundingClientRect();
   return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===el;
  }));
  await click('compare-layouts');
  assert.equal(await $('layout-cards').locator('canvas').count(),2);
  assert.equal(await $('layout-cards').locator('dd').first().textContent(),'19');
  await p.keyboard.press('Escape');
  assert.equal(await $('cad-mode').inputValue(),'original');
  await $('sales-area').fill('48.25');
  await $('cad-part').selectOption('1');assert.equal(await $('target').inputValue(),'63');
  assert(await $('pending-zone-note').isVisible());
  await apply();
  assert.equal(await $('wall-n').textContent(),'16');
  assert.equal(await $('isle-n').textContent(),'4');
  const original=await read();
  assert.equal(original.options.area,63);assert.equal(original.assignments.length,20);
  assert.equal(original.plan.cad.active,1);
  assert.equal(original.options.sales,undefined);
  assert(!JSON.stringify(original).includes('pendingZones'));
  // 柜组在整店米制坐标中有独立原点。脚本只校验合成柜号，不读取用户文件。
  await click('export');
  const [shell]=await Promise.all([p.waitForEvent('download'),p.click('[data-out="shell"]')]);
  const bytes=await readFile(await shell.path());
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const {nodes}=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const extras=nodes.find(n=>n.name?.startsWith('Jabbar-')).extras;
  assert(extras.edition&&shell.suggestedFilename().includes(extras.edition));
  assert.equal(extras.unitCount,20);
  const groups=nodes.filter(n=>/^cad-\d+$/.test(n.extras?.rackId));
  assert.equal(groups.length,20);
  const assignmentIds=original.assignments.map(a=>a[0]);
  assert.deepEqual(groups.map(g=>g.extras.rackId).sort(),assignmentIds.slice().sort());
  assert(groups.every(g=>g.extras.rackNumber===assignmentIds.indexOf(g.extras.rackId)+1&&
   g.name.startsWith('#'+g.extras.rackNumber+' · ')&&g.name.endsWith(g.extras.rackId)&&g.extras.rackType));
  assert.equal(new Set(groups.map(g=>JSON.stringify(g.translation))).size,20);
  assert(groups.every(g=>g.translation?.[1]===0&&g.children.length));
  const marks=original.plan.cad.parts[1].marks.filter(r=>r.kind==='island');
  assert.equal(marks.filter(r=>Math.abs(r.u)>.99).length,3);
  assert.equal(marks.filter(r=>Math.abs(r.v)>.99).length,1);
  assert(requests.slice(n).every(x=>/^\/assets\/store-planner\/pdf-(?:worker-)?[\d.]+\.js$/.test(x)));
  await sheetLabels(p,msg);
  assert(await $('quote-preview-cta').isEnabled());
  await click('quote-preview-cta');
  await p.setViewportSize({width:568,height:320});
  await click('read-quote');
  assert.equal(await $('reading-content').textContent(),await $('quote-summary').inputValue());
  await p.keyboard.press('Escape');
  await p.setViewportSize({width:390,height:844});
  await p.waitForFunction(()=>document.querySelector('#quote-summary').scrollHeight<=document.querySelector('#quote-summary').clientHeight+3);
  assert((await $('quote-summary').inputValue()).includes(msg.cadSection.replace('{0}','2').replace('{1}','2')));
  assert(await $('quote-summary').evaluate(el=>el.scrollHeight<=el.clientHeight+3),'摘要不应再有内层滚动');
  await $('only-racks').check();
  assert.equal(await $('quote-next').textContent(),msg.racksCta);
  await expiredQuote(p);
  await p.keyboard.press('Escape');
  await click('calibrate');await $('cad-mode').selectOption('auto');await apply();
  assert.equal((await read()).plan.cad.original,false);
  // 首次进入另一区不能继承重排；返回时恢复各区自己的面积、模式和本机范围。
  await click('calibrate');await $('zone-thumbs').locator('button').first().click();
  assert.equal(await $('cad-mode').inputValue(),'original');
  assert.equal(await $('sales-area').inputValue(),'48.25');
  await $('sales-area').fill('51.5');await apply();
  const linked=await read();
  assert.equal(linked.options.sales,51.5);
  assert.equal(linked.sections[0].index,1);assert.equal(linked.sections[0].original,false);
  assert(!JSON.stringify(linked).includes('onlyRacks'));
  await p.waitForFunction(t=>document.querySelector('#draft-open').textContent===t,msg.draftReady);
  await p.reload();await ready();
  await click('calibrate');await $('cad-part').selectOption('1');
  assert.equal(await $('cad-mode').inputValue(),'auto');await apply();
  await click('quote-plan');assert(await $('only-racks').isChecked());
  await p.keyboard.press('Escape');
  await click('start-over');
  await p.waitForFunction(()=>document.querySelector('#cad-result').textContent.includes(JSON.parse(document.querySelector('#messages').textContent).cadOriginal));
  const reset=await read();assert.equal(reset.sections[0].options.sales,51.5);
  await load(original);
  await p.waitForFunction(()=>document.querySelector('#source-name').textContent===JSON.parse(document.querySelector('#messages').textContent).savedPlan);
  const opened=await read();
  assert.deepEqual(opened.assignments,original.assignments);
  assert.deepEqual(opened.plan.cad,original.plan.cad);
  await click('quote-plan');assert(await $('review-scope').isVisible());
  assert(!await $('only-racks').isChecked());await p.keyboard.press('Escape');
  await click('calibrate');await $('cad-part').selectOption('0');await apply();
  assert.equal(await $('area').inputValue(),'56');
  assert.equal(await $('wall-n').textContent(),'16');
  assert.equal(await $('isle-n').textContent(),'3');
  await upload({rotate:90,scale:32});
  assert.equal(await $('target').inputValue(),'56');
  await apply();
  const rotated=await read();
  assert.equal(rotated.assignments.length,19);
  assert(rotated.plan.cad.parts[0].marks.filter(r=>r.kind==='island').every(r=>Math.abs(r.v)>.99));
  for(const rotate of [180,270]){
   await upload({rotate,scale:32});
   assert.equal(await $('target').inputValue(),'56');
   await apply();
   const result=await read();
   assert.deepEqual(result.plan.cad.parts.map(r=>[r.area,r.role,r.marks.length]),[[56,'leftZone',19],[63,'rightZone',20]]);
   assert.deepEqual(result.assignments,rotated.assignments);
   const middle=result.plan.cad.parts[0].marks.filter(r=>r.kind==='island');
   assert.equal(middle.length,3);
   assert(middle.every(r=>Math.abs(rotate===180?r.u:r.v)>.99));
  }
  await upload({conflict:true});await apply();
  assert(await $('cad-locate').isVisible());
  await click('cad-locate');assert(await $('flat').isVisible());
  await click('fix-gap');
  const rackNumber=(await $('notes').textContent()).match(/^#\d+/)?.[0];
  assert(rackNumber&&(await $('position-title').textContent()).endsWith(rackNumber));
  await p.keyboard.press('Escape');
  await click('quick-stock');
  await $('stock-find').fill('#０２');
  assert.equal(await $('stock-list').locator('section').count(),1);
  assert((await $('stock-list').innerText()).includes('#2'));
  await $('stock-find').fill('٩٩٩');
  assert.equal(await $('stock-find').getAttribute('aria-invalid'),'true');
  await $('stock-find').fill('');
  await p.keyboard.press('Escape');
  const malformed=structuredClone(original);
  malformed.plan.cad.parts[1].marks[0].w=-8;
  await load(malformed);await $('file-alert').waitFor();
  assert.equal(await $('area').inputValue(),'56');
  await upload({empty:true});
  assert.equal(await $('target').inputValue(),'56');
  assert.equal(await $('cad-mode').inputValue(),'auto');assert(await $('cad-mode').isDisabled());
  await apply();
  const bare=await read();assert.equal(bare.options.area,56);assert(bare.assignments.length>0);
  assert.equal(bare.plan.cad.parts[0].marks.length,0);
  // 同一张图中有柜区按原位，空区按其独立轮廓排架，存档回读不混用。
  await upload({mixed:true});
  assert.equal(await $('cad-mode').inputValue(),'original');
  await $('cad-part').selectOption('1');
  assert.equal(await $('cad-mode').inputValue(),'auto');
  await $('cad-part').selectOption('0');await apply();
  const pair=await read();
  assert.deepEqual(pair.plan.cad.parts.map(r=>[r.area,r.marks.length]),[[56,2],[63,0]]);
  assert.deepEqual(pair.assignments.map(a=>a[0]),['cad-0','cad-1']);
  await load(pair);
  await p.waitForFunction(label=>document.querySelector('#source-name').textContent===label,msg.savedPlan);
  assert.deepEqual((await read()).assignments,pair.assignments);
  // 100 m 的尺寸标注是六位毫米数；原柜命中数不能被老的 1,250 上限截断。
  await upload({large:true,dense:true});
  assert.equal(await $('target').inputValue(),'10000');
  assert.equal(await $('cad-mode').inputValue(),'original');
  await $('target').fill('10001');await click('apply');
  assert(await $('edit').isVisible());assert((await $('edit-msg').textContent()).includes('10'));
  await p.keyboard.press('Escape');
  await upload({stairs:true});await apply();
  const upper=await read();
  assert.equal(upper.plan.door.edge,-1);
  assert.equal(upper.plan.door.landing.length,4);
  assert.equal(upper.assignments.length,31);
  assert(await $('cad-locate').isHidden());
  await load(upper);
  await p.waitForFunction(()=>document.querySelector('#source-name').textContent===JSON.parse(document.querySelector('#messages').textContent).savedPlan);
  assert.deepEqual((await read()).plan.door,upper.plan.door);
  // 面积不变、仅移除一节。编辑后的工程、方案图、报价应共用校准状态。
  const edited=structuredClone(upper);
  const [removed]=edited.assignments.shift();
  edited.placements={dropped:[removed],rows:[]};
  await load(edited);
  await p.waitForFunction(label=>document.querySelector('#cad-result').textContent.includes(label),msg.revisedPlan);
  assert.equal((await read()).assignments.length,30);
  await sheetLabels(p,msg,true);
  await click('quote-plan');
  assert((await $('quote-summary').inputValue()).includes(msg.revisedPlan));
  await p.keyboard.press('Escape');
  await upload({detail:'limit',large:true,scale:10});
  assert.equal(await $('target').inputValue(),'4500');
  assert.match(await $('sheet-area').textContent(),/14501/);
  assert.match(await $('excluded-areas').textContent(),/10001/);
  assert.equal(await $('cad-part').locator('option:disabled').count(),1);
  await p.keyboard.press('Escape');
  await upload({detail:'posts'});
  assert(await $('column-risk').isVisible());
  await click('column-locate');await click('column-remove');
  assert(await $('column-risk').isHidden());
  await click('undo');assert(await $('column-risk').isVisible());
  await apply();assert.equal((await read()).plan.blocks.length,2);
  assert(await $('cad-locate').isVisible());
  await upload({detail:'rows',rotate:90});
  assert.match(await $('candidate-count').textContent(),/23/);
  await p.locator('#rows-check summary').click();
  assert.equal(await $('candidate-row').locator('option').count(),3);
  await $('accept-row').check();
  assert(await $('accept-candidates').evaluate(el=>el.indeterminate));
  await apply();
  const partly=await read();
  assert([7,8].includes(partly.plan.cad.selected.length));
  assert.equal(partly.assignments.length,1+partly.plan.cad.selected.length);
  await click('calibrate');await $('accept-candidates').check();await apply();
  assert.equal((await read()).assignments.length,24);
  // 同一份图中既有已标高度的挂摆柜，也有估高的挂摆柜、普通柜。
  await upload({detail:'mounts'});await apply();
  assert.equal((await read()).assignments.length,3);
  if(!await p.isVisible('#plan-bar [data-stock-map]'))await p.click('[data-view=plan]');
  await p.click('#plan-bar [data-stock-map]');
  const labels=[];
  for(const no of ['1','2','3']){
   await $('number-find').fill(no);await click('number-edit');await $('shelf').waitFor();
   const info=await $('shelf-info').textContent();
   labels.push(info);
   assert.equal(info.split(msg.heightEstimate).length-1,info.includes('1450 mm')?0:1,info);
   await p.click('#shelf [data-close]');
  }
  assert.equal(labels.filter(v=>v.includes(msg.hookWall)&&v.includes('2180 mm')).length,1);
  assert.equal(labels.filter(v=>v.includes(msg.mixedIsland)&&v.includes('1450 mm')).length,1);
  await p.keyboard.press('Escape');
  await upload({detail:'types'});await apply();
  const catalog=await read();
  assert.equal(catalog.assignments.length,7);
  assert.deepEqual(catalog.assignments.map(r=>r[2]).sort(),['real_center','real_display','real_end','real_hook','real_round','real_steps','real_table']);
  await upload({dimensions:false});
  assert(await $('cad-tools').isHidden());
  assert.equal(await $('target').inputValue(),'');
  assert.deepEqual(errors,[]);
  console.log('矢量图分区、面积、原位还原、转向、楼梯入口、重排、报价与工程校验通过。');
 }finally{await p.close()}
}
