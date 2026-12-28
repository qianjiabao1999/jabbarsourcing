import {uiText,format} from './uiText.js';
import {racksOf,rackQuery,rackIndex} from './rack-label.js';
import {rackDistance} from './plan-view.js';
import {drawPlan,fitView} from './draw.js';
import {CATS} from './plan.js';
import {base} from './models.js';
import {drawnName} from './drawn-layout.js';

// 键盘浏览不切换镜头，也不让浏览器把整个预览滚出视口。
export function revealSpot(button){
 const rail=button?.parentElement;
 if(!rail||rail.hidden||!rail.clientWidth)return;
 const b=button.getBoundingClientRect(),r=rail.getBoundingClientRect();
 if(b.left<r.left-1||b.right>r.right+1)rail.scrollLeft+=(b.left+b.right-r.left-r.right)/2;
}

// 小地图与备货清单共用柜号、几何边界、原图坐标和投影，不重排柜位。
export function navigation(get,jump){
 const $=id=>document.getElementById(id);
 const dlg=$('navigator'),search=$('jump-number'),canvas=$('jump-canvas'),g=canvas.getContext('2d');
 const plan=$('jump-plan'),orbit=$('jump-orbit'),zones=$('jump-zones');
 const spots=$('spots'),more=$('spots-next'),toggle=$('walk-toggle');
 const recent=new WeakMap(),previous=$('jump-recent');
 let current,rows,projection,target;
 function paint(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!dlg.open||!w||!h)return;
  fitView(g,w,h);
  projection=drawPlan(g,current.model,w,h,{compact:true,route:false,overview:true,selection:target?.id});
  const {to}=projection;
  g.save();g.lineJoin='round';
  if(current.position){
   const {eye:[x,z],yaw}=current.position;
   const [a,b]=to([x,z]),[c,d]=to([x+Math.sin(yaw),z-Math.cos(yaw)]);
   g.save();g.translate(a,b);g.rotate(Math.atan2(d-b,c-a));
   g.beginPath();g.moveTo(13,0);g.lineTo(-8,-8);g.lineTo(-5,0);g.lineTo(-8,8);g.closePath();
   g.lineWidth=3;g.strokeStyle='white';g.stroke();g.fillStyle='#154fc2';g.fill();g.restore();
  }
  if(target){
   const [x,y]=to(target.c);
   g.beginPath();g.arc(x,y,10,0,2*Math.PI);
   g.lineWidth=6;g.strokeStyle='white';g.stroke();
   g.lineWidth=3;g.strokeStyle='#ab380a';g.stroke();
  }
  g.restore();
 }
 function update(){
  const q=rackQuery(search.value),i=rackIndex(q);
  target=rows[i];
  const last=recent.get(current.model);
  previous.hidden=!last||target===last;
  if(!previous.hidden)previous.querySelector('bdi').textContent='#'+(rows.indexOf(last)+1);
  const invalid=!!q&&!target;
  search.setAttribute('aria-invalid',String(invalid));
  $('jump-name').textContent=target?['#'+(i+1),base(target.fixture)?.name||
   (target.drawing?drawnName(target):base(target.exhibit||target.type)?.name),CATS[target.cat].name].filter(Boolean).join(' · '):
   invalid?format(uiText.invalidRack,rows.length):'';
  plan.disabled=orbit.disabled=!target;
  paint();
 }
 function go(key,index){
  if(key!=='inside'&&!target)return;
  if(key!=='inside')recent.set(current.model,target);
  dlg.close();jump(key,key==='inside'?index:target,target);
 }
 previous.onclick=()=>{
  const index=rows.indexOf(recent.get(current.model));
  if(index<0)return;
  search.value=String(index+1);
  update();search.focus({preventScroll:true});
 };
 search.oninput=update;
 search.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();go('plan')}};
 plan.onclick=()=>go('plan');orbit.onclick=()=>go('orbit');
 canvas.onclick=e=>{
  if(!projection)return;
  const p=projection.from([e.offsetX,e.offsetY]);
  let best=15,index=-1;
  rows.forEach((r,i)=>{
   const d=rackDistance(r,p,projection.s);
   if(d<best){best=d;index=i}
  });
  if(index>=0){search.value=String(index+1);update()}
 };
 new ResizeObserver(paint).observe(canvas);
 $('jump-open').onclick=()=>{
  current=get();
  const {model,position,flatOnly,spot}=current;
  rows=racksOf(model);zones.replaceChildren();
  if(!flatOnly)model.tour.spots.forEach(({name,key},i)=>{
   const b=document.createElement('button');b.textContent=name;b.className='bare';
   b.style.setProperty('--zone-color',CATS[key]?.color||'#384860');
   if(spot===i)b.setAttribute('aria-current','location');
   b.onclick=()=>go('inside',i);zones.append(b);
  });
  zones.parentElement.hidden=!zones.children.length;
  $('jump-here').hidden=!position;
  orbit.hidden=flatOnly;
  $('jump-range').textContent=rows.length?'1–'+rows.length:'';
  search.parentElement.hidden=!rows.length;
  // 打开时只标示当前柜位，不把上一次搜索误作当前位置。
  const active=rows.indexOf(current.focused);
  search.value=active>=0?String(active+1):'';
  dlg.showModal();dlg.scrollTop=0;update();
 };
 dlg.addEventListener('close',()=>{
  if(!dlg.open){current=rows=projection=target=null;zones.replaceChildren()}
 });
 // 回到开头的按钮同时保证触控板、键盘、RTL 都能使用同一条路径。
 function position(){
  if(spots.hidden||!spots.clientWidth){more.hidden=true;return}
  const rtl=getComputedStyle(spots).direction==='rtl';
  const over=spots.scrollWidth-spots.clientWidth;
  more.hidden=over<=(more.hidden?1:more.offsetWidth+1);
  const end=over-Math.abs(spots.scrollLeft)<=2;
  more.dataset.end=String(end);
  more.firstElementChild.style.transform=end!==rtl?'rotate(180deg)':'';
 }
 spots.addEventListener('focusin',e=>revealSpot(e.target));
 new ResizeObserver(()=>{
  position();
  revealSpot(spots.querySelector('button:focus-visible')||spots.querySelector('button[aria-pressed=true]'));
 }).observe(spots);
 spots.addEventListener('scroll',position,{passive:true});
 more.onclick=()=>{
  if(more.dataset.end==='true')spots.scrollLeft=0;
  else spots.scrollBy({left:(getComputedStyle(spots).direction==='rtl'?-1:1)*Math.max(44,small.matches?spots.clientWidth+4:spots.clientWidth*.8)});
 };
 const pad=$('walk'),small=matchMedia('(max-width:860px), (max-height:540px)');
 let idle,using=false;
 function keys(on){
  toggle.setAttribute('aria-expanded',String(on));pad.hidden=!on;
  schedule();
 }
 function schedule(){
  clearTimeout(idle);
  if(!small.matches||pad.hidden||using)return;
  idle=setTimeout(()=>{
   if(!using&&!pad.querySelector(':focus-visible')&&small.matches&&!pad.hidden)keys(false);
  },4600);
 }
 pad.addEventListener('pointerdown',()=>{using=true;clearTimeout(idle)});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(event,()=>{using=false;schedule()});
 pad.addEventListener('focusout',schedule);
 small.addEventListener('change',schedule);
 toggle.onclick=()=>keys(toggle.getAttribute('aria-expanded')!=='true');
 return inside=>{
  toggle.hidden=spots.hidden=!inside;
  $('walk').hidden=!inside||toggle.getAttribute('aria-expanded')==='false';
  using=false;schedule();
  if(!inside)more.hidden=true;else requestAnimationFrame(position);
 };
}
