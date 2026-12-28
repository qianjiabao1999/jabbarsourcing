import {isRound,drawnName} from './drawn-layout.js';
import {rackNumber} from './rack-label.js';
import {CATS,dist,plus,minus,mul,clamp,mix,footprint,nearest,touches} from './plan.js';
import {fixtures} from './fixtures.js';
import {uiText} from './uiText.js';
import {base} from './models.js';

// 两张平面图都按实际柜体边界测量点选距离，而非标签中心或轴对齐的包围框。
export function rackDistance(r,point,scale){
 if(isRound(r))return Math.max(0,dist(point,r.c)-r.w/2)*scale;
 return touches(point,r)?0:nearest(footprint(r),point).d*scale;
}

// 视口变换只作用于预览，选架和缩放都通过同一逆变换回到米制坐标。
export function planView(canvas,getMap,getModel,paint,inspect,clearIssue=()=>{}){
 const $=id=>document.getElementById(id);
 const tip=$('rack-hover');
 const initialTitle=canvas.getAttribute('aria-label');
 const view={pan:[0,0],zoom:1,mark:false,selection:null};
 const {adjust,center}=planGestures(canvas,view,paint,pick,hover,()=>tip.hidden=true,()=>zoomLimit(getModel()));
 function hover(p){
  const hit=near(p,5)[0];tip.hidden=!hit;
  if(hit){
   tip.textContent=title(hit.r);
   tip.style.left=clamp(p[0]+12,4,canvas.clientWidth-tip.offsetWidth-4)+'px';
   tip.style.top=Math.max(3,p[1]-tip.offsetHeight-12)+'px';
  }
 }
 function reset(draw=true){
  clearIssue();
  Object.assign(view,{zoom:1,pan:[0,0],mark:false,selection:null});
  canvas.setAttribute('aria-label',initialTitle||uiText.plan);
  tip.hidden=true;canvas.classList.remove('magnified');
  if(draw)paint();
 }
 function locate(key='closest',id){
  const gap=getModel()[key];if(!gap)return;
  reset();view.mark=key;view.selection=id||gap.rack;
  adjust(center(),Math.max(2.8,44/getMap().s),getMap().to(mix(gap.p,gap.point,.5)));
 }
 function focusRack(r){
  reset();view.selection=r.id;
  adjust(center(),Math.max(3,54/getMap().s),getMap().to(r.c));
  canvas.setAttribute('aria-label',title(r));
 }
 function resume(rack,zoom,offset,mark=false){
  reset();
  const c=center(),scale=getMap()?.s;
  if(!scale)return;
  if(rack){
   view.selection=rack.id;view.mark=mark;
   canvas.setAttribute('aria-label',title(rack));
  }
  adjust(c,zoom,minus(c,mul(offset,scale/zoom)));
 }
 const title=r=>r.type==='counter'?uiText.checkout:[
  '#'+rackNumber(getModel(),r.id),r.drawing?drawnName(r):r.fixture?fixtures[r.fixture].name:base(r.exhibit||r.type).name,CATS[r.cat].name
 ].join(' · ');
 function near(p,limit){
  const m=getMap();if(!m)return [];
  const v=m.from(p);
  return getModel().units.map(r=>({r,d:rackDistance(r,v,m.s)}))
    .filter(t=>t.d<=limit).sort((a,b)=>a.d-b.d);
 }
 function choose(r){
  if(!r)return;
  if(view.selection!==r.id){view.mark=false;clearIssue()}
  view.selection=r.id;tip.hidden=true;canvas.setAttribute('aria-label',title(r));paint();inspect(r);
 }
 function pick(p,touch){
  const hits=near(p,touch?15:9);
  if(!hits.length){clearIssue();view.mark=false;view.selection=null;canvas.setAttribute('aria-label',initialTitle);paint();return}
  const close=hits.filter(h=>h.d<hits[0].d+3);
  if(hits[0].d<.01||close.length===1)return choose(hits[0].r);
  const dlg=$('rack-choices'),list=$('rack-candidates');list.replaceChildren();
  for(const {r} of close){
   const b=document.createElement('button');b.className='bare';
   b.textContent=title(r);
   b.onfocus=b.onpointerenter=()=>{if(view.selection!==r.id){clearIssue();view.mark=false}view.selection=r.id;paint()};
   b.onclick=()=>{dlg.close();choose(r)};list.append(b);
  }
  dlg.showModal();
 }
 canvas.onkeydown=e=>{
  if(e.key==='+'||e.key==='=')adjust(center(),1.5);
  else if(e.key==='-')adjust(center(),1/1.5);
  else if(e.key==='0')reset();
  else if(e.key==='Enter'&&view.selection)choose(getModel().units.find(r=>r.id===view.selection));
  else if(e.key.startsWith('Arrow')){
   clearIssue();view.mark=false;
   const a=getModel().units;if(!a.length)return;
   const i=a.findIndex(r=>r.id===view.selection),step=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
   const r=a[((i<0&&step<0?0:i)+step+a.length)%a.length];view.selection=r.id;
   adjust(center(),1,getMap().to(r.c));canvas.setAttribute('aria-label',title(r));
  }else return;
  e.preventDefault();
 };
 return {view,reset,locate,focusRack,resume,zoom:factor=>adjust(center(),factor)};
}

