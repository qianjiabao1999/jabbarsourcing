import {drawPlan,fitView,planProjection} from './draw.js';
import {sectionCapacity,reducedPreview} from './clearance.js';
import {rackNumber,racksOf} from './rack-label.js';
import {uiText,format} from './uiText.js';
import {bounds,footprint} from './plan.js';

const $=id=>document.getElementById(id);
export function rowPreview(position,commit){
 const modal=$('row-trial'),button=$('try-fewer'),hint=$('section-hint');
 let preview=null,source=null;
 function show(id,model,highlight){
  const c=$(id),w=c.clientWidth,h=c.clientHeight;
  if(!modal.open||!w||!h)return;
  const g=c.getContext('2d');fitView(g,w,h);
  const {b,vector,paper}=planProjection(source);
  const extent=bounds([...preview.moved,...preview.removed].flatMap(footprint).map(paper));
  // 两图共用缩放、中心和原柜号，变更前不提前重新编号。
  const focus={zoom:Math.max(1,Math.min(w/(extent.w+3),h/(extent.d+3))/Math.max(.1,Math.min(w/b.w,h/b.d))),center:vector(extent.c)};
  const numbers=new Map(racksOf(source).map((r,i)=>[r.id,i+1]));
  drawPlan(g,model,w,h,{...focus,numbers,highlight:new Set(highlight.map(u=>u.id)),compact:true,route:false});
 }
 function paint(){
  if(!preview||!modal.open)return;
  show('rows-before',source,preview.removed);
  show('rows-after',preview.plan,preview.moved);
 }
 new ResizeObserver(paint).observe($('rows-before'));
 $('keep-rows').onclick=()=>{modal.close();position.close()};
 $('apply-fewer').onclick=()=>{
  if(!preview||!position.open||!modal.open)return;
  commit(preview.plan,preview.moved[0].id);modal.close();position.close();
 };
 position.addEventListener('close',()=>{if(!position.open){source=preview=null;modal.close()}});
 return (m,r,gap)=>{
  source=m;preview=null;hint.hidden=!gap||!r;button.hidden=true;
  if(hint.hidden)return;
  const tag=id=>{const n=rackNumber(m,id);return n?'#'+n:uiText.checkout};
  const ids=[gap.rack,gap.opposite].filter(Boolean).map(tag).join(' ↔ ');
  $('section-pair').textContent=ids+' · '+gap.d.toFixed(3)+' m · '+format(uiText.shiftSide,tag(r.id));
  const section=sectionCapacity(m,gap);
  $('section-limit').textContent=section?format(uiText.sectionNeed,section.width.toFixed(2),section.need.toFixed(2),
    (section.need-section.width).toFixed(2),section.count,section.limit.toFixed(3)):'';
  preview=reducedPreview(m,section,r);
  if(!preview)return;
  button.hidden=false;
  button.onclick=()=>{
   const list=items=>items.map(u=>rackNumber(m,u.id)).sort((a,b)=>a-b).map(n=>'#'+n).join(', ');
   $('row-changes').textContent=format(uiText.removeList,list(preview.removed),list(preview.moved));
   $('row-distances').textContent=uiText.sectionWidth+' '+gap.d.toFixed(3)+' → ≈ '+preview.local.toFixed(3)+' m · '+
    uiText.storeClearance+' '+gap.d.toFixed(3)+' → '+(preview.plan.facing?.d.toFixed(3)??'—')+' m';
   modal.showModal();paint();
  };
 };
}
