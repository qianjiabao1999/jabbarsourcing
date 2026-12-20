import {uiText,format} from './uiText.js';
import {plus,minus,mul,mix,dist,clamp,nearest,validate,defaultDoor,site,rectOf,edges} from './plan.js';
import {trace} from './scan.js';
import {fitView,inkPlan} from './draw.js';

export const $=id=>document.getElementById(id);
export const areaError=uiText.areaHelp;
export function readArea(s){
 const v=String(s).trim().normalize('NFKC').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replace(/[,٫]/g,'.');
 return /^\d{1,4}(?:\.\d{1,2})?$/.test(v)&&+v>=8&&+v<=1500?+v:NaN;
}
export function thumbnail(c,src,area){
 const w=c.width,h=c.height,g=c.getContext('2d');
 g.fillStyle='#fff';g.fillRect(0,0,w,h);
 const factor=Math.min((w-8)/src.image.width,(h-8)/src.image.height);
 const to=([x,y])=>[w/2+(x-src.image.width/2)*factor,h/2+(y-src.image.height/2)*factor];
 inkPlan(g,src,{to,factor,area},false);
}
const copy=({outline,blocks,door,confident,found})=>structuredClone({outline,blocks,door,confident,found});
export function editor(commit){
 const dlg=$('edit'),c=$('map'),g=c.getContext('2d'),area=$('target');
 let draft,zoom=1,mode,pan,transform,redrawing,box,invalid,action;
 const changes=[],touches=new Map();
 const read=()=>readArea(area.value);
 const error=msg=>{$('edit-msg').textContent=msg||''};
 function save(){changes.push({shape:copy(draft),redrawing});if(changes.length>100)changes.shift()}

 function check(show=false){
  const value=read(),P=draft.outline;
  invalid='';$('extent').textContent='';
  area.setAttribute('aria-invalid',String(!value&&(show||!!area.value)));
  if(!value)invalid=areaError;
  else if(validate(P))invalid=validate(P);
  else if(box)invalid=uiText.needCorner;
  else try{
   const r=site(draft,{area:value});
   $('extent').textContent=format(uiText.extent,r.box.w.toFixed(2),r.box.d.toFixed(2),r.door.width.toFixed(2));
  }catch(e){invalid=e.message}
  error(show||area.value&&(P.length>=3||!value)?invalid:'');
 }
 function paint(){
  const w=c.clientWidth,h=c.clientHeight;if(!dlg.open||!w||!h||!draft)return;
  const {width,height}=draft.image;
  const factor=zoom*Math.min((w-18)/width,(h-18)/height);
  const at=plus([w/2,h/2],pan),center=[width/2,height/2];
  const to=p=>plus(at,mul(minus(p,center),factor));
  const from=p=>plus(center,mul(minus(p,at),1/factor));
  transform={to,from,factor};
  fitView(g,w,h);
  inkPlan(g,draft,{to,factor,mode,area:read()||120,box},true);
  $('clear-blocks').disabled=!draft.blocks.length;
  $('undo').disabled=!changes.length&&!box;
  $('blue-plus').disabled=zoom>=9;$('blue-minus').disabled=zoom<=1;
 }
 function refresh(){
  const P=draft.outline;
  if(redrawing&&P.length>=3&&!validate(P))draft.door=defaultDoor(P);
  else if(P.length<3)draft.door=null;
  $('tips').textContent=mode==='door'?uiText.pickDoor:
   mode==='block'?uiText.markBlocks:
   redrawing?uiText.traceOutline:
   uiText.editCorners;
  $('undo').title=box?uiText.cancelBlock:uiText.undoEdit;
  $('redraw').textContent=redrawing&&P.length>=3?uiText.closeOutline:uiText.redraw;
  dlg.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  paint();check();
 }
 function setMode(m){
  if(m!=='edge'&&validate(draft.outline)){error(validate(draft.outline));return}
  mode=m;box=null;
  if(m!=='edge')redrawing=false;
  refresh();
 }
 function undo(){
  if(box)box=null;
  else if(changes.length){
   const prev=changes.pop();
   Object.assign(draft,prev.shape);redrawing=prev.redrawing;
   if(redrawing||draft.outline.length<3)mode='edge';
  }
  refresh();
 }
 $('undo').onclick=undo;
 $('redraw').onclick=()=>{
  if(redrawing&&draft.outline.length>=3){
   if(validate(draft.outline))return error(validate(draft.outline));
   redrawing=false;setMode('door');return;
  }
  save();draft.outline=[];redrawing=true;setMode('edge');
 };
 $('clear-blocks').onclick=()=>{save();draft.blocks=[];box=null;refresh()};
 function scanInfo(first=false){
  const msg=draft.pages?format(uiText.pdfPage,draft.pages)+' ':'';
  $('scan-status').textContent=msg+(first&&draft.isSample?uiText.moveCorners:first&&draft.saved?uiText.restoredOutline:
   !draft.outline.length?uiText.unclear:
   (draft.confident?uiText.traced:uiText.estimated)+' '+format(uiText.checkMarks,draft.found?uiText.foundDoor:uiText.guessedDoor,draft.blocks.length));
 }
 $('auto').onclick=()=>{
  save();Object.assign(draft,trace(draft.image,read()||120));redrawing=!draft.outline.length;setMode('edge');scanInfo();
 };
 $('modes').querySelectorAll('button').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
 function home(){pan=[0,0];zoom=1;paint()}
 function zoomAt(f,p=[c.clientWidth/2,c.clientHeight/2],prior=p){
  const value=clamp(zoom*f,1,9),center=[c.clientWidth/2,c.clientHeight/2];
  pan=minus(minus(p,center),mul(minus(minus(prior,center),pan),value/zoom));
  zoom=value;
  pan=pan.map((v,i)=>clamp(v,-center[i]*(zoom-1),center[i]*(zoom-1)));
  paint();
 }
 const pt=e=>{const b=c.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
 $('blue-plus').onclick=()=>zoomAt(1.32);
 $('blue-minus').onclick=()=>zoomAt(1/1.32);
 $('blue-reset').onclick=home;
 c.addEventListener('wheel',e=>{if(!e.ctrlKey){e.preventDefault();zoomAt(Math.exp(-clamp(e.deltaY,-200,200)*.002),pt(e))}},{passive:false});

 function point(p){return transform.from(p).map((v,i)=>clamp(v,0,i?draft.image.height:draft.image.width))}
 c.onpointerdown=e=>{
  if(e.button!==0)return;
  const p=pt(e);touches.set(e.pointerId,p);c.setPointerCapture(e.pointerId);
  if(touches.size>1){
   if(action?.block)box=null;
   if(action?.changed)undo();
   action=null;paint();return;
  }
  const index=mode==='edge'?draft.outline.findIndex(q=>dist(transform.to(q),p)<(e.pointerType==='touch'?17:12)):-1;
  action={p,index,block:mode==='block'&&!box};
 };
 c.onpointermove=e=>{
  if(!touches.has(e.pointerId))return;
  const before=[...touches.values()];
  const p=pt(e),last=touches.get(e.pointerId);
  touches.set(e.pointerId,p);
  if(touches.size===2){
   const after=[...touches.values()];
   zoomAt(Math.max(1,dist(...after))/Math.max(1,dist(...before)),mix(...after,.5),mix(...before,.5));
   return;
  }
  if(!action||touches.size>1)return;
  if(!action.drag&&dist(action.p,p)<4)return;
  action.drag=true;
  if(action.index>=0){
   if(!action.changed){save();action.changed=true}
   draft.outline[action.index]=point(p);refresh();
  }else if(action.block){box=[point(action.p),point(p)];paint()}
  else zoomAt(1,p,last);
 };
 function addBox(a,b){
  const r=rectOf([...a,...b]);
  if(r.w*transform.factor<3||r.d*transform.factor<3){box=null;refresh();error(uiText.invalidBlock);return}
  if(draft.blocks.length>=64){box=null;refresh();error(uiText.tooManyBlocks);return}
  save();draft.blocks.push([...a,...b]);box=null;refresh();
 }
 function tap(p,i){
  const v=point(p),P=draft.outline;
  if(mode==='door'){
   const {edge,t,d}=nearest(P,v);
   if(d*transform.factor>36)return error(uiText.touchWall);
   save();draft.door={edge,t};refresh();return;
  }
  if(mode==='block'){
   if(box)return addBox(box[0],v);
   const j=draft.blocks.findIndex(b=>dist(transform.to(rectOf(b).c),p)<17);
   if(j!==-1){save();draft.blocks.splice(j,1)}else box=[v];
   refresh();return;
  }
  if(redrawing&&P.length>=3&&i===0){$('redraw').click();return}
  if(i>=0)return;
  if(P.length>=64)return error(uiText.tooManyCorners);
  if(redrawing){save();P.push(v);refresh();return}
  const near=nearest(P,v);
  if(near.d*transform.factor>13)return;
  save();
  const [a,b]=edges(P)[draft.door.edge],old=mix(a,b,draft.door.t);
  P.splice(near.edge+1,0,near.point);
  const {edge,t}=nearest(P,old);
  draft.door={edge,t};refresh();
 }

 c.onpointerup=e=>{
  if(!touches.delete(e.pointerId)||!action)return;
  const a=action;action=null;
  if(!a.drag)tap(pt(e),a.index);
  else if(a.block)addBox(point(a.p),point(pt(e)));
  else refresh();
 };
 c.onpointercancel=c.onlostpointercapture=e=>{
  if(!touches.delete(e.pointerId))return;
  if(action?.block)box=null;
  if(action?.changed)undo();action=null;paint();
 };
 area.oninput=()=>{paint();check()};
 dlg.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()==='z'&&(e.ctrlKey||e.metaKey)&&e.target!==area){e.preventDefault();undo()}
  if(e.key==='Enter'&&e.target===area){e.preventDefault();$('apply').click()}
 });
 $('apply').onclick=()=>{
  check(true);
  if(invalid){if(!read())area.focus();return}
  try{
   commit({...draft,...copy(draft)},{area:read(),theme:+$('edit-theme').value});
   dlg.close();
  }catch(e){error(e.message)}
 };
 new ResizeObserver(()=>paint()).observe(c);
 dlg.addEventListener('close',()=>{if(!dlg.open){draft=null;touches.clear();changes.length=0;g.clearRect(0,0,c.width,c.height)}});
 return (src,opts={})=>{
  draft={...src,...copy(src)};action=null;box=null;
  touches.clear();changes.length=0;pan=[0,0];zoom=1;
  $('origin-label').textContent=src.name;
  area.value=opts.area??'';$('edit-theme').value=String(opts.theme??0);
  redrawing=!draft.outline.length;mode='edge';scanInfo(true);
  dlg.showModal();dlg.scrollTop=0;refresh();
 };
}
