// 合成尺寸链、坐标和柜位，不引用客户图纸、名称、尺寸表或截图。
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

function vectorPDF({rotate=0,scale=25,dimensions=true,conflict=false,empty=false,stairs=false}={}){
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
 for(const [i,[x,y,W,H]] of [[52,103,7,8],[402,122,9,7]].entries()){
  const X=x+W*scale,Y=y+H*scale;
  ops.push([x,y,W*scale,H*scale].join(' ')+' re S');
  dimension(x,X,y-14);dimension(x,X,Y+14);
  if(empty){
   line(x-12,y,x-12,Y);
   for(const v of [y,Y])line(x-14.5,v,x-9.5,v);
   print(String(H*1000),x-14.5,(y+Y)/2,true);
   continue;
  }
  const unit=(a,b,w,d,vertical=false)=>{
   const cx=x+a*scale,cy=y+b*scale;
   const [u,v]=(vertical?[d,w]:[w,d]).map(n=>n*.001*scale);
   ops.push([cx-u/2,cy-v/2,u,v].join(' ')+' re S');
   print(w+'x'+d,cx,cy,vertical);
  };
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
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 820 480] /Rotate '+rotate+' /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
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
  await $('cad-part').selectOption('1');assert.equal(await $('target').inputValue(),'63');
  await apply();
  assert.equal(await $('wall-n').textContent(),'16');
  assert.equal(await $('isle-n').textContent(),'4');
  const original=await read();
  assert.equal(original.options.area,63);assert.equal(original.assignments.length,20);
  assert.equal(original.plan.cad.active,1);
  const marks=original.plan.cad.parts[1].marks.filter(r=>r.kind==='island');
  assert.equal(marks.filter(r=>Math.abs(r.u)>.99).length,3);
  assert.equal(marks.filter(r=>Math.abs(r.v)>.99).length,1);
  assert(requests.slice(n).every(x=>/^\/assets\/store-planner\/pdf-(?:worker-)?[\d.]+\.js$/.test(x)));
  await click('quote-plan');
  assert((await $('quote-summary').inputValue()).includes(msg.cadSection.replace('{0}','2').replace('{1}','2')));
  await p.keyboard.press('Escape');
  await click('calibrate');await $('cad-mode').selectOption('auto');await apply();
  assert.equal((await read()).plan.cad.original,false);
  await load(original);
  await p.waitForFunction(()=>document.querySelector('#source-name').textContent===JSON.parse(document.querySelector('#messages').textContent).savedPlan);
  const opened=await read();
  assert.deepEqual(opened.assignments,original.assignments);
  assert.deepEqual(opened.plan.cad,original.plan.cad);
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
  await upload({conflict:true});await apply();
  assert(await $('cad-locate').isVisible());
  await click('cad-locate');assert(await $('flat').isVisible());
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
  await upload({stairs:true});await apply();
  const upper=await read();
  assert.equal(upper.plan.door.edge,-1);
  assert.equal(upper.plan.door.landing.length,4);
  assert.equal(upper.assignments.length,31);
  assert(await $('cad-locate').isHidden());
  await load(upper);
  await p.waitForFunction(()=>document.querySelector('#source-name').textContent===JSON.parse(document.querySelector('#messages').textContent).savedPlan);
  assert.deepEqual((await read()).plan.door,upper.plan.door);
  await upload({dimensions:false});
  assert(await $('cad-tools').isHidden());
  assert.equal(await $('target').inputValue(),'');
  assert.deepEqual(errors,[]);
  console.log('矢量图分区、面积、原位还原、转向、楼梯入口、重排、报价与工程校验通过。');
 }finally{await p.close()}
}
