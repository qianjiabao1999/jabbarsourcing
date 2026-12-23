import {MAX_AREA,MAX_RACKS} from './limits.js';
import {uiText} from './uiText.js';
import {series,fronts,fixtures} from './fixtures.js';
import {classify} from './feature.js';
import {layout,site,CONFIG,THEMES,CATS,bounds,inside,footprint,rectOf,areaRoles} from './plan.js';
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
const opening=({edge,t,ratio,fixed,glazed,landing})=>({edge,t,ratio,fixed,...(landing?{landing}:{}),...(glazed===true?{glazed:true}:{})});
// 分区只保留已应用的设计。共享原始柜位、模型库，不嵌套其它分区的副本、图片或渲染缓存。
export function sectionSnapshot(source,model){
 const {outline,door,blocks,windows,initialArea,initialTheme,refine,onlyRacks,attachFit,reviewScope,cad}=source;
 const {tour,inventory,...layout}=model;
 return {source:{outline,door,blocks,windows,initialArea,initialTheme,refine,onlyRacks,attachFit,reviewScope,cad,sales:source.sales,role:source.role},model:layout};
}
function designData(source,model,local){
 const {outline,blocks,door}=source;
 const plan={outline,blocks,door:{...opening(door),extra:(door.extra||[]).map(opening)}};
 if(source.windows?.length)plan.windows=source.windows.map(d=>({...opening(d),sill:d.sill}));
 const assignments=model.units.filter(r=>r.type!=='counter').map(({id,cat,fixture})=>fixture?[id,cat,fixture]:[id,cat]);
 const options=Object.fromEntries(Object.keys(CONFIG).map(k=>[k,model.config[k]]));
 if(source.initialArea!=null&&source.initialTheme!=null&&
   (source.initialArea!==options.area||source.initialTheme!==options.theme))options.initial=[source.initialArea,source.initialTheme];
 // 不给历史方案增加默认字段；只有明确关闭时才记录。
 if(model.config.showPegs===false)options.showPegs=false;
 // 旧工程继续用创建时的排架步长，防止恢复时节号或总数变化。
 if(source.refine)options.refine=true;
 if(model.config.flow)options.flow=true;
 if(model.config.smart)options.smart=true;
 if(source.areaOnly)options.areaOnly=true;
 if(local&&source.starterRoom){
  options.starterRoom=true;
  if(source.fixedAxis)options.fixedAxis=true;
 }
 if(source.sales!=null)options.sales=source.sales;
 if(source.role!=null)options.role=source.role;
 // 只在本机草稿保留布尔选项。外部方案不能预选用户的询价范围。
 if(local&&source.onlyRacks===true)options.onlyRacks=true;
 if(local&&source.attachFit===true&&!source.onlyRacks)options.attachFit=true;
 if(local&&source.reviewScope===true)options.reviewScope=true;
 if(local&&model.lockedCover){
  const {eye,yaw,pitch,zoom}=model.lockedCover;
  options.cover=[...eye,yaw,pitch,zoom];
 }
 const manual=model.units.filter(r=>r.manual).map(r=>r.id);
 const fixed=model.units.filter(r=>r.fixedFixture&&!r.placed).map(r=>r.id);
 return {plan,options,assignments,manual,...(fixed.length?{fixed}:{}),placements:placements(model)};
}
export function writeProject(source,model,local=false){
 const data=designData(source,model,local);
 if(source.cad)data.plan.cad=source.cad;
 if(source.sections?.size){
  data.sections=Array.from(source.sections,([index,entry])=>({
   index,original:entry.source.cad.original,...designData(entry.source,entry.model,local)
  }));
 }
 const meshes=local?undefined:Object.fromEntries(Object.entries(model.config.assets||{}).map(([k,v])=>[k,bytesToText(v.data)]));
 return JSON.stringify({format:FORMAT,version:REVISION,...data,meshes,custom:model.config.custom||{}},null,2);
}
// 外部项目只接受可复算的数值与已知柜型。永不从项目加载图纸、网址或报价文案。
function checkedDrawing(raw,ok){
 const invalid=()=>{throw Error(uiText.badPlan)};
 const integer=(n,limit)=>Number.isInteger(n)&&n>=0&&n<=limit;
 if(!raw||!Array.isArray(raw.parts)||!raw.parts.length||raw.parts.length>16||
  !integer(raw.active,raw.parts.length-1)||typeof raw.original!=='boolean'||
  !integer(raw.dimensions,800)||raw.dimensions<2||!integer(raw.skipped,MAX_RACKS))invalid();
 let total=0;
 const parts=raw.parts.map(p=>{
  if(!ok(p?.rect,4)||p.rect.some(n=>!integer(n,2400))||p.rect[2]<1||p.rect[3]<1||
   !Number.isFinite(p.area)||p.area<8||p.area>MAX_AREA||
   !Array.isArray(p.outline)||p.outline.length>64||!p.outline.every(v=>ok(v,2))||
   !Array.isArray(p.blocks)||p.blocks.length>192||!p.blocks.every(v=>ok(v,4))||
   !Array.isArray(p.marks)||raw.original&&p===raw.parts[raw.active]&&!p.marks.length||(total+=p.marks.length)>MAX_RACKS)invalid();
  const d=p.door;
  if(!d||!Number.isFinite(d.t)||d.t<0||d.t>1)invalid();
  if(d.landing!==undefined){
   if(d.edge!==-1||d.ratio!==1||!ok(d.landing,4)||d.t!==.5)invalid();
  }else if(!integer(d.edge,p.outline.length-1)||!Number.isFinite(d.fixed)||d.fixed<.65||d.fixed>110)invalid();
  const {outline,blocks,rect,area}=p;
  const door=d.landing?{edge:-1,t:.5,ratio:1,landing:d.landing}:{edge:d.edge,t:d.t,fixed:d.fixed};
  const m=site({outline,blocks,door},{area});
  const marks=p.marks.map(r=>{
   if(!r||!['wall','end','island','acrylic','round','table'].includes(r.kind))invalid();
   const {x,y,u,v,kind,w,d,h=0}=r;
   if(!ok([x,y,u,v,w,d,h],7)||x<0||x>rect[2]||y<0||y>rect[3]||
     Math.abs(Math.hypot(u,v)-1)>.00001||w<.4||w>4.8||d<.11||d>1.8||d>w||
     h!==0&&(h<.5||h>3.4)||kind==='round'&&Math.abs(w-d)>.025||
     !inside(m.outline,m.toLocal([x,y])))invalid();
   return {x,y,u,v,kind,w,d,h,...(['stationery','color'].includes(r.use)?{use:r.use}:{}),
    ...(kind==='end'&&r.nominal===true?{nominal:true}:{})};
  });
  return {area,rect,outline,blocks,door,marks,...(areaRoles.includes(p.role)?{role:p.role}:{})};
 });
 const refs=raw.references;
 if(refs!==undefined&&(!Array.isArray(refs)||refs.length>4||!refs.every(x=>Number.isFinite(x)&&x>=8&&x<=MAX_AREA&&Math.abs(x*100-Math.round(x*100))<1e-6)))invalid();
 return {parts,active:raw.active,original:raw.original,dimensions:raw.dimensions,skipped:raw.skipped,references:refs};
}
export async function readProject(text,meshes){
 let data;
 try{data=JSON.parse(text)}catch{throw Error(uiText.badProject)}
 if(data?.format!==FORMAT||data?.version!==REVISION)throw Error(uiText.projectVersion);
 const library=await restoreLibrary(meshes?{...data,meshes}:data);
 const project=restoreDesign(data,library,!!meshes);
 if(data.sections!==undefined){
  const {source}=project,{cad}=source;
  if(!cad||!Array.isArray(data.sections)||data.sections.length>=cad.parts.length)throw Error(uiText.badPlan);
  source.sections=new Map();
  for(const saved of data.sections){
   const {index,original}=saved||{};
   if(!Number.isInteger(index)||!cad.parts[index]||index===cad.active||source.sections.has(index)||
      typeof original!=='boolean'||original&&!cad.parts[index].marks.length||saved.plan?.cad||saved.sections)throw Error(uiText.badPlan);
   const section={...cad,active:index,original};
   const item=restoreDesign(saved,library,!!meshes,section);
   source.sections.set(index,sectionSnapshot(item.source,item.model));
  }
 }
 return project;
}
function restoreDesign(data,library,local,section){
 const {plan,options:o,assignments}=data,{custom}=library;
 if(section&&plan)plan.cad=section;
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
  const interior=d?.landing!==undefined;
  if(interior&&(d!==plan.door||d.edge!==-1||!ok(d.landing,4)||d.t!==.5||d.ratio!==1||
    !d.landing.every((n,i)=>n===plan.cad?.parts?.[plan.cad.active]?.door?.landing?.[i])))throw Error(uiText.badPlan);
  if(!Number.isInteger(d?.edge)||!interior&&!plan.outline[d.edge]||!Number.isFinite(d.t)||d.t<0||d.t>1||
     d.fixed!=null&&(!Number.isFinite(d.fixed)||d.fixed<.65||d.fixed>110)||
     d.ratio!=null&&(!Number.isFinite(d.ratio)||d.ratio<=0||d.ratio>1))throw Error(uiText.badPlan);
 }

 if(!Number.isFinite(o?.area)||Math.abs(o.area*100-Math.round(o.area*100))>1e-6||!Number.isInteger(o.theme)||!THEMES[o.theme]||!['along','across'].includes(o.direction)||
  !['modern','warm'].includes(o.style)||!Number.isFinite(o.spacing)||o.spacing<.9||o.spacing>1.8||
  typeof o.exhibits!=='boolean'||typeof o.walls!=='boolean'||typeof o.cash!=='boolean'||!custom||Array.isArray(custom)||typeof custom!=='object')throw Error(uiText.badOptions);
 const opts=Object.fromEntries(Object.keys(CONFIG).map(k=>[k,o[k]]));
 // 复原已选定的朝向；只有下次主动修改面积或净距，才重新比较候选方案。
 if(o.flow===true)opts.flow=true;
 if(o.smart===true&&opts.flow)opts.smart=true;
 if(o.showPegs!==undefined&&typeof o.showPegs!=='boolean')throw Error(uiText.badOptions);
 if(o.showPegs===false)opts.showPegs=false;
 Object.assign(opts,library);
 const spec=site(plan,opts);
 const {x,z,w,d}=bounds(plan.outline);
 const rel=p=>p.map((n,i)=>(n-(i%2?z:x))*spec.scale);
 const source=section?{}:sampleSource({outline:plan.outline.map(rel),blocks:plan.blocks.map(rel),door:spec.door,area:opts.area,name:uiText.savedPlan,precise:true});
 if(plan.cad!==undefined)source.cad=section||checkedDrawing(plan.cad,ok);
 source.initialArea=opts.area;source.initialTheme=opts.theme;
 if(o.initial!==undefined){
  if(!Array.isArray(o.initial)||o.initial.length!==2||!Number.isFinite(o.initial[0])||o.initial[0]<8||o.initial[0]>MAX_AREA||
    !Number.isInteger(o.initial[1])||!THEMES[o.initial[1]])throw Error(uiText.badOptions);
  [source.initialArea,source.initialTheme]=o.initial;
 }
 if(local&&o.onlyRacks===true)source.onlyRacks=true;
 if(local&&o.attachFit===true&&!source.onlyRacks)source.attachFit=true;
 if(!local||o.reviewScope===true)source.reviewScope=true;
 if(source.cad&&(o.role===''||areaRoles.includes(o.role)))source.role=o.role;
 if(o.sales!==undefined){
  if(!source.cad||!Number.isFinite(o.sales)||o.sales<=0||o.sales>o.area||Math.abs(o.sales*100-Math.round(o.sales*100))>1e-6)throw Error(uiText.badOptions);
  source.sales=o.sales;
 }
 if(o.refine===true)source.refine=true;
 if(!source.cad&&!plan.blocks.length&&!windows.length&&o.areaOnly===true)source.areaOnly=true;
 if(local&&!source.cad&&o.starterRoom===true){
  source.starterRoom=true;source.fixedAxis=o.fixedAxis===true;
 }
 // 只缩放重建的示意底图。几何运算始终沿用存档原坐标，否则临界墙长
 // 在二次缩放后可能从恰好六节变成 5.999999… 节，改变原有节号。
 const scale=920/Math.max(w,d);
 Object.assign(source,{isSample:false,saved:true,paper:{scale,origin:[x-105/scale,z-105/scale]},
  outline:plan.outline,blocks:plan.blocks,windows:windows.map(d=>({...opening(d),sill:d.sill})),
  door:{...opening(plan.door),extra:(plan.door.extra||[]).map(opening)}});
 const model=restorePlacements(layout(source,opts),data.placements);
 // 机位是本地草稿偏好，外部工程不能向渲染器注入视角或其它属性。
 if(local&&Array.isArray(o.cover)&&o.cover.length===5&&o.cover.every(Number.isFinite)){
  const [x,z,yaw,pitch,zoom]=o.cover;
  if(Math.max(Math.abs(x),Math.abs(z))<=250&&Math.abs(yaw)<1e6&&pitch>=-1.09&&pitch<=.86&&zoom>=.81&&zoom<=1.76)
   model.lockedCover={mode:'inside',eye:[x,z],yaw,pitch,zoom,pan:[0,0],altitude:1.59,progress:1};
 }
 if(!Array.isArray(assignments)||assignments.length>MAX_RACKS||assignments.some(a=>!Array.isArray(a)))throw Error(uiText.mismatchCount);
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
