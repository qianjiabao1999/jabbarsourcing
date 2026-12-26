import {dot,minus,plus,mul,perpendicular,norm,footprint} from './plan.js';
import {sameRun} from './drawn-layout.js';
import {reduceRuns} from './arrange.js';

// 只给封闭、正交、两侧有靠墙架的横断面计算理论等宽值。门口、异形、柱位不套用此公式。
export function sectionCapacity(m,gap){
 if(!gap||gap!==m.facing||!m.drawn||m.outline.length!==4||m.units.length>800)return;
 const p=m.outline;
 const edges=p.map((q,i)=>norm(minus(p[(i+1)%4],q)));
 if(edges.some((e,i)=>Math.abs(dot(e,edges[(i+1)%4]))>.0001))return;
 const A=norm(minus(gap.point,gap.p)),V=edges.find(e=>dot(A,e)>.9999);
 if(!V)return;
 const U=perpendicular(V),t=dot(gap.p,U);
 const cut=poly=>{
  const x=poly.map(v=>dot(v,U));
  return Math.min(...x)<t&&Math.max(...x)>t;
 };
 if(m.blocks.some(b=>cut(footprint(b)))||m.openings.some(e=>cut(footprint(e.pad))))return;
 const side=p.map(v=>dot(v,V)),start=Math.min(...side),end=Math.max(...side);
 const rows=m.units.filter(r=>cut(footprint(r))).sort((a,b)=>dot(minus(a.c,b.c),V));
 if(rows.length<3||rows.length>24||rows.some((r,i)=>Math.abs(dot(r.U,U))<.9999||
  r.ends?.length||r.drawing!==(i&&i<rows.length-1?'island':'wall'))||
  ![gap.rack,gap.opposite].every(id=>rows.some(r=>r.id===id)))return;
 const first=rows[0],last=rows.at(-1);
 if(Math.abs(dot(first.c,V)-first.d/2-start)>.03||Math.abs(dot(last.c,V)+last.d/2-end)>.03)return;
 const width=end-start,depth=rows.reduce((n,r)=>n+r.d,0),count=rows.length-1;
 const need=depth+count*m.config.spacing;
 if(need<=width||width<=depth)return;
 return {width,need,count,limit:(width-depth)/count,rows,U,V,start,end};
}

// 两列平行等长中柜才提供减列方案。保留另一列的编号来源、顺序和朝向，按名义宽度消除画线接缝误差。
export function reducedPreview(m,section,selected){
 if(!section||section.rows.length!==4||m.review?.bad.size)return;
 const {rows,U,V,start,end}=section;
 const keep=rows.slice(1,3).find(r=>r.id!==selected.id);
 if(!keep||!rows.slice(1,3).includes(selected))return;
 const sorted=r=>sameRun(m.units,r).sort((a,b)=>dot(minus(a.c,b.c),U));
 const old=sorted(keep),removed=sorted(selected);
 if(old.length!==removed.length||old.length>48||old.some((r,i)=>{
  const peer=removed[i];
  return r.ends?.length||peer.ends?.length||r.drawing!=='island'||peer.drawing!=='island'||
   Math.abs(r.w-peer.w)>.01||Math.abs(r.d-keep.d)>.01||Math.abs(dot(minus(r.c,peer.c),U))>.055;
 }))return;
 const middle=(start+rows[0].d+end-rows[3].d)/2;
 const length=old.reduce((n,r)=>n+r.w,0);
 let x=(dot(old[0].c,U)-old[0].w/2+dot(old.at(-1).c,U)+old.at(-1).w/2-length)/2;
 const moved=old.map(r=>{
  const c=plus(mul(U,x+r.w/2),mul(V,middle));
  x+=r.w;
  return {...r,c,U:dot(r.U,U)<0?mul(U,-1):U};
 });
 try{
  const plan=reduceRuns(m,removed,moved);
  if(plan.review.bad.size||['facing','radial','checkout'].some(k=>plan[k]&&m[k]&&plan[k].d<m[k].d-.00001))return;
  return {plan,removed,moved,local:(end-start-rows[0].d-rows[3].d-keep.d)/2};
 }catch{return}
}
