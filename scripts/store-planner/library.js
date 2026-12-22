import {uiText} from './uiText.js';
import * as T from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {decorate} from './merch.js';
import {rackLabel} from './rack-label.js';
import {MODELS,PRODUCTS,rackDef,stock,REVISION,base} from './models.js';

// 本页中的独立预览、货架试排和物料导出由同一个构造器生成，不把截图当作模型。
export function soloScene(id,custom={},stocked=false,cat=0,style='modern',assets={}){
 const spec=stock(custom,id);
 if(!base(id)&&id!=='counter')throw Error(uiText.unsupported);
 const units=[];
 if(spec.fixture){
  units.push({id,type:spec.wall?'wall':'island',cat,angle:0,U:[1,0],c:[0,0],w:spec.w/1000,d:spec.d/1000,size:spec.h/1000,levels:spec.decks.length,fixture:id,edge:0});
 }else if(spec.special){
  units.push({id,type:'island',cat:spec.cat,angle:0,U:[1,0],c:[0,0],w:spec.w/1000,d:spec.d/1000,size:spec.h/1000,exhibit:id,edge:0});
 }else if(spec.levels||id==='counter'){
  const dims=id==='counter'?{w:1.84,d:.69,h:1}:rackDef(custom,id);
  units.push({id,type:id,cat,angle:0,U:[1,0],c:[0,0],w:dims.w,d:dims.d,size:dims.h,levels:dims.levels,edge:0});
 }
 return {box:{c:[0,0],w:2,d:2},blocks:[],outline:[[-1,-1],[1,-1],[1,1],[-1,1]],door:{width:1.5,edge:2},config:{custom,style,assets},info:{count:1},units,isolated:{id,stocked}};
}
export function assemble(model,options={}){
 const root=new T.Group();
 root.name='Jabbar-'+(model.isolated?.id||model.area+'sqm');
 root.userData={version:REVISION,units:'meters',axes:'Y up, +Z front',source:'Jabbar Sourcing | Parametric Retail Studio'};
 if(options.meta)Object.assign(root.userData,options.meta);
 const mats=new Map(),groups=new Map(),s=new T.Scene();
 const layer=(id,parent=root)=>{
  const key=parent.id+':'+id;
  if(groups.has(key))return groups.get(key);
  const g=new T.Group();g.name=id;parent.add(g);groups.set(key,g);return g;
 };
 function exportPiece({name,groupId,productId,phase,geometry,material,matrix,c}){
  const key=material.id+':'+c;
  if(!mats.has(key)){
   const m=new T.MeshStandardMaterial({color:new T.Color(c).multiply(material.color),map:material.map||null,side:material.side,roughness:material.isMeshPhongMaterial?.33:.71});
   m.name=(material.map?'Print-':'Finish-')+String(c).slice(1);
   mats.set(key,m);
  }
  const g=layer(groupId);
  const parent=productId?layer(productId,g):g;
  const mesh=new T.Mesh(geometry,mats.get(key));
  mesh.name=name;mesh.applyMatrix4(matrix);parent.add(mesh);
 }
 const shop=decorate(s,model,model.isolated,exportPiece,options);
 // 原点共用只适用于整店；每个柜组以自己的落地点为轴，端头、柜体和商品一起转动。
 // 构造器输出整店坐标，逐级减去父级平移，合并任意批次的世界坐标不变。
 if(!model.isolated){
  const bounds=new T.Box3(),center=new T.Vector3();
  let number=0;
  for(const r of model.units){
   if(r.type!=='counter')number++;
   const rack=groups.get(root.id+':'+r.id);
   if(!rack)continue;
   if(r.type!=='counter'){
    const label=rackLabel(r,number);
    rack.name=label.node;
    rack.userData={rackId:r.id,rackNumber:number,rackType:label.kind,batch:options.meta?.part||0};
   }
   for(const part of rack.children)if(part.isGroup){
    bounds.setFromObject(part);
    if(bounds.isEmpty())continue;
    bounds.getCenter(center);
    part.position.copy(center);
    for(const mesh of part.children)mesh.position.sub(center);
   }
   rack.position.set(r.c[0],0,r.c[1]);
   for(const piece of rack.children)piece.position.sub(rack.position);
  }
 }
 if(!model.isolated&&!options.noRoom){
  for(const obj of [...shop.root.children,...shop.ceiling.children]){
   if(!obj.isMesh||obj.isInstancedMesh)continue;
   const mesh=obj.clone(false);
   mesh.name=obj.parent===shop.ceiling?'Soffit':'Floor';
   const mat=new T.MeshStandardMaterial({color:obj.material.color,map:obj.material.map,side:T.DoubleSide});
   mats.set(mat.uuid,mat);mesh.material=mat;
   layer(mesh.name==='Soffit'?'Ceiling':'Architecture').add(mesh);
  }
 }
 root.updateMatrixWorld();
 return {root,dispose(){shop.dispose();mats.forEach(m=>m.dispose());root.clear()}};
}

export async function modelFile(model,options){
 const {root,dispose}=assemble(model,options);
 try{
  const buffer=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true,trs:true});
  return new Blob([buffer],{type:'model/gltf-binary'});
 }finally{dispose()}
}
export function saveBlob(blob,name){
 const link=document.createElement('a'),href=URL.createObjectURL(blob);
 link.href=href;link.download=name;
 document.body.append(link);link.click();link.remove();
 // 给浏览器留足写入时间，下载完成后不长期保留本地文件 URL。
 setTimeout(()=>URL.revokeObjectURL(href),60000);
}
