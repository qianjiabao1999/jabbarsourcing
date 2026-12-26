import {drawnName,accessories,isRound,sameRun} from './drawn-layout.js';
import {rackNumber,racksOf} from './rack-label.js';
import {rowPreview} from './row-preview.js';
import {uiText,format} from './uiText.js';
import {FIXTURES} from './fixtures.js';
import {SHELVES} from './models.js';
import {CATS,bounds,footprint,plus,minus,mul,perpendicular,dist,clamp,checkoutGap,checkoutReserve,mix} from './plan.js';
import {drawPlan,fitView,poly,tag,text,overview} from './draw.js';
import {adjustRack,createRack,obstruction,canReachAll,shiftRun} from './arrange.js';

import {localGap,suggest} from './fit-space.js';
const $=id=>document.getElementById(id);
const orientation=r=>Math.atan2(r.U[1],r.U[0]);
const distance=g=>g?.d??Infinity;
const degraded=(before,after)=>['facing','radial','checkout'].some(k=>
 distance(after[k])+1e-5<Math.min(distance(before[k]),k==='checkout'?checkoutReserve:before.config.spacing))||
 (after.review?.rows||0)>(before.review?.rows||0);
function changesText(m,next,r,count){
 const width=g=>g?g.d.toFixed(3):'—',row=m.units.find(u=>u.id===r.id);
 return [
  row&&format(uiText.affectedRacks,count,dist(row.c,r.c).toFixed(2)),
  m.review&&uiText.conflicts+' '+m.review.bad.size+' → '+next.review.bad.size,
  (m.facing||next.facing)&&uiText.storeClearance+' '+width(m.facing)+' → '+width(next.facing)+' m',
  (m.radial||next.radial)&&uiText.round+' '+width(m.radial)+' → '+width(next.radial)+' m',
  m.review&&uiText.rowCount+' '+m.review.rows+' → '+next.review.rows,
  count>1&&uiText.rowPreview].filter(Boolean).join(' · ');
}
// 优先沿测距线反方向整体平移，保留同排间距、朝向和端头。排列不变时才允许并列最小值。
function rowSuggestion(m,r,problem){
 const old=m.units.find(u=>u.id===r.id);
 if(!old||dist(r.c,old.c)>.0001||dist(r.U,old.U)>.0001||old.cat!==r.cat)return null;
 const gap=problem||localGap(m,old);
 if(!gap||gap.d<.001)return null;
 const run=sameRun(m.units,old);
 if(!run.length||run.length>48||run.some(u=>u.id===(gap.rack===old.id?gap.opposite:gap.rack)))return null;
 const axis=gap.rack===r.id?minus(gap.p,gap.point):minus(gap.point,gap.p);
 const goal=gap===m.checkout||gap.cash?checkoutReserve:m.config.spacing;
 const step=Math.max(.01,Math.ceil((goal-gap.d)*100-1e-6)/100);
 for(const d of new Set([step,step*.5,step*.25,.05,.02,.01])){
  try{
   const plan=shiftRun(m,run,mul(axis,d/gap.d)),row=plan.units.find(u=>u.id===r.id);
   if(degraded(m,plan)||(plan.review?.bad.size||0)>(m.review?.bad.size||0))continue;
   const better=distance(localGap(plan,row))>gap.d+.0001;
   if(!better&&!(plan.review?.bad.size<m.review?.bad.size))continue;
   if(!run.every(t=>(checkoutGap(plan.units,plan.units.find(u=>u.id===t.id))?.d??Infinity)>=checkoutReserve-1e-5))continue;
   return {plan,row,ids:new Set(run.map(u=>u.id))};
  }catch{/* 这一步超出边界、与现有物件冲突或遮挡路径，继续尝试更小步长。 */}
 }
 return null;
}
export function placementTool(commit,inspect){
 const dialog=$('position'),c=$('position-map'),g=c.getContext('2d');
 const kind=$('position-model'),section=$('position-cat'),submit=$('place-rack'),note=$('position-note');
 let m,r,origin,zoom,center,map,drag,checked,adjusted,pinch,noBetter;
 let group,problem,trial;
 const impact=$('position-impact'),compare=rowPreview(dialog,commit);
 const unchanged=old=>old&&old.cat===r.cat&&old.fixture===r.fixture&&dist(old.c,r.c)<1e-6&&dist(old.U,r.U)<1e-6;
 const fingers=new Map();
 // 复用上次位置的可达性结果。移动、旋转都会替换坐标或方向数组。
 function reachable(row){
  if(checked?.c===row.c&&checked.U===row.U&&checked.fixture===row.fixture)return checked.ok;
  const others=m.units.filter(t=>t.id!==row.id);
  const ok=canReachAll(m,others.concat(row));
  checked={c:row.c,U:row.U,fixture:row.fixture,ok};
  return ok;
 }
 for(const [i,k] of CATS.entries())section.add(new Option(k.name,String(i)));

 function paint(){
  const w=c.clientWidth,h=c.clientHeight;
  if(!dialog.open||!w||!h||!r)return;
  // 拖动时仅做即时碰撞检测，松手、微调或旋转后再查完整通道。
  const shown=group?.plan||m;
  const error=group?'':obstruction(m,r)||(!drag&&!reachable(r)?uiText.noAccess:'');
  fitView(g,w,h);
  map=drawPlan(g,{...shown,units:shown.units.filter(x=>x.id!==r.id)},w,h,{zoom,center,route:false,compact:true,
   highlight:problem&&new Set([problem.rack,problem.opposite]),
   numbers:zoom>1?new Map(racksOf(m).map((u,i)=>[u.id,i+1])):null});
  overview($('position-overview'),shown,map,w,h,zoom,r.id);
  if(group)for(const u of shown.units)if(group.ids.has(u.id)&&u.id!==r.id)poly(g,footprint(u).map(map.to),'#00847855','#00695d',2);
  const gap=error||drag||pinch?null:localGap(shown,r);
  const tight=gap&&gap.d<m.config.spacing-1e-5;
  const color=error?'#ab3019':tight?'#a3530c':'#00695d';
  for(const part of accessories(r))poly(g,footprint(part).map(map.to),color+'ac',color,1.5);
  if(isRound(r)){
   g.beginPath();g.arc(...map.to(r.c),r.w*map.s/2,0,2*Math.PI);
   g.fillStyle=color+'ac';g.fill();g.strokeStyle=color;g.lineWidth=2.5;g.stroke();
  }else poly(g,footprint(r).map(map.to),color+'ac',color,2.5);
  if(gap){
   const line=[gap.p,gap.point].map(map.to);
   poly(g,line,null,color,3,false);
   for(const v of line)tag(g,...v,3,color,'#fff',1);
  }
  const p=map.to(r.c),face=map.to(plus(r.c,mul(perpendicular(r.U),r.d/2)));
  poly(g,[p,face],null,'#ffffff',2,false);
  tag(g,...face,5,color,'#fff',2);
  const no=rackNumber(m,r.id);
  if(no&&zoom>1)text(g,'#'+no,...p,14,'#fff','center',750);
  $('section-hint').hidden=!problem||!unchanged(origin)||!!drag;
  submit.disabled=!!error||!!drag||!!pinch;
  const shelving=gap?.cash?gap.shelving:gap;
  const readings=[];
  if(gap?.cash)readings.push(format(uiText.cashTight,gap.d.toFixed(3),checkoutReserve.toFixed(2)));
  if(shelving)readings.push(uiText.localGap+' · '+format(uiText.rackClearance,shelving.d.toFixed(3),m.config.spacing.toFixed(2)));
  if(!gap?.cash&&!error&&!drag&&!pinch){
   const nearby=checkoutGap(m.units,r);
   if(nearby)readings.push(format(uiText.cashDistance,nearby.d.toFixed(3),checkoutReserve.toFixed(2)));
  }
  note.textContent=error||readings.join(' · ')||uiText.placeHint;
  impact.hidden=true;
  const original=m.units.find(t=>t.id===r.id);
  if(original&&!drag&&!pinch&&!error&&!unchanged(original)){
   try{
    // 预览和提交使用同一完整模型，不以局部净距替代全店复核。
    if(!trial||trial.c!==r.c||trial.U!==r.U||trial.cat!==r.cat){
     trial={...r,plan:group?.plan||adjustRack(m,r)};
    }
    impact.hidden=false;impact.classList.toggle('warn',degraded(m,trial.plan));
    impact.textContent=changesText(m,trial.plan,r,group?.ids.size||1);
   }catch(e){note.textContent=e.message;submit.disabled=true}
  }
  // 结果是当前姿态的状态，不是一次性的文案，旋屏和画布重绘后仍要可见。
  const limited=noBetter&&unchanged(noBetter);
  if(limited&&unchanged(original)&&!drag&&!pinch)submit.disabled=false;
  if(limited&&$('section-limit').textContent==='')note.textContent=uiText.noBetter+' · '+note.textContent;
  $('suggest-rack').disabled=!!limited||!!group;
  submit.textContent=limited&&unchanged(m.units.find(t=>t.id===r.id))?uiText.rackOptions:uiText.placeRack;
  note.classList.toggle('warn',!!error||!!tight);
  $('position-minus').disabled=zoom===1;$('position-plus').disabled=zoom>=12;
  const xy=m.drawn?m.toScreen(r.c):r.c;
  const b=m.drawn?bounds(m.outline.map(m.toScreen)):m.box;
  const scale=m.drawn?m.scale:1;
  const angle=(Math.round((orientation(r)+(m.drawn?orientation(m):0))*180/Math.PI)+360)%360;
  $('position-values').value='X '+((xy[0]-b.x)*scale).toFixed(2)+' m  ·  Y '+((xy[1]-b.z)*scale).toFixed(2)+' m  ·  '+angle+'°';
  const paper=m.paperUnits?.get(r.id);
  if(paper)$('position-values').value+=' · '+uiText.paperDelta+' '+Math.round(dist(r.c,paper.c)*1000)+' mm';
 }
 function recenter(scale){
  zoom=clamp(scale,1,12);center=zoom===1?m.box.c:r.c;paint();
 }
 function move(p){
  group=null;
  const {x,z,w,d}=m.box;
  adjusted=true;
  r.c=[clamp(p[0],x,x+w),clamp(p[1],z,z+d)];
  if(zoom>1&&!drag)center=r.c;
  paint();
 }
 function nudge(delta){move(plus(r.c,mul(map.vector(delta),+$('move-step').value)))}
 for(const b of dialog.querySelectorAll('[data-nudge]'))b.onclick=()=>nudge(b.dataset.nudge.split(',').map(Number));
 $('position-overview').onclick=$('position-reset').onclick=()=>recenter(1);
 $('position-plus').onclick=()=>recenter(zoom*1.6);
 $('position-minus').onclick=()=>recenter(zoom/1.6);
 $('suggest-rack').onclick=()=>{
  group=rowSuggestion(m,r,problem);
  if(group){r={...group.row};adjusted=true;recenter(zoom);return}
  const old=m.units.find(t=>t.id===r.id);
  // CAD 识别允许毫米级共边偏差；不能因手放的严格边界检查而拆掉一排已通过复核的柜。
  const repair=old&&(m.review?m.review.bad.has(old.id):!!obstruction(m,r));
  if(old&&unchanged(old)&&!repair&&sameRun(m.units,old).length>1){
   // 保留完整排：不以挪走其中一节（其它节仍在瓶颈处）冒充通道达标。
   noBetter={...r};paint();return;
  }
  const result=suggest(m,r,null,reachable,true);
  if(!result||dist(result,r.c)<.001){
   noBetter={...r};paint();return;
  }
  const previous=localGap(m,r)?.d??Infinity;
  if(!obstruction(m,r)&&reachable(r)&&previous<m.config.spacing&&
     (localGap(m,{...r,c:result})?.d??Infinity)<=previous+1e-6){
   noBetter={...r};paint();return;
  }
  if(old&&!repair){
   try{
    const test=adjustRack(m,{...r,c:result});
    if(degraded(m,test)||dist(result,r.c)>2&&distance(test.facing)<=distance(m.facing)+.0001&&distance(test.radial)<=distance(m.radial)+.0001){
     noBetter={...r};paint();return;
    }
   }catch{noBetter={...r};paint();return}
  }
  move(result);
 };
 $('rotate-rack').onclick=()=>{group=null;adjusted=true;r.U=perpendicular(r.U);r.angle=orientation(r);paint()};
 function local(e){
  const rect=c.getBoundingClientRect();
  return map.from([e.clientX-rect.left,e.clientY-rect.top]);
 }
 function point(e){
  const p=minus(local(e),drag.offset);
  move(p.map(n=>Math.round(n*100)/100));
 }
 function pixel(e){
  const a=c.getBoundingClientRect();return [e.clientX-a.left,e.clientY-a.top];
 }
 function cancelDrag(){
  if(drag){r.c=drag.start;adjusted=drag.adjusted;group=drag.group;trial=null;drag=null}
 }
 c.onpointerdown=e=>{
  if(e.button!==0||!map)return;
  fingers.set(e.pointerId,pixel(e));c.setPointerCapture(e.pointerId);
  if(fingers.size>=2){
   cancelDrag();
   const [a,b]=fingers.values();
   pinch={a,b};paint();return;
  }
  const p=local(e);
  drag={id:e.pointerId,offset:dist(p,r.c)*map.s<13?minus(p,r.c):[0,0],start:r.c,adjusted,group};
  point(e);
 };
 c.onpointermove=e=>{
  if(!fingers.has(e.pointerId))return;
  fingers.set(e.pointerId,pixel(e));
  if(pinch&&fingers.size===2){
   const [a,b]=fingers.values(),next=clamp(zoom*dist(a,b)/Math.max(1,dist(pinch.a,pinch.b)),1,12);
   const anchor=map.from(mix(pinch.a,pinch.b,.5));
   const offset=minus(mix(a,b,.5),[c.clientWidth/2,c.clientHeight/2]),box=m.box;
   const q=minus(anchor,mul(map.vector(offset),zoom/(map.s*next)));
   center=next===1?box.c:[clamp(q[0],box.x,box.x+box.w),clamp(q[1],box.z,box.z+box.d)];
   zoom=next;pinch={a,b};paint();return;
  }
  if(e.pointerId===drag?.id)point(e);
 };
 c.onpointercancel=c.onlostpointercapture=c.onpointerup=e=>{
  if(!fingers.delete(e.pointerId))return;
  if(e.pointerId===drag?.id){
   if(e.type==='pointerup')drag=null;else cancelDrag();
  }
  if(!fingers.size)pinch=null;
  if(fingers.size===2){const [a,b]=fingers.values();pinch={a,b}}
  paint();
 };
 c.onkeydown=e=>{
  const steps={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  if(Object.hasOwn(steps,e.key))nudge(steps[e.key]);
  else if(e.key==='+'||e.key==='=')recenter(zoom*1.6);
  else if(e.key==='-')recenter(zoom/1.6);
  else if(e.key==='0')recenter(1);
  else return;
  e.preventDefault();
 };
 kind.onchange=()=>{
  const previous=adjusted?r:null;
  r=createRack(m,origin?.drawing?origin.type:kind.value,+section.value);
  if(origin?.drawing)r={...origin,id:r.id,cat:r.cat,placed:true,manual:true,basis:origin.basis||origin.id};
  if(previous||origin)r.U=[...(previous||origin).U];
  r.c=previous?[...previous.c]:suggest(m,r,origin,reachable)||[...m.box.c];
  if(previous)paint();else recenter(1);
 };
 section.onchange=()=>{group=null;r.cat=+section.value;paint()};
 submit.onclick=()=>{
  if(!r||submit.disabled)return;
  try{
   const old=m.units.find(u=>u.id===r.id);
   if(unchanged(old)){
    if(noBetter&&unchanged(noBetter)){
     dialog.close();
     if(!$('shelf').open)inspect(old);
     return;
    }
    dialog.close();$('shelf').close();return;
   }
   const plan=group?.plan||adjustRack(m,r);
   if(old&&degraded(m,plan)&&!confirm(impact.textContent+'\n'+uiText.tradeoff))return;
   commit(plan,r.id);dialog.close();
  }catch(e){note.classList.add('warn');note.textContent=e.message}
 };
 new ResizeObserver(paint).observe(c);
 dialog.addEventListener('close',()=>{if(!dialog.open)m=r=origin=drag=map=checked=group=trial=problem=null});
 return (model,row,duplicate=false,correct=false,gap=null)=>{
  problem=gap;group=trial=null;
  m=model;origin=row;drag=pinch=checked=noBetter=null;adjusted=false;fingers.clear();
  const isMove=!!row&&!duplicate;
  $('position-title').textContent=isMove?uiText.moveRack:duplicate?uiText.copyRack:uiText.addRack;
  if(isMove&&row.type!=='counter')$('position-title').textContent+=' #'+rackNumber(m,row.id);
  const list=m.config.series==='classic'?Object.values(SHELVES):FIXTURES;
  kind.replaceChildren(...list.map(x=>new Option(x.name,x.id)));
  if(row?.drawing)kind.replaceChildren(new Option(drawnName(row),row.fixture||row.type));
  kind.value=row?(row.fixture||row.type):m.config.series==='classic'?'island':'real_center';
  section.value=String(row?.cat??m.units.find(t=>t.type!=='counter')?.cat??0);
  kind.disabled=isMove||!!row?.drawing;
  compare(m,row,problem);
  if(!dialog.open)dialog.showModal();
  if(isMove){
   r={...row};
   const span=Math.max(m.box.w,m.box.d);
   recenter(span>2.4*Math.min(m.box.w,m.box.d)&&(innerWidth>860||problem)?span/5.6:1);
  }
  else kind.onchange();
  if(correct&&isMove)$('suggest-rack').click();
  c.focus({preventScroll:true});
 };
}
