import {Zip,ZipPassThrough,strToU8} from 'three/examples/jsm/libs/fflate.module.js';
import {modelFile} from './library.js';
import {drawingBasis} from './drawn-layout.js';
import {uiText} from './uiText.js';

// 一个布局快照对应一套不可变的分组。版本号本地随机生成，不取自文件名或客户资料。
export function exportSet(m){
 const bytes=crypto.getRandomValues(new Uint8Array(8));
 const edition=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
 const prefix='Jabbar-'+m.area+'sqm-'+edition;
 const ids=m.units.filter(r=>r.type!=='counter').map((row,i)=>({row,number:i+1}));
 ids.sort((a,b)=>a.row.c[0]-b.row.c[0]||a.row.c[1]-b.row.c[1]||a.number-b.number);
 const size=36,total=Math.ceil(ids.length/size);
 const batches=Array.from({length:total},(_,i)=>{
  const part=i+1,name=prefix+'-part-'+part+'-of-'+total+'.glb';
  const units=ids.slice(i*size,(i+1)*size).map(({row:r,number})=>({number,id:r.id,ends:r.ends?.length||0}));
  return {part,name,room:i===0,units};
 });
 const common={edition,total,area:m.area,unitCount:ids.length,basis:m.part?drawingBasis(m):'auto',boundaryEdited:!!m.outlineChanged};
 const manifest=JSON.stringify({...common,coordinates:'metres, Y up, +Z front; shared origin, local rack pivots',
  checkout:m.units.filter(r=>r.type==='counter').map(r=>r.id),batches},null,2);
 const done=new Set();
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
 return {model:m,prefix,common,batches,manifest,render,archive,done};
}
