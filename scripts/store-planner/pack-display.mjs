// 仅在更新模型时离线运行。输入为已经校正坐标、公开展示用的 GLB 目录，不接收原始设计工程。
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../../assets/store-planner/',import.meta.url));
const [fixtures,showcases,products,lowPoly]=process.argv.slice(2);
assert([fixtures,showcases,products,lowPoly].every(Boolean),'请指定四个已整理的展示模型目录');
const productsList=['basket','bowl','cream','flask','island','mug','perfume','pump','wall'];
const seen=new Set();

async function pack(dir,ids){
 const parts={};
 for(const id of ids){
  const b=await readFile(join(dir,id+'.glb'));
  assert.equal(b.toString('ascii',0,4),'glTF');
  assert.equal(b.readUInt32LE(4),2);
  const end=20+b.readUInt32LE(12);
  assert.equal(b.toString('ascii',end+4,end+7),'BIN');
  const j=JSON.parse(b.toString('utf8',20,end));
  assert.equal(j.scenes.length,1);
  assert(!j.cameras?.length&&!j.animations?.length&&!j.skins?.length);
  assert.equal(j.buffers.length,1);
  assert(!j.buffers[0].uri);
  const clean=o=>{
   if(!o||typeof o!=='object')return;
   delete o.extras;
   // 层板需要标识，用于按高度摆放商品。其余零件只保留展示所需的几何和材质。
   if(typeof o.name==='string'){
    if(/steel_?deck|front-deck|front_deck|steel deck/i.test(o.name))o.name='steel deck';
    else delete o.name;
   }
   assert(!Object.hasOwn(o,'uri'));
   for(const child of Object.values(o))clean(child);
  };
  clean(j);
  j.asset={version:'2.0',generator:'Jabbar Sourcing / Web'};
  const raw=Buffer.from(JSON.stringify(j));
  const data=Buffer.alloc(Math.ceil(raw.length/4)*4,32);
  raw.copy(data);
  const out=Buffer.concat([b.subarray(0,20),data,b.subarray(end)]);
  out.writeUInt32LE(out.length,8);
  out.writeUInt32LE(data.length,12);
  assert(!/\/Users\/|file:\/\/|[A-Za-z]:\\|\.blend\b|SolidWorks|\.sld(?:prt|asm)/i.test(data.toString()));
  assert(!b.equals(out));
  parts[id]=out.toString('base64');
  seen.add(id);
 }
 return parts;
}
await mkdir(root,{recursive:true});
async function save(name,dicts){
 const source=Object.entries(dicts).map(([key,obj])=>'export const '+key+'='+JSON.stringify(obj)+';\n').join('');
 await writeFile(join(root,name+'-v1.js'),source);
 console.log(name,Buffer.byteLength(source));
}
await save('display',{
 realPack:await pack(fixtures,['display','hook','center','end','table','steps','round'].map(k=>'real_'+k)),
 specialPack:await pack(showcases,['beauty','toys'])
});
await save('products',{nativePack:await pack(products,productsList)});
await save('lite',{compactPack:await pack(lowPoly,productsList)});
assert.equal(seen.size,18);
