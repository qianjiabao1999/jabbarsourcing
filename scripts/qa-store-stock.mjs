// 只测试本机示例：导出不改方案、不发送文件，编号与现有货架检查共用同一顺序。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {unzipSync} from 'three/examples/jsm/libs/fflate.module.js';

const XLSX=createRequire(import.meta.url)('../assets/vendor/xlsx.full.min.js');
const sum=(rows,column)=>rows.slice(4).reduce((n,r)=>n+r[column],0);
export function checkBook(file,messages,count=36){
 const book=XLSX.read(file,{type:'buffer'});
 const t=messages;
 assert.deepEqual(book.SheetNames,[t.stockFixtures,t.stockMap,t.stockByRack,t.stockSummary,t.stockLevelsList]);
 const [fixtures,image,racks,goods,levels]=book.SheetNames.map(k=>{
  const sheet=book.Sheets[k];
  assert(!Object.values(sheet).some(cell=>cell.f||cell.l));
  return XLSX.utils.sheet_to_json(sheet,{header:1,defval:null});
 });
 for(const sheet of [image,racks,goods,levels])assert.equal(sheet[1][0],fixtures[1][0]);
 assert.equal(racks.length,count+4);
 assert.equal(sum(racks,8),sum(goods,6));assert.equal(sum(goods,6),sum(levels,6));
 for(const sheet of [fixtures,goods])for(const r of sheet.slice(4))assert.deepEqual(r.slice(-2),[null,null]);
 const byRack=new Map();
 const byProduct=new Map();
 for(const [id,,,,product,,qty] of levels.slice(4)){
  assert(Number.isInteger(id)&&id>0&&id<=count);
  byRack.set(id,(byRack.get(id)||0)+qty);
  if(qty){
   if(!byProduct.has(product))byProduct.set(product,new Set());
   byProduct.get(product).add(id);
  }
 }
 for(const [id,,,,,,,used,range] of goods.slice(4)){
  const locations=range.split(', ').flatMap(piece=>{
   const [first,last=first]=piece.slice(1).split('–').map(Number);
   assert(Number.isInteger(first)&&first>0&&last>=first&&last<=count);
   return Array.from({length:last-first+1},(_,i)=>first+i);
  });
  assert.equal(used,locations.length);
  assert.deepEqual(locations,[...byProduct.get(id)]);
 }
 for(const [i,row] of racks.slice(4).entries()){
  assert.equal(row[0],i+1);assert(row[1]>0);
  assert.equal(byRack.get(i+1),row[8]);
 }
 const zip=unzipSync(file);
 const xml=k=>Buffer.from(zip['xl/'+k+'.xml']).toString();
 const workbook=xml('workbook');
 assert.equal(workbook.split('_xlnm.Print_Titles').length-1,4);
 for(const i of [0,2,3,4]){
  assert(workbook.includes('name="_xlnm.Print_Titles" localSheetId="'+i+'">'));
  assert(workbook.includes(book.SheetNames[i])&&workbook.includes('!$1:$4'));
  const sheet=xml('worksheets/sheet'+(i+1));
  assert(sheet.includes('&amp;P / &amp;N')&&sheet.includes('autoFilter')&&sheet.includes('state="frozen"'));
 }
 assert(!Object.keys(zip).some(k=>/externalLinks|vbaProject/i.test(k)));
 const pictures=Object.keys(zip).filter(k=>k.endsWith('.png'));
 assert.equal(pictures.length,1);assert(Buffer.from(zip[pictures[0]]).readUInt32BE(16)>=2480);
 return {fixtures,racks,goods,levels};
}

