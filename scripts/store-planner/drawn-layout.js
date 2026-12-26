import {uiText} from './uiText.js';
import {nearby} from './nearby.js';
import {names} from './quote-terms.mjs';
import {UNASSIGNED,mixedMount} from './models.js';
import {matchingModels} from './fixtures.js';
export const drawingType=r=>r.fixture||(r.mount?'cad_mixed_'+r.drawing:r.drawing==='table'&&r.use?'cad_'+r.use:'cad_'+r.drawing);
export const drawnName=r=>uiText[names[drawingType(r)]];

// 只换商品仍保留原图柜位。移动、删除、补柜或缩放后，不能再把当前布局标作原图。
export function drawingBasis(m){
 if(!m.drawn)return 'cadAuto';
 return m.siteChanged||m.area!==m.paperArea||m.dropped?.length||m.units.some(r=>r.placed)?'revisedPlan':'cadOriginal';
}

// 图上原位方案使用图纸的米制规格，不拉伸实物网格、不自动补齐缺口。
import {dot,minus,perpendicular,norm,dist,plus,mul,nearest,footprint,fits,placementOverlap,coversWindow} from './plan.js';

// 原位方案中，手动补的标准中岛没有 drawing 属性；展台、圆架仍不计中岛排数。
const island=r=>r.drawing==='island'||r.drawing==='acrylic'||
 !r.drawing&&r.type==='island'&&!r.exhibit&&(!r.fixture||r.fixture==='real_center');
export const isRound=r=>r.fixture==='real_round'||r.drawing==='round';
export const isTable=r=>r.drawing==='table';
export function accessories(r){
 if(!r.ends?.length)return [];
 const V=perpendicular(r.U);
 return r.ends.map(({along,cross,w,d,turn})=>({
  c:plus(r.c,plus(mul(r.U,along),mul(V,cross))),
  w,d,U:mul(V,turn),id:r.id,drawing:'end'
 }));
}

function alignWall(m,r){
 const V=perpendicular(r.U);
 let back=nearest(m.outline,r.c);
 for(const b of m.blocks){
  if(dist(b.c,r.c)>(b.w+b.d)/2+1)continue;
  const q=nearest(footprint(b),r.c);
  if(q.d<back.d&&Math.abs(dot(minus(q.point,r.c),V))>q.d*.7)back=q;
 }
 if(dot(minus(back.point,r.c),V)>0)r.U=mul(r.U,-1);
}
function attach(units,end){
 let found,best=.26;
 for(const r of units){
  if(!island(r)||Math.abs(dot(r.U,end.U))>.06)continue;
  const delta=minus(end.c,r.c);
  const along=dot(delta,r.U),cross=dot(delta,perpendicular(r.U));
  const score=Math.abs(cross)+Math.abs(Math.abs(along)-(r.w+end.d)/2);
  if(score>=best)continue;
  found={r,along,cross};best=score;
 }
 if(!found)return false;
 const {r,along,cross}=found;
 (r.ends??=[]).push({along,cross,w:end.w,d:end.d,nominal:end.nominal,turn:along>0?-1:1});
 return true;
}

export function confirmedMarks(cad){
 const {marks,candidates}=cad.parts[cad.active];
 if(!cad.include||!candidates)return marks;
 return marks.concat(cad.selected?cad.selected.map(i=>candidates[i]):candidates);
}
export function drawnLayout(cad,m,cat){
 const units=[],ends=[];
 const marks=confirmedMarks(cad);
 for(const [i,mark] of marks.entries()){
  const {x,y,u,v,kind,w,d,h}=mark,wall=kind==='wall',axis=[u,v];
  const U=norm([dot(axis,m.U),dot(axis,m.V)]);
  const r={c:m.toLocal([x,y]),w,d,U,drawing:kind};
  if(kind==='end'){ends.push({...r,nominal:mark.nominal});continue}
  if(wall)alignWall(m,r);
  const size=h||(wall?2.18:kind==='table'?1.25:kind==='round'?1.2:1.42);
  if(mark.tiers)r.tiers=mark.tiers;
  const levels=mark.tiers?.length??Math.max(2,Math.min(wall?5:4,Math.floor(size/.27)));
  const group=mark.use==='stationery'?4:mark.use==='color'?UNASSIGNED:cat(Math.floor(units.length/4));
  units.push({...r,id:'cad-'+i,type:wall?'wall':'island',cat:group,use:mark.use,estimated:!h,
   size,levels,angle:Math.atan2(r.U[1],r.U[0])});
 }
 let loose=0;
 for(const r of ends)if(!attach(units,r))loose++;
 if(cad.fit&&cad.fit!=='none')for(const r of units){
  if(r.ends?.length)continue;
  const mark=marks[Number(r.id.slice(4))],fits=matchingModels(mark);
  const match=fits.length===1?fits[0]:fits.find(f=>f.key===cad.fit);
  if(match){
   r.fixture=match.id;r.levels=match.decks.length;
   r.w=match.w/1000;r.d=match.d/1000;r.size=match.h/1000;
  }
 }
 for(const r of units){
  if(r.fixture||!marks[Number(r.id.slice(4))].mixed)continue;
  const mount=mixedMount(r);
  if(mount){r.mount=mount;r.levels=mount.levels}
 }
 const part=cad.parts[cad.active],till=part.till;
 const reserved=till&&cad.tillMode!=='ignore'&&cad.tillMode!=='order';
 if(till&&cad.tillMode!=='ignore'){
  const axis=[till.u,till.v],U=norm([dot(axis,m.U),dot(axis,m.V)]);
  units.push({type:'counter',id:'cad-checkout',c:m.toLocal([till.x,till.y]),w:till.w,d:till.d,
   U,size:1.3,angle:Math.atan2(U[1],U[0]),back:till.back,reserved});
 }
 return {units,pendingTill:!!reserved,drawn:true,part:cad.active+1,parts:cad.parts.length,loose,skipped:cad.skipped};
}

