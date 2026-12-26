import {checkedPacking} from './peg-stock.js';
import {MAX_AREA,MAX_RACKS} from './limits.js';
import {uiText} from './uiText.js';
import {series,fronts,fixtures} from './fixtures.js';
import {classify} from './feature.js';
import {layout,site,CONFIG,THEMES,CATS,bounds,inside,footprint,rectOf,areaRoles} from './plan.js';
import {checkSpec,REVISION,MODELS,base,UNASSIGNED} from './models.js';
import {textToBytes,bytesToText,importItem,assetBytes,maxAssets} from './glb.js';
import {placements,restorePlacements} from './arrange.js';
import {sampleSource} from './input.js';
const FORMAT='jabbar.store',PROJECT_VERSION='1.1.0';
const retired=new Set(['snack','can','cereal','miniTin']);

// 旧工程的 04 品类与新版文具不是同一批商品。保留柜号和位置，原柜置为
// 待确认，不将旧商品或自建网格换名套到新款上。分区与手调记录也使用原编号。
function upgradeCategories(data){
 if(!data||typeof data!=='object')return;
 const o=data.options;
 if(o?.theme===3)o.theme=0;
 if(Array.isArray(o?.initial)&&o.initial[1]===3)o.initial[1]=0;
 const category=k=>k===4||k===7?UNASSIGNED:k===6?4:k;
 const pending=new Set();
 if(Array.isArray(data.assignments))for(const row of data.assignments){
  if(!Array.isArray(row))continue;
  if(row[1]===4)pending.add(row[0]);
  row[1]=category(row[1]);
 }
 const edits=data.placements;
 if(Array.isArray(edits?.rows))for(const row of edits.rows){
  if(Array.isArray(row))row[2]=category(row[2]);
 }
 if(Array.isArray(edits?.follow))edits.follow=edits.follow.filter(id=>!pending.has(id));
}
export function writeLibrary(custom,assets){
 const meshes=Object.fromEntries(Object.entries(assets||{}).map(([k,v])=>[k,bytesToText(v.data)]));
 return JSON.stringify({format:'jabbar.library',version:REVISION,custom,meshes},null,2);
}
async function restoreLibrary(data){
 const {custom}=data,opts={};
 if(!custom||Array.isArray(custom)||typeof custom!=='object')throw Error(uiText.invalidParameters);
 opts.custom={};
 for(const [id,p] of Object.entries(custom))if(!retired.has(id))opts.custom[id]=checkSpec(id,p);
 opts.assets={};
 for(const [id,raw] of Object.entries(data.meshes||{})){
  if(retired.has(id))continue;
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
 if(model.config.packing)options.packing=checkedPacking(model.config.packing);
 if(model.config.showPegs===false)options.showPegs=false;
 // 旧工程继续用创建时的排架步长，防止恢复时节号或总数变化。
 if(source.refine)options.refine=true;
 if(model.config.flow)options.flow=true;
 if(model.config.smart)options.smart=true;
 if(model.config.strategy)options.strategy=model.config.strategy;
 if(source.areaOnly)options.areaOnly=true;
 if(source.areaOnly&&source.room)options.room=source.room;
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
   index,original:entry.source.cad.original,fit:entry.source.cad.fit,...zoneDetails(entry.source.cad),...(entry.source.cad.include?{include:true}:{}),...(entry.source.cad.selected?{selected:entry.source.cad.selected}:{}),...designData(entry.source,entry.model,local)
  }));
 }
 const meshes=local?undefined:Object.fromEntries(Object.entries(model.config.assets||{}).map(([k,v])=>[k,bytesToText(v.data)]));
 return JSON.stringify({format:FORMAT,version:PROJECT_VERSION,...data,meshes,custom:model.config.custom||{}},null,2);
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
   !Array.isArray(p.marks)||p.candidates!=null&&!Array.isArray(p.candidates)||
   raw.original&&p===raw.parts[raw.active]&&!p.marks.length&&!(raw.include===true&&p.candidates?.length)||
   (total+=p.marks.length+(p.candidates?.length||0))>MAX_RACKS)invalid();
  const d=p.door;
  if(!d||!Number.isFinite(d.t)||d.t<0||d.t>1)invalid();
  if(d.landing!==undefined){
   if(d.edge!==-1||d.ratio!==1||!ok(d.landing,4)||d.t!==.5)invalid();
  }else if(!integer(d.edge,p.outline.length-1)||!Number.isFinite(d.fixed)||d.fixed<.65||d.fixed>110)invalid();
  const {outline,blocks,rect,area}=p;
  const door=d.landing?{edge:-1,t:.5,ratio:1,landing:d.landing}:{edge:d.edge,t:d.t,fixed:d.fixed};
  const m=site({outline,blocks,door},{area});
  const checkMark=r=>{
   if(!r||!['wall','end','island','acrylic','round','table'].includes(r.kind))invalid();
   const {x,y,u,v,kind,w,d,h=0}=r;
   if(!ok([x,y,u,v,w,d,h],7)||x<0||x>rect[2]||y<0||y>rect[3]||
     Math.abs(Math.hypot(u,v)-1)>.00001||w<.4||w>4.8||d<.11||d>1.8||d>w||
     h!==0&&(h<.5||h>3.4)||kind==='round'&&Math.abs(w-d)>.025||
     !inside(m.outline,m.toLocal([x,y])))invalid();
   const tiers=r.tiers;
   if(tiers!==undefined&&(kind!=='table'||h&&h<.8||!Array.isArray(tiers)||tiers.length!==4||
      tiers.some((q,i)=>!ok(q,2)||q[1]<.23||q[0]<q[1]||q.some((n,j)=>i?n>tiers[i-1][j]-.039:n!==[w,d][j]))))invalid();
   return {x,y,u,v,kind,w,d,h,...(tiers?{tiers}:{}),...(typeof r.hint==='string'&&Object.hasOwn(fixtures,'real_'+r.hint)?{hint:r.hint}:{}),...(['stationery','color'].includes(r.use)?{use:r.use}:{}),
    ...(r.mixed===true&&(kind==='wall'||kind==='island')?{mixed:true}:{}),
    ...(kind==='end'&&r.nominal===true?{nominal:true}:{})};
  };
  const marks=p.marks.map(checkMark),candidates=p.candidates?.map((r,i)=>{
   const item=checkMark(r);
   if(r.run!==undefined){
    if(!Number.isInteger(r.run)||r.run<0||r.run>i)invalid();
    item.run=r.run;
   }
   return item;
  });
  if(candidates?.some(r=>!['wall','island'].includes(r.kind)))invalid();
  const details={};
  if(p.till!=null){
   const {x,y,u,v,w,d,back}=p.till;
   if(!ok([x,y,u,v,w,d],6)||Math.abs(Math.hypot(u,v)-1)>1e-5||w<.9||w>4||d<.4||d>1.8||
    x<0||x>rect[2]||y<0||y>rect[3]||!inside(m.outline,m.toLocal([x,y]))||
    back!=null&&(!Number.isFinite(back)||Math.abs(back)<.36||Math.abs(back)>=Math.min(w,d)))invalid();
   details.till={x,y,u,v,w,d,back};
  }
  if(p.height!=null){
   if(!Number.isFinite(p.height)||p.height<2.6||p.height>8)invalid();
   details.height=p.height;
  }
  if(p.swing!=null){
   if(!Number.isFinite(p.swing)||p.swing<.45||p.swing>2.4||d.landing||Math.abs(p.swing*2-door.fixed)>.65)invalid();
   details.swing=p.swing;
  }
  return {area,rect,outline,blocks,door,marks,...details,...(candidates?.length?{candidates}:{}),...(areaRoles.includes(p.role)?{role:p.role}:{})};
 });
 const refs=raw.references;
 if(refs!==undefined&&(!Array.isArray(refs)||refs.length>4||!refs.every(x=>Number.isFinite(x)&&x>=8&&x<=MAX_AREA&&Math.abs(x*100-Math.round(x*100))<1e-6)))invalid();
 const excluded=raw.excluded;
 if(excluded!==undefined&&(!Array.isArray(excluded)||excluded.length+parts.length>16||
    !excluded.every(v=>Number.isFinite(v)&&v>MAX_AREA&&v<=1e9)))invalid();
 if(raw.include===true&&!parts[raw.active].candidates?.length)invalid();
 return {...chosenRows(raw,parts[raw.active]),...zoneDetails(raw),parts,active:raw.active,original:raw.original,dimensions:raw.dimensions,skipped:raw.skipped,references:refs,
  ...(excluded?.length?{excluded}:{}),...(raw.include===true?{include:true}:{}),
  ...(['auto','none','display','hook'].includes(raw.fit)?{fit:raw.fit}:{})};
}
function zoneDetails({tillMode,entryWidth,clearHeight}){
 const result={};
 if(tillMode!=null){
  if(!['order','ignore','reserve'].includes(tillMode))throw Error(uiText.badPlan);
  result.tillMode=tillMode;
 }
 for(const [key,value,min,max] of [['entryWidth',entryWidth,.65,110],['clearHeight',clearHeight,2.6,8]]){
  if(value==null)continue;
  if(!Number.isFinite(value)||value<min||value>max)throw Error(uiText.badPlan);
  result[key]=value;
 }
 return result;
}
function chosenRows(raw,part){
 const {selected}=raw;
 if(selected===undefined)return {};
 if(raw.include!==true||!part.candidates||!Array.isArray(selected)||!selected.length||
  selected.length>=part.candidates.length||selected.some((n,i)=>!Number.isInteger(n)||n<0||
   n>=part.candidates.length||i&&n<=selected[i-1]))throw Error(uiText.badPlan);
 return {selected};
}
export async function readProject(text,meshes){
 let data;
 try{data=JSON.parse(text)}catch{throw Error(uiText.badProject)}
 if(data?.format!==FORMAT||!['1.0.0',PROJECT_VERSION].includes(data.version))throw Error(uiText.projectVersion);
 const legacy=data.version==='1.0.0';
 if(legacy)upgradeCategories(data);
 const library=await restoreLibrary(meshes?{...data,meshes}:data);
 const project=restoreDesign(data,library,!!meshes);
 if(data.sections!==undefined){
  const {source}=project,{cad}=source;
  if(!cad||!Array.isArray(data.sections)||data.sections.length>=cad.parts.length)throw Error(uiText.badPlan);
  source.sections=new Map();
  for(const saved of data.sections){
   const {index,original}=saved||{};
   if(!Number.isInteger(index)||!cad.parts[index]||index===cad.active||source.sections.has(index)||
      typeof original!=='boolean'||saved.include===true&&!cad.parts[index].candidates?.length||
      original&&!cad.parts[index].marks.length&&saved.include!==true||saved.plan?.cad||saved.sections)throw Error(uiText.badPlan);
   const section={...cad,active:index,original};
   delete section.selected;delete section.tillMode;delete section.entryWidth;delete section.clearHeight;
   Object.assign(section,chosenRows(saved,cad.parts[index]),zoneDetails(saved));
   if(saved.include===true)section.include=true;else delete section.include;
   if(['auto','none','display','hook'].includes(saved.fit))section.fit=saved.fit;else delete section.fit;
   if(legacy)upgradeCategories(saved);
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
 if(o.strategy!==undefined){
  if(!['balanced','capacity','experience'].includes(o.strategy))throw Error(uiText.badOptions);
  opts.strategy=o.strategy;
 }
 if(o.showPegs!==undefined&&typeof o.showPegs!=='boolean')throw Error(uiText.badOptions);
 if(o.packing!==undefined)opts.packing=checkedPacking(o.packing);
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
 if(source.areaOnly&&o.room){
  const {width,door,side}=o.room;
  if(![0,-1,1].includes(side)||width!==undefined&&(!Number.isFinite(width)||width<1.8||width>250)||
    door!==undefined&&(!Number.isFinite(door)||door<.65||door>110))throw Error(uiText.badOptions);
  source.room={width,door,side};
 }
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
