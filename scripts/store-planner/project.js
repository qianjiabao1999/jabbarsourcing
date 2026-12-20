import {uiText} from './uiText.js';
import {series,fronts,fixtures} from './fixtures.js';
import {classify} from './feature.js';
import {layout,site,CONFIG,THEMES,CATS,bounds} from './plan.js';
import {checkSpec,REVISION,MODELS,base} from './models.js';
import {textToBytes,bytesToText,importItem,assetBytes,maxAssets} from './glb.js';
import {sampleSource} from './input.js';
const FORMAT='jabbar.store';
export function writeLibrary(custom,assets){
 const meshes=Object.fromEntries(Object.entries(assets||{}).map(([k,v])=>[k,bytesToText(v.data)]));
 return JSON.stringify({format:'jabbar.library',version:REVISION,custom,meshes},null,2);
}
async function restoreLibrary(data){
 const {custom}=data,opts={};
 if(!custom||Array.isArray(custom)||typeof custom!=='object')throw Error(uiText.invalidParameters);
 opts.custom={};
 for(const [id,p] of Object.entries(custom))opts.custom[id]=checkSpec(id,p);
 opts.assets={};
 for(const [id,raw] of Object.entries(data.meshes||{})){
  if(!MODELS.some(p=>p.id===id)||!opts.custom[id])throw Error(uiText.invalidModel);
  const v=textToBytes(raw);
  if(v.byteLength+assetBytes(opts.assets)>maxAssets)throw Error(uiText.tooLarge);
  opts.assets[id]=await importItem(v,id);
 }
 return opts;
}
export async function readLibrary(txt,previous={}){
 let data;
 try{data=JSON.parse(txt)}catch{throw Error(uiText.jsonLibrary)}
 if(data?.format==='jabbar.blender'&&data?.version===REVISION){
  const custom={...previous.custom},assets={...previous.assets};
  const entries=Object.entries(data.meshes||{});
  if(!entries.length)throw Error(uiText.emptyChanges);
  for(const [id,raw] of entries){
   const p=base(id);
   if(!p)throw Error(uiText.unknownChange);
   const bytes=textToBytes(raw);
   if(assetBytes(assets)-(assets[id]?.data.byteLength||0)+bytes.byteLength>maxAssets)throw Error(uiText.combinedLimit);
   const mesh=await importItem(bytes,id);
   const spec={...p,...mesh.dims};
   if(p.levels&&mesh.levels.length)spec.levels=mesh.levels.length;
   custom[id]=checkSpec(id,spec);assets[id]=mesh;
  }
  return {custom,assets,replaced:entries.length,focus:entries[0][0]};
 }
 if(data?.format!=='jabbar.library'||data?.version!==REVISION)throw Error(uiText.libraryOnly);
 return restoreLibrary(data);
}
export function writeProject(source,model){
 const {outline,blocks,door}=source;
 const plan={outline,blocks,door:{edge:door.edge,t:door.t}};
 const assignments=model.units.filter(r=>r.type!=='counter').map(({id,cat,fixture})=>fixture?[id,cat,fixture]:[id,cat]);
 const meshes=Object.fromEntries(Object.entries(model.config.assets||{}).map(([k,v])=>[k,bytesToText(v.data)]));
 const options=Object.fromEntries(Object.keys(CONFIG).map(k=>[k,model.config[k]]));
 return JSON.stringify({format:FORMAT,version:REVISION,plan,options,assignments,meshes,custom:model.config.custom||{}},null,2);
}
export async function readProject(text){
 let data;
 try{data=JSON.parse(text)}catch{throw Error(uiText.badProject)}
 if(data?.format!==FORMAT||data?.version!==REVISION)throw Error(uiText.projectVersion);
 const {plan,options:o,assignments,custom}=data;
 if(o&&typeof o==='object'){
  o.exhibits??=false;o.series??='classic';o.fronts??='mix';
 }
 if(!series.includes(o?.series)||!fronts.includes(o?.fronts))throw Error(uiText.unknownSeries);
 const ok=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=5000);
 if(!Array.isArray(plan?.outline)||plan.outline.length>64||!plan.outline.every(p=>ok(p,2))||
  !Array.isArray(plan.blocks)||plan.blocks.length>64||!plan.blocks.every(b=>ok(b,4))||
  !Number.isFinite(plan.door?.t)||plan.door.t<0||plan.door.t>1)throw Error(uiText.badPlan);

 if(!Number.isFinite(o?.area)||Math.abs(o.area*100-Math.round(o.area*100))>1e-6||!Number.isInteger(o.theme)||!THEMES[o.theme]||!['along','across'].includes(o.direction)||
  !['modern','warm'].includes(o.style)||!Number.isFinite(o.spacing)||o.spacing<.9||o.spacing>1.8||
  typeof o.exhibits!=='boolean'||typeof o.walls!=='boolean'||typeof o.cash!=='boolean'||!custom||Array.isArray(custom)||typeof custom!=='object')throw Error(uiText.badOptions);
 const opts=Object.fromEntries(Object.keys(CONFIG).map(k=>[k,o[k]]));
 Object.assign(opts,await restoreLibrary(data));
 const spec=site(plan,opts);
 const {x,z}=bounds(plan.outline);
 const rel=p=>p.map((n,i)=>(n-(i%2?z:x))*spec.scale);
 const source=sampleSource({outline:plan.outline.map(rel),blocks:plan.blocks.map(rel),door:spec.door,area:opts.area,name:uiText.savedPlan,precise:true});
 source.isSample=false;source.saved=true;
 const model=layout(source,opts);
 if(!Array.isArray(assignments)||assignments.length!==model.info.count)throw Error(uiText.mismatchCount);
 const entries=new Map(assignments.map(([id,k,fixture])=>[id,{k,fixture}]));
 for(const row of model.units){
  if(row.type==='counter')continue;
  const {k,fixture}=entries.get(row.id)||{};
  if(fixture!==row.fixture){
   const def=fixtures[fixture];
   if(!row.fixture||!def||!def.wall||row.type!=='wall')throw Error(uiText.mismatchModel);
   row.fixture=fixture;row.levels=def.decks.length;
  }
  if(!Number.isInteger(k)||!CATS[k])throw Error(uiText.badZone);
  row.cat=k;
 }
 return {source,opts,model:classify(model)};
}