// 两张平面图共用触点、双指缩放和滚轮逻辑，不共用缩放与选中状态。
export function zoomLimit(model){
 const {w,d}=model.box;
 return clamp(Math.max(w,d)*.48,10,60);
}
export function planGestures(canvas,view,paint,pick,hover=()=>{},hide=()=>{},limit=()=>10){
 const pointers=new Map();
 const center=()=>[canvas.clientWidth/2,canvas.clientHeight/2];
 let down=null,drag=false;
 const local=e=>{const b=canvas.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
 function adjust(focus=center(),ratio=1,prior=focus){
  const next=clamp(view.zoom*ratio,1,limit()),c=center();
  view.pan=minus(minus(focus,c),mul(minus(minus(prior,c),view.pan),next/view.zoom))
    .map((v,i)=>clamp(v,-c[i]*(next-1),c[i]*(next-1)));
  hide();view.zoom=next;canvas.classList.toggle('magnified',next>1);paint();
 }
 // 原始比例保留页面纵向滚动。双指缩放和放大后的拖动仍由视图接管。
 const pinch=e=>{if(e.touches.length===2&&e.cancelable)e.preventDefault()};
 for(const event of ['touchstart','touchmove'])canvas.addEventListener(event,pinch,{passive:false});
 canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  const p=local(e);canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,p);
  if(pointers.size===1){down=p;drag=false}else drag=true;
 };
 canvas.onpointermove=e=>{
  const p=local(e);
  if(!pointers.has(e.pointerId)){
   if(e.pointerType==='mouse'&&!pointers.size)hover(p);
   return;
  }
  const prev=pointers.get(e.pointerId),before=[...pointers.values()];
  pointers.set(e.pointerId,p);
  if(pointers.size===2){
   const after=[...pointers.values()];
   adjust(mix(...after,.5),Math.max(1,dist(...after))/Math.max(1,dist(...before)),mix(...before,.5));
  }else if(pointers.size===1&&down&&(drag||dist(p,down)>5)){
   drag=true;if(view.zoom>1)adjust(p,1,prev);
  }
 };
 canvas.onpointerleave=hide;
 canvas.onpointerup=e=>{
  if(!pointers.delete(e.pointerId))return;
  if(!pointers.size&&!drag&&down&&dist(local(e),down)<7)pick(local(e),e.pointerType!=='mouse');
  if(!pointers.size)down=null;
 };
 canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(pointers.delete(e.pointerId)){drag=true;down=null}};
 canvas.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey)return;
  e.preventDefault();adjust(local(e),Math.exp(-clamp(e.deltaY,-200,200)*.002));
 },{passive:false});

 return {adjust,center};
}
