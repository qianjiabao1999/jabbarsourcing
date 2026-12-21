import {uiText} from './uiText.js';
import {series,fronts,fixtures} from './fixtures.js';
import {classify} from './feature.js';
import {layout,site,CONFIG,THEMES,CATS,bounds,footprint,rectOf} from './plan.js';
import {checkSpec,REVISION,MODELS,base} from './models.js';
import {textToBytes,bytesToText,importItem,assetBytes,maxAssets} from './glb.js';
import {placements,restorePlacements} from './arrange.js';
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
const opening=({edge,t,ratio,fixed,glazed})=>({edge,t,ratio,fixed,...(glazed===true?{glazed:true}:{})});
export function writeProject(source,model,local=false){
 const {outline,blocks,door}=source;
 const plan={outline,blocks,door:{...opening(door),extra:(door.extra||[]).map(opening)}};
 if(source.windows?.length)plan.windows=source.windows.map(d=>({...opening(d),sill:d.sill}));
 const assignments=model.units.filter(r=>r.type!=='counter').map(({id,cat,fixture})=>fixture?[id,cat,fixture]:[id,cat]);
 const meshes=local?undefined:Object.fromEntries(Object.entries(model.config.assets||{}).map(([k,v])=>[k,bytesToText(v.data)]));
 const options=Object.fromEntries(Object.keys(CONFIG).map(k=>[k,model.config[k]]));
 // 不给历史方案增加默认字段；只有明确关闭时才记录。
 if(model.config.showPegs===false)options.showPegs=false;
 // 旧工程继续用创建时的排架步长，防止恢复时节号或总数变化。
 if(source.refine)options.refine=true;
 // 只在本机草稿保留布尔选项。外部方案不能预选用户的询价范围。
 if(local&&source.onlyRacks===true)options.onlyRacks=true;
 const manual=model.units.filter(r=>r.manual).map(r=>r.id);
 const fixed=model.units.filter(r=>r.fixedFixture&&!r.placed).map(r=>r.id);
 return JSON.stringify({format:FORMAT,version:REVISION,plan,options,assignments,manual,...(fixed.length?{fixed}:{}),placements:placements(model),meshes,custom:model.config.custom||{}},null,2);
}
export async function readProject(text,meshes){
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
  !Array.isArray(plan.blocks)||plan.blocks.length>256||!plan.blocks.every(b=>ok(b,4)||ok(b,8)&&footprint(rectOf(b)).flat().every((x,i)=>Math.abs(x-b[i])<.001))||
     !plan.door||!Array.isArray(plan.door.extra??[])||(plan.door.extra?.length||0)>11)throw Error(uiText.badPlan);
 const windows=plan.windows??[];
 if(!Array.isArray(windows)||windows.length>64||windows.some(d=>!Number.isFinite(d?.ratio)))throw Error(uiText.badPlan);
 for(const d of [plan.door,...(plan.door.extra||[]),...windows]){
  if(!Number.isInteger(d?.edge)||!plan.outline[d.edge]||!Number.isFinite(d.t)||d.t<0||d.t>1||
     d.fixed!=null&&(!Number.isFinite(d.fixed)||d.fixed<.65||d.fixed>110)||
     d.ratio!=null&&(!Number.isFinite(d.ratio)||d.ratio<=0||d.ratio>1))throw Error(uiText.badPlan);
 }

 if(!Number.isFinite(o?.area)||Math.abs(o.area*100-Math.round(o.area*100))>1e-6||!Number.isInteger(o.theme)||!THEMES[o.theme]||!['along','across'].includes(o.direction)||
  !['modern','warm'].includes(o.style)||!Number.isFinite(o.spacing)||o.spacing<.9||o.spacing>1.8||
  typeof o.exhibits!=='boolean'||typeof o.walls!=='boolean'||typeof o.cash!=='boolean'||!custom||Array.isArray(custom)||typeof custom!=='object')throw Error(uiText.badOptions);
 const opts=Object.fromEntries(Object.keys(CONFIG).map(k=>[k,o[k]]));
 if(o.showPegs!==undefined&&typeof o.showPegs!=='boolean')throw Error(uiText.badOptions);
 if(o.showPegs===false)opts.showPegs=false;
 Object.assign(opts,await restoreLibrary(meshes?{...data,meshes}:data));
 const spec=site(plan,opts);
 const {x,z,w,d}=bounds(plan.outline);
 const rel=p=>p.map((n,i)=>(n-(i%2?z:x))*spec.scale);
 const source=sampleSource({outline:plan.outline.map(rel),blocks:plan.blocks.map(rel),door:spec.door,area:opts.area,name:uiText.savedPlan,precise:true});
 if(meshes&&o.onlyRacks===true)source.onlyRacks=true;
 if(o.refine===true)source.refine=true;
 // 只缩放重建的示意底图。几何运算始终沿用存档原坐标，否则临界墙长
 // 在二次缩放后可能从恰好六节变成 5.999999… 节，改变原有节号。
 const scale=920/Math.max(w,d);
 Object.assign(source,{isSample:false,saved:true,paper:{scale,origin:[x-105/scale,z-105/scale]},
  outline:plan.outline,blocks:plan.blocks,windows:windows.map(d=>({...opening(d),sill:d.sill})),
  door:{...opening(plan.door),extra:(plan.door.extra||[]).map(opening)}});
 const model=restorePlacements(layout(source,opts),data.placements);
 if(!Array.isArray(assignments)||assignments.length>3000||assignments.some(a=>!Array.isArray(a)))throw Error(uiText.mismatchCount);
 // 旧项目可能包含被新连通性检查排除的货架，不能因此丢弃其余已保存的设置。
 const active=assignments.filter(([id])=>!model.removed.includes(id));
 if(active.length!==model.info.count)throw Error(uiText.mismatchCount);
 const manual=new Set(Array.isArray(data.manual)?data.manual:[]);
 const fixed=new Set(Array.isArray(data.fixed)?data.fixed:[]);
 const entries=new Map(active.map(([id,k,fixture])=>[id,{k,fixture}]));
 if(entries.size!==active.length)throw Error(uiText.mismatchCount);
 for(const row of model.units){
  if(row.type==='counter')continue;
  const {k,fixture}=entries.get(row.id)||{};
  if(row.placed&&(row.cat!==k||row.fixture!==fixture))throw Error(uiText.badPlan);
  // 原存档的柜型差异只说明换过柜型，不意味着手动锁定了品类。
  row.manual=!!row.manual||manual.has(row.id)||k!==row.cat;
  if(!row.placed&&row.type==='wall'&&row.fixture&&(fixed.has(row.id)||fixture!==row.fixture))row.fixedFixture=true;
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