async function productCases(p,find,messages){
 const filter=p.locator('#number-filter'),list=p.locator('#number-distribution');
 const rows=list.locator('button');
 await p.click('#number-clear');
 assert.equal(await filter.inputValue(),'');assert.equal(await find.inputValue(),'28');
 await p.locator('#number-layers [data-product="flask"]').first().click();
 assert.equal(await filter.inputValue(),'item:flask');assert.equal(await find.inputValue(),'28');
 assert.equal(await p.textContent('#number-total'),messages.planSamples.replace('{0}','172'));
 // 若只打了柜号的首位，直接点分柜入口或列表行都不应把商品筛选清掉。
 await find.fill('2');
 await p.click('#number-toggle');
 assert.equal(await filter.inputValue(),'item:flask');assert.equal(await find.inputValue(),'28');
 assert(await list.isVisible());assert(!await p.isVisible('#number-map'));
 assert.deepEqual(await rows.evaluateAll(bs=>bs.map(b=>[+b.dataset.number,b.querySelector('bdi:nth-last-child(2)').textContent])),
  [[1,'× 8'],[3,'× 16'],[20,'× 8'],[21,'× 16'],[22,'× 16'],[28,'× 76'],[32,'× 16'],[33,'× 16']]);
 const current=list.locator('[aria-current]');
 assert.equal(await current.getAttribute('data-number'),'28');
 assert.equal(await current.locator('span').textContent(),messages.stockLevel+' 1 · 4');
 assert(await current.evaluate(b=>b===document.activeElement));
 assert((await current.locator('i').getAttribute('title')).includes('76 / 172'));
 await p.selectOption('#number-sort','most');
 assert.equal(await rows.first().getAttribute('data-number'),'28');
 await p.selectOption('#number-sort','least');
 assert.equal(await rows.last().getAttribute('data-number'),'28');
 assert.equal(await current.getAttribute('data-number'),'28');
 await p.selectOption('#number-sort','number');
 await current.focus();
 await p.keyboard.press('End');
 assert(await rows.last().evaluate(b=>b===document.activeElement));
 await p.keyboard.press('ArrowUp');await p.keyboard.press('Enter');
 assert.equal(await find.inputValue(),'32');assert.equal(await filter.inputValue(),'item:flask');
 assert(await p.isVisible('#number-map'));assert(await list.isHidden());
 await p.click('#number-prev');
 assert.equal(await find.inputValue(),'28');
 await p.locator('#number-layers [data-product="flask"]').first().click();
 assert(await list.isVisible());
 await find.fill('2');await list.locator('[data-number="28"]').click();
 assert.equal(await filter.inputValue(),'item:flask');assert.equal(await find.inputValue(),'28');
 assert(await list.isHidden());
}

async function filterCases(p,find,messages){
 const filter=p.locator('#number-filter');
 await filter.selectOption('item:flask');
 // 逐字输入：第 2 柜不在结果中，第 28 柜在。一次 fill('28') 无法复现。
 await find.fill('');
 assert.equal(await find.getAttribute('aria-invalid'),'false');
 await find.pressSequentially('2');
 assert.equal(await filter.inputValue(),'item:flask');
 assert.equal(await p.locator('#number-info b').count(),0,'尚未输入完整柜号时不能显示商品数量为零');
 await find.pressSequentially('8');
 await find.press('Enter');
 assert.equal(await filter.inputValue(),'item:flask');
 assert.equal(await find.inputValue(),'28');
 assert.equal(await p.textContent('#number-count'),messages.stockMatches.replace('{0}','8'));
 for(const [key,button,n] of [['ArrowDown','next','32'],['ArrowUp','prev','22']]){
  for(const control of [key,button]){
   await find.fill('2');
   assert.equal(await p.locator('#number-info strong bdi').first().innerText(),'#28');
   assert.equal(await p.locator('#number-info b').count(),0);
   if(control===key)await find.press(key);
   else await p.click('#number-'+button);
   assert.equal(await find.inputValue(),n);
   assert.equal(await filter.inputValue(),'item:flask');
   await find.fill('28');await find.press('Enter');
  }
 }
 assert.deepEqual(await p.locator('#number-layers [aria-current] bdi').allTextContents(),['× 52','× 24']);
 const label=await p.locator('.number-current').evaluate(box=>{
  const name=box.querySelector('#number-name'),count=box.querySelector('#number-count');
  const fits=e=>e.clientWidth>0&&e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1;
  return fits(box)&&fits(name)&&fits(count)&&name.textContent===document.querySelector('#number-info b').textContent.split(' × ')[0];
 });
 assert(label,'筛选器应完整显示商品名和柜数');
 await productCases(p,find,messages);
 await p.click('#number-next');
 assert.equal(await find.inputValue(),'32');
 const size=p.viewportSize();
 if(size.width===390){
  try{
   await p.setViewportSize({width:390,height:460});
   const buttons=await p.locator('.number-downloads button').evaluateAll(nodes=>nodes.map(e=>{
    const r=e.getBoundingClientRect();
    return r.width>=160&&r.height>=48&&r.bottom<=innerHeight&&e.scrollWidth<=e.clientWidth+1;
   }));
   assert.deepEqual(buttons,[true,true],'短屏下载按钮应平分可用宽度');
  }finally{await p.setViewportSize(size)}
 }
 await find.fill('２８');
 await find.press('Tab');
 assert.equal(await find.inputValue(),'28');
 assert.equal(await filter.inputValue(),'item:flask');
 await find.fill('٩٩٩');
 await find.press('Tab');
 assert.equal(await filter.inputValue(),'item:flask');
 assert(await p.isDisabled('#number-edit'));
 await find.fill('٢');
 await find.press('Enter');
 assert.equal(await filter.inputValue(),'','确认范围外的有效柜号时才显示全部货架');
 assert.equal(await find.inputValue(),'2');
 await filter.selectOption('item:duck');
 const only=await find.inputValue();
 assert(await p.isDisabled('#number-next'));
 await find.fill('');await find.press('Tab');
 assert.equal(await find.inputValue(),only);
 await find.fill('999');await find.press('Tab');
 assert(await p.isEnabled('#number-next'));
 await p.click('#number-next');
 assert.equal(await find.inputValue(),only);assert.equal(await filter.inputValue(),'item:duck');
 await p.click('#number-clear');await find.fill('2');await find.press('Enter');
}

