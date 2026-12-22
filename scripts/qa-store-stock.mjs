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
 assert(!Object.keys(zip).some(k=>/externalLinks|vbaProject/i.test(k)));
 const pictures=Object.keys(zip).filter(k=>k.endsWith('.png'));
 assert.equal(pictures.length,1);assert(Buffer.from(zip[pictures[0]]).readUInt32BE(16)>=2480);
 return {fixtures,racks,goods,levels};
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
 await p.selectOption('#number-filter','item:bowl');
 assert(await p.isVisible('#number-layers [aria-current]'));
 await p.click('#number-next');
 assert(await p.isVisible('#number-layers [aria-current]'));
 if(full){
  const file=await download(p,'[data-out=workbook]');
  const {racks,goods}=checkBook(file,messages);
  assert.equal(sum(racks,9),336);assert.equal(sum(goods,6),1453);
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
