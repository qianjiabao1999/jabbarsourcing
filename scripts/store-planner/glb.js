import {uiText,format} from './uiText.js';
import {nativePack,compactPack} from './packs.js';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {base,limits} from './models.js';

// 只读单文件、静态三角网格。解码前先约束节点、可见三角形和内嵌贴图，禁止外部资源引用。
const MB=1024*1024;
export const maxAssets=12*MB;
function inspect(data,id){
 const error=(s=uiText.glbFormat)=>{throw Error(s)};
 if(!base(id)||data.byteLength<32)error();
 if(data.byteLength>3*MB)error(uiText.glbSize);
 const d=new DataView(data);
 if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==data.byteLength||d.getUint32(16,true)!==0x4e4f534a)error();
 const header=d.getUint32(12,true);
 if(header>1024*1024||header+28>data.byteLength||d.getUint32(24+header,true)!==0x004e4942)error();
 let file;
 try{file=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,header)))}catch{error()}
 if(!Array.isArray(file?.nodes)||!Array.isArray(file.meshes)||!Array.isArray(file.accessors)||!Array.isArray(file.bufferViews)||
  file.bufferViews.length>4800||file.accessors.length>4800||!Array.isArray(file.scenes)||!Array.isArray(file.buffers))error();
 if(!file?.asset||file.asset.version!=='2.0'||file.buffers?.length!==1||file.buffers[0].uri!=null||
  file.buffers[0].byteLength>data.byteLength-header-28||file.skins?.length||file.animations?.length||
  !file.nodes?.length||file.nodes.length>780||!file.meshes?.length||file.meshes.length>710||
  (file.materials?.length||0)>90||(file.images?.length||0)>12)error(uiText.needStatic);
 const allow=new Set(['KHR_materials_clearcoat','KHR_materials_unlit','KHR_materials_specular','KHR_materials_ior','KHR_materials_emissive_strength','KHR_texture_transform']);
 const stack=[file];
 while(stack.length){
  const value=stack.pop();
  for(const [k,v] of Object.entries(value)){
   if(['__proto__','constructor','prototype','uri'].includes(k))error(uiText.noExternal);
   if(k==='extensions'&&Object.keys(v).some(key=>!allow.has(key)))error(uiText.noEffects);
   if(v&&typeof v==='object')stack.push(v);
  }
 }

 let pixels=0;
 for(const img of file.images||[]){
  const v=file.bufferViews?.[img.bufferView];
  if(!v||v.buffer!==0||v.byteLength<24)error();
  const off=header+28+(v.byteOffset||0),bytes=new DataView(data,off,v.byteLength);
  let w=0,h=0;
  if(img.mimeType==='image/png'&&bytes.getUint32(0)===0x89504e47){
   w=bytes.getUint32(16);h=bytes.getUint32(20);
  }else if(img.mimeType==='image/jpeg'&&bytes.getUint16(0)===0xffd8){
   for(let at=2;at+9<v.byteLength&&bytes.getUint8(at)===255;){
    if([192,193,194].includes(bytes.getUint8(at+1))){h=bytes.getUint16(at+5);w=bytes.getUint16(at+7);break}
    at+=2+bytes.getUint16(at+2);
   }
  }
  pixels+=w*h;
  if(w<1||h<1||Math.max(w,h)>2048||pixels>4200000)error(uiText.smallImages);
 }
 for(const a of file.accessors||[]){
  if(!Number.isInteger(a.count)||a.count<1||a.count>80000||a.sparse||!file.bufferViews?.[a.bufferView])error();
 }
 let triangles=0;const parents=new Set();
 function walk(i,depth=0){
  if(parents.has(i)||depth>40||!Number.isInteger(i)||!file.nodes[i])error();
  parents.add(i);const node=file.nodes[i];
  if(node.mesh!=null){
   const mesh=file.meshes[node.mesh];if(!mesh||!Array.isArray(mesh.primitives))error();
   for(const p of mesh.primitives){
    if(p.mode!=null&&p.mode!==4||p.targets||p.attributes?.POSITION==null)error();
    const a=file.accessors[p.indices??p.attributes.POSITION];
    if(!a?.count||a.count%3)error();
    triangles+=a.count/3;
   }
  }
  for(const k of node.children||[])walk(k,depth+1);
 }
 if(file.scenes?.length!==1)error(uiText.singleScene);
 for(const k of file.scenes[0].nodes||[])walk(k);
 if(!triangles||triangles>(id==='real_hook'?32000:(base(id).levels||base(id).special||base(id).fixture)?22000:12000))error(uiText.triangleLimit);
 return triangles;
}
export const bytesToText=data=>{
 const b=new Uint8Array(data);
 if(b.toBase64)return b.toBase64();
 let s='';
 for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));
 return btoa(s);
};
export const textToBytes=text=>{
 if(typeof text!=='string'||text.length>4*MB)throw Error(uiText.largeModels);
 return Uint8Array.fromBase64?Uint8Array.fromBase64(text).buffer:Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer;
};
// 内置挂钩柜：每个 6 mm 杆件有 642 个面。按源件局部外框生成远景杆、底座和弯头，
// 复用原来的 48 个变换，不改变柜体、层板、贴图、近景和 GLB 导出的几何数据。
function distantPeg(raw){
 raw.computeBoundingBox();
 const {min,max}=raw.boundingBox,w=max.x-min.x,h=max.y-min.y,d=max.z-min.z;
 if(Math.abs(w-.02)>.0001||Math.abs(h-.021)>.0001||Math.abs(d-.30978)>.0002)return;
 const pieces=[
  new T.BoxGeometry(w,h,.001).translate(0,0,min.z+.0005),
  new T.BoxGeometry(w,h,.001).translate(0,0,min.z+.0215),
  new T.BoxGeometry(.006,.006,d-.024).translate(0,0,min.z+d/2+.009),
  new T.BoxGeometry(.006,.011,.006).translate(0,.0025,max.z-.003)
 ];
 const parts=pieces.map(p=>p.toNonIndexed()),out=mergeGeometries(parts,false);
 for(const part of pieces.concat(parts))part.dispose();
 return out;
}
export async function importItem(data,id,allowLOD=true,builtIn=false){
 const triangles=inspect(data,id);
 const loader=new GLTFLoader();
 let scene;
 try{({scene}=await loader.parseAsync(data,''))}catch{throw Error(uiText.failedModel)}
 scene.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(scene,true);
 const xyz=box.getSize(new T.Vector3()),ctr=box.getCenter(new T.Vector3());
 if(!xyz.toArray().every(v=>Number.isFinite(v)&&v>0&&v<9))throw Error(uiText.invalidDims);
 const dims={w:Math.round(xyz.x*1000),d:Math.round(xyz.z*1000),h:Math.round(xyz.y*1000)};
 const rules=limits(id);
 if(base(id)?.fixture&&['w','d','h'].some(k=>dims[k]!==base(id)[k]))throw Error(format(uiText.fixedEnvelope,[base(id).w,base(id).d,base(id).h].join(' × ')));
 if(base(id)?.special&&(dims.w!==900||dims.d!==820||dims.h!==1500))throw Error(uiText.counterEnvelope);
 if(Object.entries(dims).some(([k,v])=>v<rules[k][0]||v>rules[k][1]))throw Error(format(uiText.dimsExceeded,[dims.w,dims.d,dims.h].join(' × ')));
 const local=new T.Matrix4().makeScale(1/xyz.x,1/xyz.y,1/xyz.z).multiply(new T.Matrix4().makeTranslation(-ctr.x,-ctr.y,-ctr.z));
 const buckets=new Map(),shelves=[],low=new Map();
 scene.traverse(o=>{
  if(!o.isMesh)return;
  if(o.isInstancedMesh||o.isSkinnedMesh||Array.isArray(o.material))throw Error(uiText.modifiers);
  if(/steel_?deck|front-deck|front_deck|steel deck/i.test(o.name)){
   const y=new T.Box3().setFromObject(o,true).max.y-box.min.y;
   if(!shelves.some(v=>Math.abs(v-y)<.005))shelves.push(y);
  }
  let geometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
  for(const attr in geometry.attributes)if(!['position','normal','uv'].includes(attr))geometry.deleteAttribute(attr);
  if(!geometry.attributes.normal)geometry.computeVertexNormals();
  const pos=geometry.getAttribute('position');
  if(!geometry.attributes.uv)geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pos.count*2),2));
  const matrix=local.clone().multiply(o.matrixWorld);
  if(builtIn&&id==='real_hook'&&pos.count===642*3){
   const peg=distantPeg(geometry);
   if(peg)low.set(geometry,peg.applyMatrix4(matrix));
  }
  geometry.applyMatrix4(matrix);
  if(o.matrixWorld.determinant()<0){
   for(const a of Object.values(geometry.attributes)){
    for(let i=0;i<a.count;i+=3)for(let k=0;k<a.itemSize;k++){
     const v=a.getComponent(i,k);a.setComponent(i,k,a.getComponent(i+1,k));a.setComponent(i+1,k,v);
    }
   }
  }
  if(!buckets.has(o.material))buckets.set(o.material,[]);
  buckets.get(o.material).push(geometry);
 });

 if(!buckets.size||buckets.size>65)throw Error(uiText.materials);
 const parts=[],small=[];
 for(const [mat,list] of buckets){
  const geometry=mergeGeometries(list,false);
  if(!geometry)throw Error(uiText.normals);
  const material=new T.MeshPhongMaterial({color:mat.color,map:mat.map||null,side:T.DoubleSide,shininess:25,specular:0x202020,transparent:mat.transparent,opacity:mat.opacity});
  parts.push({geometry,material});
  if(low.size===48)small.push({geometry:list.some(g=>low.has(g))?mergeGeometries(list.map(g=>low.get(g)||g),false):geometry,material});
  list.forEach(g=>g.dispose());
 }
 low.forEach(g=>g.dispose());
 scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
 const levels=shelves.sort((a,b)=>a-b).map(v=>v/xyz.y);
 const result={data,triangles,dims,levels,parts};
 if(small.length)result.small={parts:small,triangles:small.reduce((n,p)=>n+p.geometry.attributes.position.count/3,0)};
 if(allowLOD&&compactPack[id]){
  // 只有原封不动的内置几何体才使用专门减面的副本；不替换客户后续导入的模型。
  if(bytesToText(data)===nativePack[id]){
   result.small=await importItem(textToBytes(compactPack[id]),id,false);
  }
 }
 return result;
}
export function assetBytes(assets){
 return Object.values(assets||{}).reduce((n,it)=>n+it.data.byteLength,0);
}
