import {uiText,format} from './uiText.js';
import {plus,minus,mul,mix,dist,clamp,nearest,validate,defaultDoor,site,doorInfo,openingLine,rectOf,edges,bounds,footprint,remapDoors,mergeStraight} from './plan.js';
import {partSource} from './input.js';
import {trace} from './scan.js';
import {fitView,inkPlan} from './draw.js';
import {showLayouts} from './layout-compare.js';
import {areaRoles,layout,referenceLabel,outlineKey,signed} from './plan.js';
import {confirmedMarks} from './drawn-layout.js';
import {positionReview} from './position-review.js';
import {matchingModels} from './fixtures.js';

export const $=id=>document.getElementById(id);
export const areaError=uiText.areaHelp;
function measurement(s,min,max){
 const v=String(s).trim().normalize('NFKC').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replace(/[,٫]/g,'.');
 return /^\d{1,4}(?:\.\d{1,2})?$/.test(v)&&+v>=min&&+v<=max?+v:NaN;
}
import {readArea,MAX_AREA} from './limits.js';
export {readArea};
export function scaleText(before,after){
 const dimensions=m=>m.extent.map(n=>n.toFixed(2)).join(' × ')+' m';
 return [before.boundary!==after.boundary&&uiText.boundaryEdited,
  before.extent&&after.extent&&dimensions(before)+' → '+dimensions(after),
  format(uiText.scaleRisk,before.area,after.area,before.review.bad.size,after.review.bad.size)].filter(Boolean).join(' · ');
}
// 从原始图纸坐标到画布一次映射。重开方案的示意底图有自己的像素比例。
function viewport(src,w,h,margin,zoom=1,pan=[0,0]){
 const {width,height}=src.image,{scale,origin}=src.paper||{scale:1,origin:[0,0]};
 const factor=zoom*Math.min((w-margin)/width,(h-margin)/height)*scale;
 const at=plus([w/2,h/2],pan),center=plus(origin,mul([width,height],.5/scale));
 const to=p=>plus(at,mul(minus(p,center),factor));
 const from=p=>plus(center,mul(minus(p,at),1/factor));
 return {to,from,factor,origin,limit:plus(origin,mul([width,height],1/scale))};
}
export function thumbnail(c,src,area){
 const w=c.width,h=c.height,g=c.getContext('2d');
 g.fillStyle='#fff';g.fillRect(0,0,w,h);
 inkPlan(g,src,{...viewport(src,w,h,8),area},false);
}
const copy=({outline,blocks,door,confident,found,skipped,ambiguous,initialBlocks,isSample,saved,review={},windows=[]})=>
 structuredClone({outline,blocks,door,confident,found,skipped,ambiguous,initialBlocks,isSample,saved,review,windows});
