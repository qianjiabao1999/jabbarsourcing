import {uiText} from './uiText.js';
import {names} from './quote-terms.mjs';
export const drawnName=r=>uiText[names['cad_'+r.drawing]];

// 图上原位方案使用图纸的米制规格，不拉伸实物网格、不自动补齐缺口。
import {dot,minus,perpendicular,norm,dist,plus,mul,nearest,footprint,fits,placementOverlap,coversWindow} from './plan.js';

const island=r=>r.drawing==='island'||r.drawing==='acrylic';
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
 (r.ends??=[]).push({along,cross,w:end.w,d:end.d,turn:along>0?-1:1});
 return true;
}

export function drawnLayout(cad,m,cat){
 const part=cad.parts[cad.active],units=[],ends=[];
 for(const [i,mark] of part.marks.entries()){
  const {x,y,u,v,kind,w,d,h}=mark,wall=kind==='wall',axis=[u,v];
  const U=norm([dot(axis,m.U),dot(axis,m.V)]);
  const r={c:m.toLocal([x,y]),w,d,U,drawing:kind};
  if(kind==='end'){ends.push(r);continue}
  if(wall)alignWall(m,r);
  const size=h||(wall?2.18:kind==='table'?1.25:kind==='round'?1.2:1.42);
  const levels=Math.max(2,Math.min(wall?5:4,Math.floor(size/.27)));
  units.push({...r,id:'cad-'+i,type:wall?'wall':'island',cat:cat(Math.floor(units.length/4)),
   size,levels,angle:Math.atan2(r.U[1],r.U[0])});
 }
 let loose=0;
 for(const r of ends)if(!attach(units,r))loose++;
 return {units,drawn:true,part:cad.active+1,parts:cad.parts.length,loose,skipped:cad.skipped};
}

// 按实际邻接关系分排，而非累计规格文字数。移动、转向或删去中间一节后重新分组。
function runs(units){
 const items=units.filter(island),parents=items.map((_,i)=>i);
 function root(i){
  while(i!==parents[i])i=parents[i];
  return i;
 }
 for(const [i,a] of items.entries())for(let j=0;j<i;j++){
  const b=items[j];
  if(Math.abs(dot(a.U,b.U))<.999)continue;
  const diff=minus(b.c,a.c);
  if(Math.abs(dot(diff,perpendicular(a.U)))>.045||
     Math.abs(Math.abs(dot(diff,a.U))-(a.w+b.w)/2)>.14)continue;
  parents[root(i)]=root(j);
 }
 return new Set(parents.map(root)).size;
}

// 图线取整和共用立柱允许最多 25 mm 差异。对超出容差的柜位逐个留标，
// 不把原图错位当作空地，也不主动删柜。入口始终保留安全余量。
export function reviewDrawing(m){
 const conflicts=[],bad=new Set(),pieces=[];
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
   if(!fits(m.outline,r,-.025))flag(r,'outside');
   if(m.openings.some(o=>placementOverlap(r,o.pad,.001)))flag(r,'entry');
   if(m.blocks.some(b=>placementOverlap(r,b,-.025))||coversWindow(m,r,unit.size))flag(r,'block');
   for(const p of pieces)if(r.id!==p.id&&placementOverlap(r,p,-.025))flag(r,'overlap',p);
   pieces.push(r);
  }
 }
 return {conflicts,bad,ends,rows:runs(m.units)};
}
