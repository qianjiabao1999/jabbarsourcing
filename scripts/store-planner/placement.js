import {uiText} from './uiText.js';
import {FIXTURES} from './fixtures.js';
import {SHELVES} from './models.js';
import {CATS,footprint,plus,minus,mul,perpendicular,dist,clamp} from './plan.js';
import {drawPlan,fitView,poly,tag} from './draw.js';
import {adjustRack,createRack,obstruction,canReachAll} from './arrange.js';

const $=id=>document.getElementById(id);
const orientation=r=>Math.atan2(r.U[1],r.U[0]);
function suggest(m,r,origin,reachable){
 // 优先推荐既不相撞又不封路的位置。限制大型门店的自动寻位耗时。
 let fallback,checked=0;
 function valid(p){
  if(checked>=6)return false;
  const candidate={...r,c:p};
  if(obstruction(m,candidate))return false;
  fallback??=p;checked++;
  return reachable(candidate);
 }
 if(origin){
  for(const dir of [1,-1]){
   const p=plus(origin.c,mul(origin.U,r.w*dir));
   if(valid(p))return p;
  }
 }
 // 优先在入口两侧或后场寻找空位，不把自动建议放进门洞。
 const b=m.box;
 for(const t of [.76,.27,.54,.86,.14,.39,.65]){
  for(const f of [.24,.76,.38,.62,.12,.88,.5]){
   const p=[b.x+b.w*f,b.z+b.d*t].map(x=>Math.round(x*100)/100);
   if(valid(p))return p;
  }
 }
 return fallback||[...b.c];
}

export function placementTool(commit){
 const dialog=$('position'),c=$('position-map'),g=c.getContext('2d');
 const kind=$('position-model'),section=$('position-cat'),submit=$('place-rack'),note=$('position-note');
 let m,r,origin,zoom,center,map,drag,checked;
 // 复用上次位置的可达性结果。移动、旋转都会替换坐标或方向数组。
 function reachable(row){
  if(checked?.c===row.c&&checked.U===row.U)return checked.ok;
  const others=m.units.filter(t=>t.id!==row.id);
  const ok=canReachAll(m,others.concat(row));
  checked={c:row.c,U:row.U,ok};
  return ok;
 }
 for(const [i,k] of CATS.entries())section.add(new Option(k.name,String(i)));

 function paint(){
  const w=c.clientWidth,h=c.clientHeight;
  if(!dialog.open||!w||!h||!r)return;
  // 拖动时仅做即时碰撞检测，松手、微调或旋转后再查完整通道。
  const error=obstruction(m,r)||(!drag&&!reachable(r)?uiText.noAccess:'');
  fitView(g,w,h);
  map=drawPlan(g,{...m,units:m.units.filter(x=>x.id!==r.id)},w,h,{zoom,center,route:false,compact:true});
  const color=error?'#ab3019':'#00695d';
  poly(g,footprint(r).map(map.to),color+'ac',color,2.5);
  const p=map.to(r.c),face=map.to(plus(r.c,mul(perpendicular(r.U),r.d/2)));
  poly(g,[p,face],null,'#ffffff',2,false);
  tag(g,...face,5,color,'#fff',2);
  submit.disabled=!!error||!!drag;note.textContent=error||uiText.placeHint;
  note.classList.toggle('warn',!!error);
  $('position-minus').disabled=zoom===1;$('position-plus').disabled=zoom>=12;
  const angle=(Math.round(orientation(r)*180/Math.PI)+360)%360;
  $('position-values').value='X '+(r.c[0]-m.box.x).toFixed(2)+' m  ·  Y '+(r.c[1]-m.box.z).toFixed(2)+' m  ·  '+angle+'°';
 }
 function recenter(scale){
  zoom=clamp(scale,1,12);center=zoom===1?m.box.c:r.c;paint();
 }
 function move(p){
  const {x,z,w,d}=m.box;
  r.c=[clamp(p[0],x,x+w),clamp(p[1],z,z+d)];
  if(zoom>1&&!drag)center=r.c;
  paint();
 }
 function nudge(delta){move(plus(r.c,mul(delta,+$('move-step').value)))}
 for(const b of dialog.querySelectorAll('[data-nudge]'))b.onclick=()=>nudge(b.dataset.nudge.split(',').map(Number));
 $('position-reset').onclick=()=>recenter(1);
 $('position-plus').onclick=()=>recenter(zoom*1.6);
 $('position-minus').onclick=()=>recenter(zoom/1.6);
 $('rotate-rack').onclick=()=>{r.U=perpendicular(r.U);r.angle=orientation(r);paint()};
 function local(e){
  const rect=c.getBoundingClientRect();
  return map.from([e.clientX-rect.left,e.clientY-rect.top]);
 }
 function point(e){
  const p=minus(local(e),drag.offset);
  move(p.map(n=>Math.round(n*100)/100));
 }
 c.onpointerdown=e=>{
  if(drag||e.button!==0||!map)return;
  const p=local(e);
  drag={id:e.pointerId,offset:dist(p,r.c)*map.s<13?minus(p,r.c):[0,0]};
  c.setPointerCapture(e.pointerId);point(e);
 };
 c.onpointermove=e=>{if(e.pointerId===drag?.id)point(e)};
 c.onpointercancel=c.onlostpointercapture=c.onpointerup=e=>{
  if(e.pointerId===drag?.id){drag=null;paint()}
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
  r=createRack(m,kind.value,+section.value);
  if(origin)r.U=[...origin.U];
  r.c=suggest(m,r,origin,reachable);recenter(1);
 };
 section.onchange=()=>{r.cat=+section.value;paint()};
 submit.onclick=()=>{
  if(!r||submit.disabled)return;
  try{
   commit(adjustRack(m,r),r.id);dialog.close();
  }catch(e){note.classList.add('warn');note.textContent=e.message}
 };
 new ResizeObserver(paint).observe(c);
 dialog.addEventListener('close',()=>{if(!dialog.open)m=r=origin=drag=map=checked=null});
 return (model,row,duplicate=false)=>{
  m=model;origin=row;drag=checked=null;
  const isMove=!!row&&!duplicate;
  $('position-title').textContent=isMove?uiText.moveRack:duplicate?uiText.copyRack:uiText.addRack;
  const list=m.config.series==='classic'?Object.values(SHELVES):FIXTURES;
  kind.replaceChildren(...list.map(x=>new Option(x.name,x.id)));
  kind.value=row?(row.fixture||row.type):m.config.series==='classic'?'island':'real_center';
  section.value=String(row?.cat??m.units.find(t=>t.type!=='counter')?.cat??0);
  kind.disabled=isMove;
  if(!dialog.open)dialog.showModal();
  if(isMove){r={...row};recenter(1)}
  else kind.onchange();
  c.focus({preventScroll:true});
 };
}