export function editor(commit,preview){
 const dlg=$('edit'),c=$('map'),g=c.getContext('2d'),area=$('target');
 let draft,zoom=1,mode,pan,transform,redrawing,box,invalid,action,blocked,sections,baseTheme;
 const changes=[],future=[],touches=new Map(),pick=$('entry-pick'),width=$('door-width'),verified=$('verify-trace');
 let selected=0,clash=null;
 const opening=()=>selected===0?draft.door:draft.door?.extra?.[selected-1];
 const guide=()=>draft.blocks.find(b=>draft.review.guides?.some(line=>line.every((x,i)=>b[i]===x)));
 const zones=new Map(),sales=$('sales-area'),role=$('zone-role');
 let base,scaleTimer,startKey;
 const zoneKey=()=>JSON.stringify([draft.outline,draft.blocks,draft.door,draft.windows,draft.role,draft.cad.original,draft.cad.fit,draft.cad.tillMode,draft.cad.entryWidth,draft.cad.clearHeight,!!draft.cad.include,draft.cad.selected,area.value,sales.value,$('edit-theme').value,redrawing]);
 function rememberZone(){
  const id=draft.cad.active;
  zones.set(id,{draft,value:area.value,redrawing,theme:$('edit-theme').value,sales:sales.value,base,startKey,dirty:zoneKey()!==startKey});
 }
 function zoneStatus(){
  if(!draft.cad)return;
  const id=draft.cad.active,others=[];
  for(const [i,b] of [...$('zone-thumbs').children].entries()){
   const dirty=i===id?startKey!=null&&zoneKey()!==startKey:zones.get(i)?.dirty;
   const label=b.querySelector('small');
   label.textContent=dirty?uiText.zonePending:sections?.has(i)||i===id&&base?uiText.zoneApplied:'';
   label.classList.toggle('warn',!!dirty);
   if(dirty&&i!==id)others.push(i+1);
  }
  $('pending-zone-note').hidden=!others.length;
  $('pending-zone-note').textContent=others.length?format(uiText.pendingZones,others.join(', ')):'';
 }
 $('edit-theme').addEventListener('change',zoneStatus);
 function previewScale(){
  clearTimeout(scaleTimer);
  const risk=$('scale-risk'),a=read(),part=draft.cad?.parts[draft.cad.active];
  const retain=$('retain-scale');
  risk.hidden=retain.hidden=true;
  $('original-area').hidden=!part||a===part.area;
  if(!part||redrawing||validate(draft.outline))return;
  const start=base?.drawn?base.area:part.area,key=outlineKey(draft.outline);
  const scaled=Math.round(part.area*Math.abs(signed(draft.outline)/signed(part.outline))*100)/100;
  if(key!==outlineKey(part.outline)&&scaled!==a&&scaled>=8&&scaled<=MAX_AREA){
   retain.hidden=false;retain.textContent=format(uiText.keepScale,scaled);
   retain.onclick=()=>{area.value=String(scaled);area.oninput()};
  }
  if(!draft.cad.original||!a||a===start&&key===(base?.drawn?base.boundary:outlineKey(part.outline))&&retain.hidden)return;
  scaleTimer=setTimeout(()=>{
   if(!draft?.cad?.original||!dlg.open)return;
   try{
    const src={...draft,sales:undefined};
    const before=base?.drawn?base:layout({...src,...part,windows:[]},{area:start});
    risk.textContent=scaleText(before,layout(src,{area:a}))+(!retain.hidden?' '+uiText.keepArea:'');
    risk.hidden=false;
   }catch{/* 完整的轮廓或门窗错误由 check 提示。 */}
  },180);
 }
 $('original-area').onclick=()=>{area.value=String(draft.cad.parts[draft.cad.active].area);area.oninput()};
 sales.oninput=()=>{verified.checked=false;check()};
 role.onchange=()=>{draft.role=role.value;verified.checked=false;zonePreviews();check()};
 function zonePreviews(){
  const cad=draft.cad,picker=$('cad-part'),list=$('zone-thumbs');
  const sum=+cad.parts.reduce((n,p)=>n+p.area,(cad.excluded||[]).reduce((s,v)=>s+v,0)).toFixed(2);
  const delta=cad.references?.length===1?+Math.abs(sum-cad.references[0]).toFixed(2):0;
  $('sheet-area').textContent=[referenceLabel(cad),(cad.parts.length>1||!!cad.excluded?.length)&&format(uiText.zoneTotal,sum,cad.parts[cad.active].area),
   delta>0&&format(uiText.zoneDelta,delta)].filter(Boolean).join(' · ');
  $('sheet-area').hidden=!$('sheet-area').textContent;
  picker.replaceChildren();list.replaceChildren();
  list.hidden=cad.parts.length===1;
  picker.disabled=list.hidden&&!cad.excluded?.length;
  cad.parts.forEach((part,i)=>{
   const active=i===cad.active,item=active?draft:zones.get(i)?.draft||sections?.get(i)?.source;
   const key=item?.role??part.role,title=uiText[key]?(i+1)+' · '+uiText[key]:format(uiText.cadSection,i+1,cad.parts.length);
   picker.add(new Option(title,i));
   if(list.hidden)return;
   const b=document.createElement('button'),thumb=document.createElement('canvas');
   b.type='button';b.setAttribute('aria-pressed',String(active));
   thumb.width=180;thumb.height=90;thumb.setAttribute('aria-hidden','true');
   const ctx=thumb.getContext('2d'),[,,w,h]=part.rect,k=Math.min(170/w,80/h);
   ctx.translate(90-w*k/2,45-h*k/2);ctx.scale(k,k);
   ctx.beginPath();for(const [x,y] of part.outline)ctx.lineTo(x,y);
   ctx.closePath();ctx.fillStyle='#e5f3f2';ctx.fill();
   ctx.strokeStyle='#155d59';ctx.lineWidth=2/k;ctx.stroke();
   ctx.fillStyle='#2d7975';
   for(const {x,y,u,v} of part.marks){
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(v,u));
    ctx.fillRect(-2/k,-.75/k,4/k,1.5/k);ctx.restore();
   }
   const name=document.createElement('span'),size=document.createElement('bdi');
   name.textContent=title;size.dir='ltr';size.textContent=part.area+' m²';
   b.append(thumb,name,size,document.createElement('small'));
   b.onclick=()=>{
    if(active)return;
    picker.value=String(i);picker.onchange();
    list.children[i].focus({preventScroll:true});
   };
   list.append(b);
  });
  for(const area of cad.excluded||[]){
   const item=new Option(area+' m² · '+uiText.areaRange,'');
   item.disabled=true;picker.add(item);
  }
  picker.value=String(cad.active);
 }
 function selectPart(keepInput=false){
  const cad=draft.cad;
  $('cad-tools').hidden=$('area-extras').hidden=!cad;
  if(cad)$('cad-tools').prepend($('excluded-panel'));
  else $('scan-status').before($('excluded-panel'));
  $('area-title').textContent=cad?uiText.layoutArea:uiText.area;
  $('auto').hidden=!!cad;
  if(!cad)return;
  zonePreviews();
  role.replaceChildren(new Option(format(uiText.cadSection,cad.active+1,cad.parts.length),''),...areaRoles.map(k=>new Option(uiText[k],k)));
  role.value=draft.role??cad.parts[cad.active].role??'';
  if(!keepInput)sales.value=draft.sales??'';
  $('cad-mode').value=cad.original?'original':'auto';
  const {till,height}=cad.parts[cad.active];
  if(!keepInput)$('clear-height').value=cad.clearHeight??'';
  $('clear-height').placeholder=height?height.toFixed(2):'';
  $('height-help').textContent=(height?format(uiText.paperHeight,height.toFixed(2))+' · ':'')+uiText.heightHelp;
  $('till-field').hidden=!cad.original||!till;
  $('till-choice').value=cad.tillMode||'reserve';
  if(till)$('till-size').textContent=uiText.tillFound+' · '+till.w.toFixed(2)+' × '+till.d.toFixed(2)+' m';
  const matches=cad.parts[cad.active].marks.map(matchingModels);
  $('fit-models').hidden=!cad.original||!matches.some(list=>list.length);
  const sameSize=matches.filter(list=>list.length>1).length;
  const options=$('match-models');
  options.value=cad.fit||'none';
  for(const item of options.options)if(['display','hook'].includes(item.value))item.hidden=!sameSize;
  $('match-notice').textContent=sameSize?format(uiText.sameWalls,sameSize):uiText.drawingPriority;
  $('match-notice').className=sameSize?'warn':'';
  $('cad-mode').disabled=!cad.parts[cad.active].marks.length&&!cad.include;
  $('compare-layouts').hidden=$('cad-mode').disabled;
  $('layout-delta').hidden=true;
 }
 function partInfo(){
  const cad=draft.cad;
  if(!cad)return;
  const part=cad.parts[cad.active];
  const marks=confirmedMarks(cad);
  const ends=marks.filter(r=>r.kind==='end').length;
  $('cad-info').textContent=(marks.length?format(uiText.cadMeasured,cad.dimensions,part.area,marks.length-ends,ends):
   format(uiText.cadEmpty,part.area))+
   (cad.skipped?' '+format(uiText.cadMissed,cad.skipped):'');
  review.show(draft,Math.sqrt(Math.abs(signed(draft.outline))/(read()||part.area)));
 }
 $('match-models').onchange=e=>{
  draft.cad={...draft.cad,fit:e.target.value};verified.checked=false;refresh();compare(false);
 };
 const review=positionReview($,indices=>{
  const cad=draft.cad,part=cad.parts[cad.active];
  draft.cad={...cad,original:!!indices.length||!!part.marks.length};
  delete draft.cad.selected;delete draft.cad.include;
  if(indices.length){
   draft.cad.include=true;
   if(indices.length!==part.candidates.length)draft.cad.selected=indices;
  }
  verified.checked=false;selectPart(true);refresh();
 },points=>{
  if(!points.length)return;
  const target=bounds(points);
  home();
  const w=c.clientWidth,h=c.clientHeight;
  zoomAt(clamp(Math.min(w/target.w,h/target.d)/transform.factor*.72,1,8),[w/2,h/2],transform.to(target.c));
  c.scrollIntoView({block:'center'});c.focus({preventScroll:true});
 },b=>{
  if(!draft.blocks.includes(b))return;
  removeMark(b);refresh();
 });
 $('cad-part').onchange=()=>{
  const index=+$('cad-part').value;
  if(!draft.cad?.parts[index]||index===draft.cad.active)return;
  rememberZone();
  const fresh=zones.get(index);
  if(fresh){
   draft=fresh.draft;redrawing=fresh.redrawing;area.value=fresh.value;$('edit-theme').value=fresh.theme;
  }else{
   const src=partSource(draft,index),previous=sections?.get(index);
   // 首次切入优先用本区原位；切回已编辑的分区则恢复该区自己的设计。
   src.cad.original=src.cad.parts[index].marks.length>0;
   if(previous)Object.assign(src,previous.source);
   src.sections=sections;
   draft={...src,...copy(src)};
   redrawing=false;area.value=String(previous?.model.area??draft.cad.parts[index].area);
   $('edit-theme').value=String(previous?.model.config.theme??baseTheme);
  }
  selected=0;verified.checked=false;action=null;box=null;
  changes.length=future.length=0;touches.clear();mode='edge';zoom=1;pan=[0,0];
  base=fresh?.base??sections?.get(index)?.model;
  selectPart();if(fresh)sales.value=fresh.sales;
  startKey=fresh?.startKey??zoneKey();
  refresh();previewScale();
 };
 $('till-choice').onchange=()=>{
  draft.cad={...draft.cad,tillMode:$('till-choice').value};
  verified.checked=false;refresh();compare(false);
 };
 $('cad-mode').onchange=()=>{
  draft.cad={...draft.cad,original:$('cad-mode').value==='original'};
  verified.checked=false;selectPart(true);refresh();previewScale();
  compare(false);
 };
 function compare(open){
  const info=$('layout-delta');
  if(!draft?.cad||!preview||$('cad-mode').disabled)return;
  check(true);
  if(invalid&&invalid!==uiText.confirmContour){info.hidden=false;info.textContent=invalid;return}
  try{
   const source=mergeStraight({...draft,...copy(draft)},read());
   const designs=[true,false].map(original=>preview({...source,cad:{...source.cad,original}},
    {area:read(),theme:+$('edit-theme').value},base));
   const select=original=>{
    if(original!==draft.cad.original){
     draft.cad={...draft.cad,original};verified.checked=false;
     selectPart(true);refresh();
    }
    info.textContent=designs.map((m,i)=>(original===(i===0)?'✓ ':'')+uiText[i?'cadAuto':'cadOriginal']+
      ' · '+format(uiText.totalCount,m.info.count)).join(' / ');
    info.hidden=false;
   };
   select(draft.cad.original);
   if(open)showLayouts(designs,draft.cad.original,select);
  }catch(e){info.hidden=false;info.textContent=e.message}
 }
 $('compare-layouts').onclick=()=>compare(true);
 function entryForm(){
  const extra=draft.door?.extra||[];
  if(selected>extra.length||selected < -1-draft.windows.length)selected=0;
  const doorLabel=d=>d?.glazed?' · '+uiText.glassDoor:'';
  pick.replaceChildren(new Option(uiText.entrance+doorLabel(draft.door),0));
  extra.forEach((d,i)=>pick.add(new Option(uiText.exitLabel+' '+(i+1)+doorLabel(d),i+1)));
  draft.windows.forEach((d,i)=>pick.add(new Option(uiText.windowLabel+' '+(i+1),-2-i)));
  if(extra.length<11)pick.add(new Option(uiText.newExit,-1));
  pick.value=String(selected);
  pick.disabled=!draft.door; width.disabled=!opening();
  $('width-name').textContent=selected<-1?uiText.windowWidth:uiText.doorWidth;
  width.value=opening()?.invalidWidth??opening()?.fixed??'';
  $('main-entry').hidden=selected<=0;
  $('window-role').hidden=selected===0||selected===-1||selected<-1&&extra.length>=11||selected>0&&draft.windows.length>=64;
  $('window-role').textContent=selected<-1?uiText.turnToDoor:uiText.markWindow;
  $('remove-exit').hidden=selected===0||selected===-1;
  $('remove-exit').textContent=selected<-1?uiText.markWall:uiText.removeExit;
  const glass=draft.windows[-selected-2];
  $('glass-policy').hidden=!glass;
  $('glass-use').value=glass?.sill===undefined?'free':glass.sill===0?'clear':'low';
  $('sill-box').hidden=!glass||$('glass-use').value!=='low';
  $('sill').value=glass?.invalidSill??glass?.sill??'';
 }
 $('glass-use').onchange=()=>{
  const d=draft.windows[-selected-2];if(!d)return;
  save();delete d.invalidSill;
  d.sill=({free:undefined,clear:0,low:1.2})[$('glass-use').value];refresh();
 };
 $('sill').onfocus=()=>save();
 $('sill').oninput=()=>{
  const d=draft.windows[-selected-2];if(!d)return;
  d.sill=measurement($('sill').value,.1,3);
  if(Number.isNaN(d.sill))d.invalidSill=$('sill').value;
  else delete d.invalidSill;
  verified.checked=false;check();paint();
 };
 pick.onchange=()=>{selected=+pick.value;setMode('door');entryForm();check();if(selected===-1)c.focus()};
 $('main-entry').onclick=()=>{
  if(selected<=0)return;
  save();
  const {extra,...main}=draft.door,chosen=extra[selected-1];
  if(main.landing)extra.splice(selected-1,1);
  else extra[selected-1]=main;
  draft.door={...chosen,extra};
  draft.found=true;selected=0;refresh();
 };
 $('window-role').onclick=()=>{
  if(selected===0||selected===-1)return;
  save();
  const extra=draft.door.extra??=[];
  if(selected>0){
   const d=extra.splice(selected-1,1)[0];
   const info=doorInfo(draft.outline,d,read()||120);
   draft.windows.push({edge:d.edge,t:info.t,ratio:info.fraction*2,fixed:d.fixed,sill:d.wasWindow?d.sill:0});
   selected=-1-draft.windows.length;
  }else{
   const d=draft.windows.splice(-selected-2,1)[0];
   d.wasWindow=true;delete d.invalidSill;
   if(!draft.found&&!draft.isSample&&!draft.saved){draft.door={...d,extra};draft.found=true;selected=0}
   else selected=extra.push(d);
  }
  refresh();
 };
 $('remove-exit').onclick=()=>{
  if(selected===0||selected===-1)return;
  save();
  if(selected>0)draft.door.extra.splice(selected-1,1);
  else draft.windows.splice(-selected-2,1);
  selected=0;refresh();
 };
 $('entry-checked').onchange=()=>{
  draft.cad={...draft.cad,entryWidth:$('entry-checked').checked?draft.door.fixed:undefined};
  check();
 };
 $('clear-height').oninput=()=>{
  const val=$('clear-height').value.trim();
  draft.cad={...draft.cad,clearHeight:val?measurement(val,2.6,8):undefined};
  check();
 };
 width.oninput=()=>{
  if(!selected&&draft.cad)draft.cad={...draft.cad,entryWidth:undefined};
  const d=opening();if(!d)return;
  const v=width.value.trim();d.fixed=v?measurement(v,.65,110):undefined;
  if(Number.isNaN(d.fixed))d.invalidWidth=v;
  else delete d.invalidWidth;
  verified.checked=false;scanInfo();check();paint();
 };
 width.onfocus=()=>{if(opening())save()};
 verified.onchange=()=>check();
 const read=()=>readArea(area.value);
 const error=msg=>{$('edit-msg').textContent=msg||''};
 function snapshot(){
  const {image,paper,preTilt,corrected}=draft;
  return {shape:copy(draft),redrawing,image,paper,preTilt,corrected};
 }
 function save(){
  verified.checked=false;
  future.length=0;
  changes.push(snapshot());
  if(changes.length>100)changes.shift();
 }

 function check(show=false){
  $('layout-delta').hidden=true;
  zoneStatus();
  const value=read(),P=draft.outline;
  invalid='';blocked=clash=null;$('extent').textContent='';
  area.setAttribute('aria-invalid',String(!value&&(show||!!area.value)));
  const d=opening();
  width.placeholder='';
  $('entry-data').hidden=!draft.cad||!!selected||!!d?.landing||!d?.fixed;
  $('entry-checked').checked=!!d?.fixed&&d.fixed===draft.cad?.entryWidth;
  $('swing-hint').textContent='';
  const glass=draft.windows[-selected-2];
  if(glass){
   const span=value&&P[glass.edge]&&dist(...edges(P)[glass.edge])>.001?doorInfo(P,glass,value).width:NaN;
   width.value=Number.isFinite(span)?span.toFixed(2):'';
  }
  if(d&&value&&(P[d.edge]||d.landing)&&dist(...openingLine(P,d))>.001){
   const guess=doorInfo(P,{...d,fixed:undefined},value);
   if(Number.isFinite(guess.width))width.placeholder=guess.width.toFixed(2);
  }
  width.setAttribute('aria-invalid',String(!!d?.invalidWidth));
  $('sill').setAttribute('aria-invalid',String(glass?.invalidSill!==undefined));
  const reported=draft.cad&&sales.value.trim()?readArea(sales.value,.01):undefined;
  sales.setAttribute('aria-invalid',String(reported!==undefined&&(!reported||reported>value)));
  const badHeight=Number.isNaN(draft.cad?.clearHeight);
  $('clear-height').setAttribute('aria-invalid',String(badHeight));
  if(badHeight)invalid=uiText.heightHelp;
  else if(!value)invalid=areaError;
  else if(reported!==undefined&&(!reported||reported>value))invalid=uiText.salesInvalid;
  else if(validate(P))invalid=validate(P);
  else if(mode==='crop')invalid=uiText.cropHelp;
  else if(box)invalid=uiText.needCorner;
  else if(selected===-1)invalid=uiText.entranceWall;
  else try{
   draft.sales=reported;
   const r=site(draft,{area:value});
   if(r.openings[0].swing)$('swing-hint').textContent=format(uiText.swingDepth,r.openings[0].swing.d.toFixed(2));
   if(r.glazing){
    clash=r.glazing;
    invalid=uiText.glassOverlap;
    blocked={marks:[],entry:footprint(r.openings[clash.index].pad).map(r.toScreen)};
   }
   const dimensions=draft.cad?.original?bounds(P.map(p=>mul(p,r.scale))):r.box;
   $('extent').textContent=format(uiText.extent,dimensions.w.toFixed(2),dimensions.d.toFixed(2),r.door.width.toFixed(2));
  }catch(e){invalid=e.message;blocked=e.blocked}
  $('locate-block').hidden=!blocked;
  $('join-glass').hidden=$('split-window').hidden=!clash||draft.windows.length-1+clash.pieces.length>64;
  $('crop').classList.toggle('suggested',!!blocked||!!draft.ambiguous);
  if(!invalid&&!$('verify-box').hidden&&!verified.checked)invalid=uiText.confirmContour;
  const review=invalid===uiText.confirmContour;
  $('apply-text').textContent=review?uiText.checkFirst:uiText.generate;
  $('verify-box').classList.toggle('needs-check',show&&review);
  error(!review&&(show||area.value&&(P.length>=3||!value))?invalid:'');
 }
 function paint(){
  const w=c.clientWidth,h=c.clientHeight;if(!dlg.open||!w||!h||!draft)return;
  transform=viewport(draft,w,h,18,zoom,pan);
  fitView(g,w,h);
  inkPlan(g,draft,{...transform,mode,area:read()||120,box,guide:guide(),selected,blocked,clash,review},true);
  $('clear-blocks').disabled=!draft.blocks.length;
  $('undo').disabled=!changes.length&&!box;
  $('redo').disabled=!future.length||!!box;
  $('blue-plus').disabled=zoom>=9;$('blue-minus').disabled=zoom<=1;
 }
 function refresh(){
  const P=draft.outline;
  if(redrawing&&P.length>=3&&!validate(P))draft.door=defaultDoor(P);
  else if(P.length<3)draft.door=null;
  $('crop').hidden=!!(draft.isSample||draft.saved||draft.cad);
  $('crop').setAttribute('aria-pressed',String(mode==='crop'));
  $('tips').textContent=mode==='crop'?uiText.cropHelp:mode==='door'?(selected<-1?uiText.reviewGlass:uiText.pickDoor):
   mode==='block'?uiText.markBlocks:
   redrawing?uiText.traceOutline:
   uiText.editCorners;
  $('undo').title=box?uiText.cancelBlock:uiText.undoEdit;
  $('redraw').textContent=redrawing&&P.length>=3?uiText.closeOutline:uiText.redraw;
  dlg.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  entryForm();scanInfo();check();paint();if(!action)previewScale();
 }
 function setMode(m){
  if(m!=='edge'&&m!=='crop'&&validate(draft.outline)){error(validate(draft.outline));return}
  mode=m;box=null;if(m!=='door'&&selected<0)selected=0;
  if(m!=='edge'&&m!=='crop')redrawing=false;
  refresh();
 }
 function undo(redo=false){
  const from=redo?future:changes,to=redo?changes:future;
  if(box){if(!redo)box=null}
  else if(from.length){
   to.push(snapshot());
   const prev=from.pop();
   if(prev.image!==draft.image){zoom=1;pan=[0,0];mode='edge';selected=0}
   const {image,paper,preTilt,corrected}=prev;
   Object.assign(draft,prev.shape,{image,paper,preTilt,corrected});
   redrawing=prev.redrawing;verified.checked=false;
   if(redrawing||draft.outline.length<3)mode='edge';
  }
  refresh();
 }
 $('undo').onclick=()=>undo();
 $('redo').onclick=()=>undo(true);
 $('redraw').onclick=()=>{
  if(redrawing&&draft.outline.length>=3){
   if(validate(draft.outline))return error(validate(draft.outline));
   redrawing=false;setMode('door');return;
  }
  save();draft.outline=[];draft.door=null;draft.windows=[];selected=0;redrawing=true;setMode('edge');
 };
 $('clear-blocks').onclick=()=>{save();draft.blocks=[];box=null;refresh()};
 function removeMark(b){
  save();
  draft.blocks.splice(draft.blocks.indexOf(b),1);
  // 确认忽略贯穿入口的标注时，同时接回被它拆开的门洞。不覆盖手填门宽。
  const door=draft.door;
  if(!door?.ratio||door.fixed||!door.extra?.length||!draft.review.guides?.some(line=>line.every((x,i)=>b[i]===x)))return;
  const r=rectOf(b),edge=edges(draft.outline)[door.edge];
  for(const [i,d] of door.extra.entries()){
   if(d.edge!==door.edge||!d.ratio||d.fixed)continue;
   const [a,z]=d.t<door.t?[d,door]:[door,d];
   const lo=a.t+a.ratio/2,hi=z.t-z.ratio/2,p=mix(...edge,(lo+hi)/2);
   if(Math.abs(hi-lo)*dist(...edge)>Math.min(r.w,r.d)+4)continue;
   if(Math.abs(p[0]-r.c[0])>r.w/2+12||Math.abs(p[1]-r.c[1])>r.d/2+12)continue;
   const start=a.t-a.ratio/2,end=z.t+z.ratio/2;
   door.t=(start+end)/2;door.ratio=end-start;door.extra.splice(i,1);selected=0;
   break;
  }
 }
 $('ignore-guide').onclick=()=>{const line=guide();if(line){removeMark(line);refresh()}};
 function scanInfo(){
  const excluded=draft.cad?.excluded||draft.excluded;
  $('excluded-panel').hidden=$('excluded-areas').hidden=!excluded?.length;
  $('crop-zone').hidden=!!draft.cad&&!draft.sheet;
  $('excluded-areas').textContent=excluded?.length?format(uiText.excludedAreas,excluded.join(' / ')):'';
  const msg=(draft.pages?format(uiText.pdfPage,draft.pages)+' ':'')+(draft.skipped?format(uiText.omitted,draft.skipped)+' ':'');
  const flags=draft.review;
  $('toggle-tilt').hidden=!draft.preTilt||draft.isSample||draft.saved;
  $('toggle-tilt').textContent=draft.corrected?uiText.rawAngle:uiText.autoAngle;
  const multiple=draft.door?.extra?.length&&![draft.door,...draft.door.extra].every(d=>Number.isFinite(d.fixed));
  const low=multiple||flags.columns||flags.leaves||flags.glass||flags.axes||flags.keepAxes||flags.arrow||flags.offset||flags.guides?.length;
  $('toggle-axes').hidden=!flags.axisChoice||draft.isSample||draft.saved;
  $('toggle-axes').textContent=flags.keepAxes?uiText.filterAxes:uiText.retainAxes;
  $('ignore-guide').hidden=!guide();
  $('verify-box').hidden=!draft.skipped&&(draft.confident&&draft.found&&!low||draft.isSample||draft.saved);
  if(draft.cad){
   partInfo();
   $('verify-box').hidden=false;
   $('scan-status').textContent=msg+(draft.door?.landing?uiText.cadStairs+' ':'')+uiText.cadReview+' · '+uiText.keepClear+' ('+draft.blocks.length+')';
   return;
  }
  if(draft.isSample||draft.saved){
   $('scan-status').textContent=msg+(draft.isSample?uiText.moveCorners:uiText.restoredOutline)+' '+uiText.keepClear+' ('+draft.blocks.length+')';
   if(draft.windows.length)$('scan-status').textContent+=' '+uiText.reviewGlass;
   return;
  }
  const initial=draft.initialBlocks!=null&&draft.initialBlocks!==draft.blocks.length?format(uiText.initialMarks,draft.initialBlocks)+' ':'';
  $('scan-status').textContent=msg+(draft.pages?uiText.cadManual+' ':'')+initial+(draft.ambiguous?uiText.severalPlans+' ':'')+(!draft.outline.length?uiText.unclear:
   (draft.confident?uiText.traced:uiText.estimated)+' '+format(uiText.checkMarks,draft.found?uiText.foundDoor:uiText.guessedDoor,draft.blocks.length));
  if(draft.windows.length)$('scan-status').textContent+=' '+uiText.reviewGlass;
  if(flags.axes||flags.arrow)$('scan-status').textContent+=' '+uiText.reviewInk;
 }
 function rescan(image,filterAxes=true,correct=true){
  const next=trace(image,correct,filterAxes);
  save();
  // 历史允许逐步撤销，但限制大图副本，避免手机反复选区占满内存。
  while(new Set(changes.flatMap(item=>[item.image,item.preTilt].filter(Boolean))).size>3)changes.shift();
  Object.assign(draft,{image,corrected:false,preTilt:correct?null:image},next,{isSample:false,saved:false,paper:null});
  if(!filterAxes)Object.assign(draft.review,{keepAxes:true,axisChoice:true});
  selected=0;verified.checked=false;redrawing=!draft.outline.length;zoom=1;pan=[0,0];setMode('edge');
 }
 $('auto').onclick=()=>rescan(draft.preTilt||draft.image);
 $('toggle-tilt').onclick=()=>rescan(draft.preTilt,!draft.review.keepAxes,!draft.corrected);
 function cutWindow(glazed){
  check();if(!clash||$('split-window').hidden)return;
  save();
  draft.windows.splice(clash.i,1,...clash.pieces);
  selected=clash.index;
  if(glazed)opening().glazed=true;
  else delete opening().glazed;
  setMode('door');
 }
 $('split-window').onclick=()=>cutWindow(false);
 $('join-glass').onclick=()=>cutWindow(true);
 $('toggle-axes').onclick=()=>rescan(draft.preTilt||draft.image,!!draft.review.keepAxes,!draft.preTilt||draft.corrected);
 $('crop-zone').onclick=()=>{
  if(draft.cad){
   if(!draft.sheet||!confirm(uiText.cropReview))return;
   const {sheet:image,name,pages}=draft;
   draft={image,name,pages,review:{},...trace(image),isSample:false,refine:true,windows:[]};
   review.clear();zones.clear();sections=base=null;changes.length=future.length=0;
   startKey=null;selected=0;area.value=sales.value='';verified.checked=false;
   redrawing=false;zoom=1;pan=[0,0];selectPart();
  }
  setMode('crop');c.scrollIntoView({block:'center'});c.focus({preventScroll:true});
 };
 $('crop').onclick=()=>{setMode(mode==='crop'?'edge':'crop');c.focus({preventScroll:true})};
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
 $('locate-block').onclick=()=>{
  if(!blocked)return;
  // 只定位与入口缓冲带实际相交的标记；不代替买家删除柱子或线条。
  const target=bounds([...blocked.entry,...blocked.marks.flatMap(b=>footprint(rectOf(b)))]);
  home();
  const w=c.clientWidth,h=c.clientHeight;
  const scale=Math.min(w/target.w,h/target.d)/transform.factor;
  zoomAt(clamp(scale*.68,1,4),[w/2,h/2],transform.to(target.c));
  c.scrollIntoView({block:'center'});c.focus({preventScroll:true});
 };
 c.addEventListener('wheel',e=>{if(!e.ctrlKey){e.preventDefault();zoomAt(Math.exp(-clamp(e.deltaY,-200,200)*.002),pt(e))}},{passive:false});

 function point(p){return transform.from(p).map((v,i)=>clamp(v,transform.origin[i],transform.limit[i]))}
 c.onpointerdown=e=>{
  if(e.button!==0)return;
  const p=pt(e);touches.set(e.pointerId,p);c.setPointerCapture(e.pointerId);
  if(touches.size>1){
   if(action?.block)box=null;
   if(action?.changed)undo();
   action=null;paint();return;
  }
  const index=mode==='edge'?draft.outline.findIndex(q=>dist(transform.to(q),p)<(e.pointerType==='touch'?17:12)):-1;
  action={p,index,block:(mode==='block'||mode==='crop')&&!box};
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
  if(mode==='crop'){
   if(Math.min(r.w,r.d)<42){box=null;refresh();error(uiText.cropHelp);return}
   const image=document.createElement('canvas');
   image.width=Math.round(r.w);image.height=Math.round(r.d);
   image.getContext('2d').drawImage(draft.image,Math.min(a[0],b[0]),Math.min(a[1],b[1]),r.w,r.d,0,0,image.width,image.height);
   rescan(image);return;
  }
  if(draft.blocks.length>=256){box=null;refresh();error(uiText.tooManyBlocks);return}
  save();draft.blocks.push([...a,...b]);box=null;refresh();
 }
 function tap(p,i){
  const v=point(p),P=draft.outline;
  if(mode==='door'){
   if(selected<-1)return error(uiText.reviewGlass);
   const {edge,t,d}=nearest(P,v);
   if(d*transform.factor>36)return error(uiText.touchWall);
   save();
    if(selected===-1){
     const list=draft.door.extra??=[];list.push({edge,t});selected=list.length;
    }else{
     const item=opening();
     if(item.landing){delete item.landing;delete item.ratio}
     Object.assign(item,{edge,t});if(!selected)draft.found=true;
    }
    refresh();return;
  }
  if(mode==='block'||mode==='crop'){
   if(box)return addBox(box[0],v);
   if(mode==='crop'){box=[v];refresh();return}
   const j=draft.blocks.findIndex(b=>dist(transform.to(rectOf(b).c),p)<17);
   if(j!==-1)removeMark(draft.blocks[j]);else box=[v];
   refresh();return;
  }
  if(redrawing&&P.length>=3&&i===0){$('redraw').click();return}
  if(i>=0)return;
  if(P.length>=64)return error(uiText.tooManyCorners);
  if(redrawing){save();P.push(v);refresh();return}
  const near=nearest(P,v);
  if(near.d*transform.factor>13)return;
  const doors=[draft.door,...(draft.door.extra||[]),...draft.windows],area=read()||120;
  if(doors.some(d=>{
   if(d.landing)return false;
   const {t,fraction}=doorInfo(P,d,area);
   return d.edge===near.edge&&Math.abs(t-near.t)<fraction-1e-7;
  }))return error(uiText.doorCorner);
  save();
  const next=P.slice();next.splice(near.edge+1,0,near.point);
  draft.windows=draft.windows.map(d=>remapDoors(P,next,d,area));
  draft.door=remapDoors(P,next,draft.door,area);
  draft.outline=next;refresh();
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
 area.oninput=()=>{verified.checked=false;check();paint();previewScale()};
 dlg.addEventListener('keydown',e=>{
  // 输入法、文本框和可编辑区域的撤销必须留给浏览器，不应消耗图纸历史。
  if(e.isComposing||e.defaultPrevented)return;
  const key=e.key.toLowerCase();
  if((key==='z'||key==='y'&&e.ctrlKey)&&(e.ctrlKey||e.metaKey)&&!e.altKey&&
     !e.target.isContentEditable&&!e.target.closest('input,textarea,select,[role="textbox"]')){
   e.preventDefault();undo(e.shiftKey||key==='y');
  }
  if(e.key==='Enter'&&e.target===area){e.preventDefault();$('apply').click()}
 });
 $('apply').onclick=async()=>{
  check(true);
  if(invalid){
   if(!read())area.focus();
   else if(invalid===uiText.heightHelp)$('clear-height').focus();
   else if(invalid===uiText.salesInvalid)sales.focus();
   else if(invalid===uiText.sillRange&&draft.windows.some(d=>d.invalidSill!==undefined)){
    selected=-2-draft.windows.findIndex(d=>d.invalidSill!==undefined);
    entryForm();check(true);$('sill').focus();
   }
   else if(clash)$('locate-block').focus();
   else if(invalid===uiText.confirmContour)verified.focus();
   else $('edit-msg').scrollIntoView({block:'nearest'});
   return;
  }
  try{
   const next=mergeStraight({...draft,...copy(draft)},read());
   if(next.cad){
    // 未核实的输入只在此标签页保留，既不写入工程，也不覆盖已应用分区。
    next.pendingZones=new Map();
    for(const [id,z] of zones)if(id!==next.cad.active&&z.dirty){
     const {sections,pendingZones,image,sheet,...fields}=z.draft;
     next.pendingZones.set(id,{...z,draft:fields});
    }
   }
   if(await commit(next,{area:read(),theme:+$('edit-theme').value})===false)return;
   dlg.close();
  }catch(e){error(e.message)}
 };
 new ResizeObserver(()=>paint()).observe(c);
 dlg.addEventListener('close',()=>{if(!dlg.open){review.clear();draft=null;zones.clear();touches.clear();changes.length=0;g.clearRect(0,0,c.width,c.height)}});
 return (src,opts={},current)=>{
  base=current;
  sections=src.sections;baseTheme=src.initialTheme??opts.theme??0;
  draft={...src,...copy(src)};selected=0;verified.checked=false;action=null;box=null;
  touches.clear();changes.length=future.length=0;pan=[0,0];zoom=1;
  $('origin-label').textContent=src.name;
  zones.clear();startKey=null;
  for(const [id,z] of src.pendingZones||[]){
   zones.set(id,{...z,draft:{...partSource(src,id),...z.draft,...copy(z.draft),sections}});
  }
  selectPart();
  area.value=opts.area??src.cad?.parts[src.cad.active].area??'';$('edit-theme').value=String(opts.theme??0);
  redrawing=!draft.outline.length;mode='edge';
  if(src.cad)startKey=zoneKey();
  dlg.showModal();dlg.scrollTop=0;
  for(const box of dlg.querySelectorAll('.edit-grid,.edit-side,.blueprint'))box.scrollTop=0;
  refresh();previewScale();
 };
}