export async function stockCases(p,{via,download,messages,fit,full}){
 await p.click('#plan-bar [data-stock-map]');
 await p.waitForSelector('#stock-map[open]');
 const find=p.locator('#number-find');
 await fit();
 assert.equal(await find.inputValue(),'1');
 await p.click('#number-prev');assert.equal(await find.inputValue(),'36');
 await p.click('#number-next');assert.equal(await find.inputValue(),'1');
 await find.fill('９９９');assert(await p.isDisabled('#number-locate'));assert(await p.isDisabled('#number-edit'));
 await find.fill('#١٢');assert.match(await p.textContent('#number-info'),/^#12\b/);
 await p.click('#number-in');assert(await p.isEnabled('#number-out'));
 await p.click('#number-reset');assert(await p.isDisabled('#number-out'));
 await filterCases(p,find,messages);
 await p.selectOption('#number-filter','item:bowl');
 assert(await p.isVisible('#number-layers [aria-current]'));
 await p.click('#number-next');
 assert(await p.isVisible('#number-layers [aria-current]'));
 if(full){
  const file=await download(p,'[data-out=workbook]');
  const {racks,goods}=checkBook(file,messages);
  // 同一组 36 个柜，逐项扣除原三款食品，加入三款文具，其他商品总量不变。
  assert.equal(sum(racks,9),336);assert.equal(sum(goods,6),1453-(90+168+88)+(108+100+64));
  const byItem=new Map(goods.slice(4).map(r=>[r[0],r[6]]));
  assert.deepEqual(['notebook','pencilBox','penCase'].map(id=>byItem.get(id)),[108,100,64]);
  for(const id of ['snack','can','cereal','miniTin'])assert(!byItem.has(id));
  assert(await p.isVisible('#stock-map'));
 }
 await find.fill('１２');
 await p.click('#number-edit');
 await p.waitForSelector('#shelf[open]');
 assert.match(await p.textContent('#shelf-info'),/^#12\b/);
 await p.click('#shelf [data-close]');
 assert(await p.isVisible('#stock-map'));
 assert.equal(await find.inputValue(),'12');
 await p.click('#number-locate');
 await p.press('#flat','Enter');
 assert.match(await p.textContent('#shelf-info'),/^#12\b/);
 await p.click('#shelf [data-close]');
 await p.click('#reset-camera');
 if(full){
  const start=await via('current');
  await p.click('#zoom-in');
  const zoom=await via('current'),whole=await via('plan');
  assert(!start.equals(zoom));assert(!zoom.equals(whole));
  const ratio=await p.locator('#flat').evaluate(e=>e.clientWidth/e.clientHeight);
  assert(Math.abs(zoom.readUInt32BE(16)/zoom.readUInt32BE(20)-ratio)<.015);
  await p.click('#reset-camera');
 }
}
