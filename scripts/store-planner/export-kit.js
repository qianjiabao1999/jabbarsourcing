import {Zip,ZipPassThrough,strToU8} from 'three/examples/jsm/libs/fflate.module.js';
import {modelFile} from './library.js';
import {drawingBasis} from './drawn-layout.js';
import {uiText} from './uiText.js';
import {racksOf,rackLabel} from './rack-label.js';
import {slots} from './display-check.js';

// 版本与本机草稿同一笔写入。进度只描述当前标签页的生成记录，不能代表文件已保存。
const progressKey='jabbar.planner.batches.2';
function recent(){
 try{
  const records=JSON.parse(sessionStorage.getItem(progressKey)||'[]');
  return records.filter(r=>r&&typeof r.edition==='string'&&/^[a-f0-9]{16}$/.test(r.edition)&&
   Array.isArray(r.parts)&&r.time<=Date.now()&&r.time>Date.now()-86400000).slice(-12);
 }catch{return []}
}
export function exportSet(m,localTag){
 const bytes=crypto.getRandomValues(new Uint8Array(8));
 const edition=typeof localTag==='string'&&/^[a-f0-9]{16}$/.test(localTag)?localTag:
  Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
 const prefix='Jabbar-'+m.area+'sqm-'+edition;
 const ids=racksOf(m).map((row,i)=>({row,number:i+1}));
 ids.sort((a,b)=>a.row.c[0]-b.row.c[0]||a.row.c[1]-b.row.c[1]||a.number-b.number);
 const size=36,total=Math.ceil(ids.length/size);
 const batches=Array.from({length:total},(_,i)=>{
  const part=i+1,name=prefix+'-part-'+part+'-of-'+total+'.glb';
  const units=ids.slice(i*size,(i+1)*size).map(({row:r,number})=>({...rackLabel(r,number),ends:r.ends?.length||0}));
  return {part,name,room:i===0,units};
 });
 const common={edition,total,area:m.area,unitCount:ids.length,basis:m.part?drawingBasis(m):'auto',boundaryEdited:!!m.outlineChanged};
 const manifest=JSON.stringify({...common,coordinates:'metres, Y up, +Z front; shared origin, local rack pivots',
  checkout:m.units.filter(r=>r.type==='counter').map(r=>r.id),batches},null,2);
 const saved=localTag&&recent().find(r=>r.edition===edition&&r.total===total);
 const done=new Set(saved?saved.parts.filter(i=>Number.isInteger(i)&&i>=0&&i<total):[]);
 // 文件按模型复用几何与贴图，分批时跨文件不能复用。仅在首次打开导出面板时统计，
 // 不为估算分配三维场景。以下系数是内置模型的经验值（十进制 MB），不是文件上限。
 let estimates;
 function estimate(){
  if(estimates)return estimates;
  const assets=m.config.assets||{},all=new Set();
  let store=2,duplicates=0;
  for(let i=0;i<ids.length;i+=size){
   const used=new Set();
   for(const {row} of ids.slice(i,i+size)){
    if(row.fixture)used.add(row.fixture);
    for(const {item} of slots(m,row).output)used.add(item.id);
   }
   for(const id of used){
    // 完整的品类陈列和标牌只估一次；重复批次仅加该模型与配套贴图的体积。
    const repeated=all.has(id),product=m.inventory.counts.has(id);
    const mb=Math.max(product ? .26 : .2,(assets[id]?.data?.byteLength||0)/1e6);
    if(repeated)duplicates+=mb;
    else store+=mb+(product ? .12 : 0);
    all.add(id);
   }
  }
  for(const [id,count] of m.inventory.counts){
   store+=count*(.0001+.00021*(assets[id]?.parts?.length||1));
  }
  estimates={store,kit:store+duplicates};
  return estimates;
 }
 function generated(index,remember){
  if(index===null)batches.forEach((_,i)=>done.add(i));
  else done.add(index);
  if(!remember)return;
  try{
   const history=recent().filter(r=>r.edition!==edition).slice(-11);
   history.push({edition,time:Date.now(),parts:[...done],total});
   sessionStorage.setItem(progressKey,JSON.stringify(history));
  }catch{/* 禁用存储时，当前页面仍能逐批下载。 */}
 }
 function render(index){
  if(!Number.isInteger(index)||!batches[index])throw Error(uiText.badPlan);
  const batch=batches[index],selected=new Set(batch.units.map(u=>u.id));
  if(batch.room)for(const r of m.units)if(r.type==='counter')selected.add(r.id);
  return modelFile(m,{selected,noRoom:!batch.room,meta:{...common,part:index+1,racks:batch.units.map(u=>u.id)}});
 }
 async function archive(progress){
  // 逐批转换，不同时持有所有 Three 场景；已编码块交给浏览器 Blob 管理。
  const chunks=[];
  let length=0;
  const zip=new Zip((err,block)=>{
   if(err)throw err;
   length+=block.byteLength;
   if(length>144*1024*1024)throw Error(uiText.batchMemory);
   chunks.push(new Blob([block]));
  });
  function add(name,data){
   const part=new ZipPassThrough(name);
   zip.add(part);part.push(data,true);
  }
  try{
   add(prefix+'-manifest.json',strToU8(manifest));
   for(let i=0;i<total;i++){
    await progress(i+1);
    const glb=await render(i);
    add(batches[i].name,new Uint8Array(await glb.arrayBuffer()));
   }
   zip.end();
   return new Blob(chunks,{type:'application/zip'});
  }finally{zip.terminate()}
 }
 return {model:m,prefix,common,batches,manifest,render,archive,done,generated,estimate};
}