// 按实际邻接关系分排，而非累计规格文字数。移动、转向或删去中间一节后重新分组。
function groups(items){
 const parents=items.map((_,i)=>i);
 function root(i){
  while(i!==parents[i])i=parents[i];
  return i;
 }
 const index=nearby(items),position=new Map(items.map((r,i)=>[r,i]));
 for(const [i,a] of items.entries())for(const b of index.around(a,.16)){
  const j=position.get(b);
  if(j>=i)continue;
  if(Math.abs(dot(a.U,b.U))<.999)continue;
  const diff=minus(b.c,a.c);
  if(Math.abs(dot(diff,perpendicular(a.U)))>.045||
     Math.abs(Math.abs(dot(diff,a.U))-(a.w+b.w)/2)>.14)continue;
  parents[root(i)]=root(j);
 }
 return parents.map((_,i)=>root(i));
}
export function runs(units){
 return new Set(groups(units.filter(island))).size;
}
export function sameRun(units,chosen){
 const same=chosen.type==='wall'?r=>r.type==='wall':island;
 if(!same(chosen))return [chosen];
 const items=units.filter(same),roots=groups(items),target=roots[items.indexOf(chosen)];
 return items.filter((_,i)=>roots[i]===target);
}
export function endList(m){
 const table=new Map();
 for(const r of m.units)for(const e of r.ends||[]){
  const size=Math.round(e.w*1000)+' × '+Math.round(e.d*1000)+' mm',basis=e.nominal?'defaultSize':'fromPlan';
  const k=size+basis;
  if(!table.has(k))table.set(k,{size,basis,qty:0});
  table.get(k).qty++;
 }
 return [...table.values()];
}

// 图线取整和共用立柱允许最多 25 mm 差异。对超出容差的柜位逐个留标，
// 不把原图错位当作空地，也不主动删柜。入口始终保留安全余量。
export const paperTolerance=.025;
export function reviewDrawing(m){
 const conflicts=[],bad=new Set(),pieces=nearby(),order=new Map();
 let ends=0;
 function flag(r,kind,other){
  if(bad.has(r.id)&&(!other||bad.has(other.id)))return;
  bad.add(r.id);
  if(other)bad.add(other.id);
  conflicts.push({id:r.id,kind,other:other?.id});
 }
 for(const unit of m.units){
  const attached=accessories(unit);ends+=attached.length;
  for(const r of [unit,...attached]){
   if(!fits(m.outline,r,-paperTolerance))flag(r,'outside');
   if(m.openings.some(o=>placementOverlap(r,r.type==='counter'&&o.swing?o.swing:o.pad,.001)))flag(r,'entry');
   if(m.blocks.some(b=>placementOverlap(r,b,-paperTolerance))||coversWindow(m,r,unit.size))flag(r,'block');
   const prior=pieces.around(r).sort((a,b)=>order.get(a)-order.get(b));
   for(const p of prior)if(r.id!==p.id&&placementOverlap(r,p,-paperTolerance))flag(r,'overlap',p);
   order.set(r,order.size);pieces.add(r);
  }
 }
 return {conflicts,bad,ends,rows:runs(m.units)};
}
