import {uiText,format} from './uiText.js';
import {realPack,specialPack} from '/assets/store-planner/display-v1.js';
import {nativePack} from '/assets/store-planner/products-v1.js';
import {FIXTURES,fixtures,realMeshes,faceSpan} from './fixtures.js';
import {displays,classify} from './feature.js';
import {importItem,textToBytes} from './glb.js';
import {MODELS,stock} from './models.js';
import {CATS,SAMPLES,CONFIG,THEMES,layout,touches} from './plan.js';
import {routeMap} from './route.js';
import {loadDrawing,sampleSource} from './input.js';
import {trace} from './scan.js';
import {ModelView} from './scene.js';
import {drawPlan,fitView} from './draw.js';
import {icon,icons} from './icons.js';
import {$,editor,readArea,areaError,thumbnail} from './editor.js';
import {filmController,imageOutput,savePNG} from './output.js';
import {labelZones} from './film.js';
import {modelFile,saveBlob} from './library.js';
import {writeProject,readProject} from './project.js';
import {modelStudio} from './lab.js';

icons();
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
let changed=false;
const language=document.documentElement.lang.split('-')[0];
for(const select of document.querySelectorAll('.locale')){
 select.value=language;
 select.onchange=()=>{
  const next=select.value;
  select.value=language;
  if(!['zh','en','es','ar','fr','pt','ru','de','it','tr'].includes(next)||next===language)return;
  if(changed&&!confirm(uiText.confirmSwitch))return;
  location.assign((next==='zh'?'/':'/'+next+'/')+'store-planner/');
 };
}
const state={source:null,config:null,model:null,mode:'orbit',zones:false,path:true};
let starter=null;
const stage=$('stage'),flat=$('flat'),labels=$('overlay'),area=$('area');
const views=[...document.querySelectorAll('[data-view]')];
const pressing=(node,active)=>node.setAttribute('aria-pressed',String(!!active));
const make=(tag,txt)=>{const el=document.createElement(tag);if(txt!=null)el.textContent=txt;return el};
let noticeTimer,view,map,chosen,fieldTimer,revision=0;
function notify(msg){
 const n=$('notice');n.hidden=!msg;n.textContent=msg;
 clearTimeout(noticeTimer);
 noticeTimer=setTimeout(()=>n.hidden=true,4700);
}
function overlay(){
 if(!view?.active||state.mode!=='orbit'||!state.zones)return;
 const g=labels.getContext('2d'),w=stage.clientWidth,h=stage.clientHeight;
 fitView(g,w,h);labelZones(g,view,state.model,w,h);
}
function resize(){
 if(!state.model||$('screening').open||!stage.clientWidth||!stage.clientHeight)return;
 const w=stage.clientWidth,h=stage.clientHeight;
 if(state.mode==='plan'){
  const g=flat.getContext('2d');fitView(g,w,h);
  map=drawPlan(g,state.model,w,h,{route:state.path});
 }else view.size(w,h);
}
let failed=false;
try{view=new ModelView($('view'),inspectShelf,notify);view.afterPaint=overlay}
catch{failed=true;state.mode='plan';$('fallback').hidden=false}
function syncGraphics(){
 $('models').disabled=failed;
 $('movie').disabled=failed;
 for(const b of document.querySelectorAll('[data-out]')){
  if(['sheet','film','store'].includes(b.dataset.out))b.disabled=failed;
 }
}
if(view)view.onContext=ready=>{
 failed=!ready;
 if(!ready&&$('screening').open)$('screening').close();
 $('fallback').hidden=ready;
 if(!ready)$('fallback').textContent=uiText.lostGl;
 notify(ready?uiText.restoredGl:uiText.flatBackup);
 syncGraphics();
 if(state.model)mode('plan');
 else state.mode='plan';
};
new ResizeObserver(resize).observe(stage);
for(const k of ['theme','edit-theme'])THEMES.forEach((t,i)=>$(k).add(new Option(t.name,i)));
CATS.forEach((c,i)=>$('shelf-cat').add(new Option(c.name,i)));
for(const p of FIXTURES.filter(v=>v.wall))$('same-id').add(new Option(p.name,p.id));
function mode(key,keep=false){
 const plan=key==='plan',inside=key==='inside',orbit=key==='orbit';
 if(!plan&&(failed||!view||inside&&!state.model.tour.spots.length))return;
 state.mode=key;
 views.forEach(b=>{
  pressing(b,b.dataset.view===key);
  b.disabled=(b.dataset.view==='inside'&&!state.model.tour.spots.length)||(b.dataset.view!=='plan'&&failed);
 });
 flat.hidden=!plan;$('view').hidden=plan;
 labels.hidden=!orbit||!state.zones;
 $('tools3d').hidden=!orbit;$('walk').hidden=!inside;$('spots').hidden=!inside;
 $('reset-camera').disabled=plan;

 $('overlay-btn').hidden=inside;
 const on=plan?state.path:state.zones;
 $('overlay-btn').textContent=plan?(on?uiText.hidePath:uiText.showPath):(on?uiText.hideZones:uiText.showZones);
 $('overlay-btn').disabled=plan&&!state.model.tour.path.length;
 pressing($('overlay-btn'),on);
 $('hint').textContent=plan?uiText.hintPlan:inside?uiText.hintWalk:uiText.hintOrbit;
 if(view){
  view.active=!plan;
  if(view.active&&!keep){view.setMode(key);if(inside)selectSpot(0)}
 }
 resize();
}

function selectSpot(i){
 const spot=state.model.tour.spots[i];if(!spot)return;
 [...$('spots').children].forEach((t,j)=>pressing(t,j===i));
 view.spot(spot);
}
function addSpots(){
 $('spots').replaceChildren();
 state.model.tour.spots.forEach((spot,i)=>{
  const b=make('button',spot.name);
  b.onclick=()=>selectSpot(i);
  $('spots').append(b);
 });
}
function inspectShelf(row){
 if(!row)return;
 if(row.type==='counter')return notify(format(uiText.counterSize,row.w.toFixed(2),row.d.toFixed(2)));
 chosen=row;view?.select(row);
 $('shelf-info').textContent=(row.exhibit==='beauty'?uiText.beautyDisplay:row.exhibit==='toys'?uiText.toyDisplay:row.type==='wall'?uiText.wallSingle:uiText.gondolas)+' · '+Math.round(row.w*1000)+' × '+Math.round(row.d*1000)+' × '+Math.round(row.size*1000)+' mm'+(row.exhibit?'':' · '+format(uiText.levelCount,row.levels));
 if(row.fixture){
  const p=fixtures[row.fixture];
  $('shelf-info').textContent=p.name+' · '+[p.w,p.d,p.h].join(' × ')+' mm · '+(p.key==='hook'?uiText.hookInfo:format(uiText.deckCount,p.decks.length));
 }
 $('same-size').hidden=!row.fixture||row.type!=='wall';
 $('same-id').value=row.fixture||'';
 $('shelf-cat').value=String(row.cat);
 $('shelf').showModal();
}
$('shelf').addEventListener('close',()=>{view?.select(null);chosen=null});
$('save-shelf').onclick=()=>{
 if(!chosen)return;
 const k=+$('shelf-cat').value;
 const change={cat:k};
 if(!$('same-size').hidden){
  const f=fixtures[$('same-id').value];
  change.fixture=f.id;change.levels=f.decks.length;
 }
 const model={...state.model,units:state.model.units.map(r=>r===chosen?{...r,...change}:r)};
 try{
  apply(state.source,state.config,model,true);
  $('shelf').close();notify(format(uiText.appliedCategory,CATS[k].name));
 }catch(e){$('shelf').close();notify(e.message)}
};
flat.addEventListener('click',e=>{
 if(!map)return;
 const b=flat.getBoundingClientRect();
 const p=map.from([e.clientX-b.left,e.clientY-b.top]);
 inspectShelf(state.model.units.find(r=>touches(p,r)));
});

function warning(msg=''){
 $('area-info').textContent=msg;area.setAttribute('aria-invalid',String(!!msg));
}
function sync(){
 const {source,config:o,model:m}=state,{info}=m;
 $('source-name').textContent=source.name;
 $('source-name').title=source.name;
 $('source-type').textContent=source.isSample?uiText.examples:source.saved?uiText.savedFile:uiText.localFile;
 thumbnail($('thumb'),source,o.area);
 if(readArea(area.value)!==o.area)area.value=String(o.area);
 warning();
 $('theme').value=String(o.theme);
 $('gap').value=String(Math.round(o.spacing*100));showGap();
 for(const k of ['cash','walls','exhibits'])$(k).checked=o[k];
 $('style').value=o.style;
 document.querySelectorAll('[data-dir]').forEach(b=>pressing(b,b.dataset.dir===o.direction));
 const real=o.series!=='classic';
 $('series').value=o.series;$('fronts').value=o.fronts;
 $('fronts-box').hidden=!real||!o.walls;
 $('exhibits').closest('.display-option').hidden=real;
 $('isle-label').textContent=real?uiText.fixtureUnits:info.special?uiText.customUnits:uiText.gondolas;
 $('wall-n').textContent=info.wall;$('isle-n').textContent=info.island;
 $('cash-n').textContent=info.cash;$('lining').textContent=info.length;
 $('count-total').textContent=format(uiText.totalCount,info.count);
 const a=stock(o.custom,'wall'),b=stock(o.custom,'island');
 $('scale-tip').textContent=format(uiText.standardSizes,a.w,b.w);
 $('parts-tip').textContent=format(uiText.sizeKey,[a.w,a.d,a.h].join(' × '),[b.w,b.d,b.h].join(' × '));
 const notes=[...m.notes];
 if(real){
  $('scale-tip').textContent=uiText.realSizes;
  $('parts-tip').textContent=uiText.realKey;
  if(o.series==='real'){
   const used=new Set(m.units.map(r=>r.fixture));
   const skipped=FIXTURES.filter(p=>!p.wall&&!used.has(p.id));
   if(skipped.length)notes.push(format(uiText.skipped,skipped.map(p=>p.name).join(' · ')));
  }
 }
 if(!m.tour.spots.length)notes.push(uiText.noEntry);
 if(view?.shop.misses)notes.push(format(uiText.noStock,view.shop.misses));
 $('notes').hidden=!notes.length;$('notes').textContent=notes.join(' ');
 $('empty').hidden=!!info.count;
 $('empty').textContent=info.count?'':uiText.noRoom;
 $('categories').replaceChildren();
 function swatch(k){
  const el=make('span');el.className='swatch';const chip=make('i');chip.style.backgroundColor=CATS[k].color;
  el.append(chip,CATS[k].name);return el;
 }
 if(info.special){
  const beauty=m.units.filter(r=>r.exhibit==='beauty').length;
  $('parts-tip').textContent+=' '+format(uiText.counterCounts,beauty,info.special-beauty);
 }
 const table=make('table'),head=make('tr');
 [uiText.category,uiText.wallUnitsShort,uiText.island,uiText.frontage].forEach(h=>head.append(make('th',h)));
 table.append(head);
 CATS.forEach((cat,k)=>{
  const rows=m.units.filter(r=>r.cat===k);
  if(!rows.length)return;
  const label=swatch(k);label.append(' '+rows.length);$('categories').append(label);
  const tr=make('tr'),name=make('td');name.append(swatch(k));
  const w=rows.filter(r=>r.type==='wall').length;
  const length=rows.reduce((v,r)=>v+faceSpan(r),0);
  tr.append(name,make('td',w),make('td',rows.length-w),make('td',+length.toFixed(2)+' m'));
  table.append(tr);
 });
 const sum=make('tr');[uiText.sum,info.wall,info.island,info.length+' m'].forEach(h=>sum.append(make('th',h)));
 table.append(sum);$('parts').replaceChildren(table);
 if(real){
  const grid=make('table'),head=make('tr');
  for(const title of [uiText.modelType,uiText.dimensions,uiText.quantity])head.append(make('th',title));
  grid.append(head);
  for(const p of FIXTURES){
   const num=m.units.filter(u=>u.fixture===p.id).length;
   if(!num)continue;
   const tr=make('tr');
   tr.append(make('td',p.name),make('td',[p.w,p.d,p.h].join(' × ')),make('td',num));
   grid.append(tr);
   if(p.key==='hook')$('parts-tip').textContent+=' '+format(uiText.pegsIncluded,num*48);
  }
  $('parts').prepend(grid);
 }
 if(view&&view.shop.counts.size){
  const list=make('p');
  list.textContent=uiText.unitExamples+MODELS.filter(p=>view.shop.counts.get(p.id)).map(p=>p.name+' '+view.shop.counts.get(p.id)).join(' · ');
  $('parts').append(list);
 }
 const badge=Object.keys(o.assets||{}).length;
 const actualKinds=new Set(m.units.filter(r=>r.fixture).map(r=>r.fixture));
 $('source-type').textContent+=real?' · '+format(uiText.types,actualKinds.size):badge?' · GLB: '+badge:'';
 $('models').title=real?uiText.realTitle:badge?'GLB: '+badge:uiText.configureModels;
 addSpots();
}
function apply(source,config,model=null,keep=false){
 clearTimeout(fieldTimer);
 const next=classify(model||layout(source,config));next.tour=routeMap(next);
 const before=keep&&view?view.pose():null;
 if(view)view.setModel(next);
 if(state.model)changed=true;
 state.source=source;state.config=config;state.model=next;
 sync();
 const current=state.mode==='inside'&&!next.tour.spots.length?'orbit':state.mode;
 const restore=before&&current===state.mode&&(current!=='inside'||next.tour.canStand?.(before.eye));
 mode(current,!!restore);
 if(restore)view.place(before,false);
}
function previewTop(){if(innerWidth<=860)$('preview').scrollIntoView({block:'start'})}
function sample(i){
 const ref=SAMPLES[i];
 const src={...sampleSource(ref),initialArea:ref.area,initialTheme:ref.theme};
 const c=state.config||starter,previous=state.mode;
 state.mode=failed?'plan':'orbit';
 const fresh={...CONFIG,series:Object.keys(realMeshes).length===7?(c?.series??'real'):'classic',fronts:c?.fronts??'mix',area:ref.area,theme:ref.theme,exhibits:!!displays.beauty,custom:{},assets:{}};
 try{apply(src,{...fresh,custom:c?.custom||{},assets:c?.assets||{},exhibits:c?.exhibits??fresh.exhibits})}
 catch(e){
  if(!state.model&&c){apply(src,fresh);notify(uiText.simplified)}
  else if(c&&confirm(e.message+'\n'+uiText.confirmLite))apply(src,fresh);
  else if(c)mode(previous);else throw e;
 }
}
function showGap(){$('gap-n').value=(+$('gap').value/100).toFixed(2)+' m'}
function update(change){
 clearTimeout(fieldTimer);
 const a=readArea(area.value);
 if(!a){sync();warning(uiText.keptArea);return}
 const next={...state.config,...change,area:a};
 try{
  if(next.area===state.config.area&&Object.keys(change).every(k=>next[k]===state.config[k])){warning();return}
  const preserve=next.area===state.config.area&&Object.keys(change).every(k=>k==='style'||k==='exhibits');
  const m=layout(state.source,next);
  if(preserve)copyCats(state.model,m);
  apply(state.source,next,m,preserve);
 }catch(e){sync();warning(e.message)}
}
function copyCats(before,after){
 const cats=new Map(before.units.map(r=>[r.id,r]));
 for(const r of after.units)if(cats.has(r.id)&&r.type!=='counter'){
  const prev=cats.get(r.id);
  r.cat=prev.cat;
  if(r.fixture&&prev.fixture&&r.type==='wall'){r.fixture=prev.fixture;r.levels=prev.levels}
 }
}
area.oninput=()=>{
 clearTimeout(fieldTimer);
 warning(readArea(area.value)?'':areaError);
 if(readArea(area.value))fieldTimer=setTimeout(commitArea,480);
};
// 回车、失焦与延时校验共用一个入口。排架失败已恢复原面积，失焦时须保留具体原因。
function commitArea(){
 clearTimeout(fieldTimer);
 const value=readArea(area.value);
 if(!value)warning(areaError);
 else if(value!==state.config.area)update({});
}
area.onchange=commitArea;
area.onkeydown=e=>{
 if(e.isComposing)return;
 if(e.key==='Enter'){e.preventDefault();commitArea();area.blur()}
 if(e.key==='Escape'){clearTimeout(fieldTimer);area.value=String(state.config.area);warning()}
};
for(const k of ['cash','walls','exhibits'])$(k).onchange=()=>update({[k]:$(k).checked});
$('theme').onchange=()=>update({theme:+$('theme').value});
$('series').onchange=()=>update({series:$('series').value});
$('fronts').onchange=()=>update({fronts:$('fronts').value});
$('style').onchange=()=>update({style:$('style').value});
$('gap').oninput=showGap;$('gap').onchange=()=>update({spacing:+$('gap').value/100});
document.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>update({direction:b.dataset.dir}));
$('start-over').onclick=()=>{
 const custom=state.config.custom,assets=state.config.assets;
 try{
  apply(state.source,{...CONFIG,series:state.config.series,area:state.source.initialArea??state.config.area,theme:state.source.initialTheme??state.config.theme,custom,assets,exhibits:!!displays.toys});
 }catch(e){notify(e.message);return}
 notify(uiText.defaults);
};

const edit=editor((source,changes)=>{
 const cfg={...state.config,...changes};
 if(!source.initialArea){source.initialArea=cfg.area;source.initialTheme=cfg.theme}
 const prev=state.mode;
 try{state.mode=failed?'plan':'orbit';apply(source,cfg)}catch(e){state.mode=prev;throw e}
 requestAnimationFrame(previewTop);
});
$('calibrate').onclick=()=>edit(state.source,state.config);
$('upload').onclick=()=>$('file').click();
$('open-project').onclick=()=>$('project-file').click();
for(const id of ['file','project-file']){
 const load=id==='file';
 const button=load?$('upload'):$('open-project');
 $(id).onchange=async e=>{
  const file=e.target.files?.[0];e.target.value='';
  if(!file)return;
  const rev=++revision;
  try{
   button.disabled=true;notify(load?uiText.readDrawing:uiText.readSaved);
   if(load){
    const result=await loadDrawing(file);
    if(rev!==revision)return;
    if(document.querySelector('dialog[open]'))return notify(uiText.closeBeforeFile);
    const src={...result,...trace(result.image),name:file.name,isSample:false};
    notify('');edit(src,{theme:state.config.theme});
   }else{
    if(file.size>18*1024*1024)throw Error(uiText.invalidProjectSize);
    const {source,model,opts}=await readProject(await file.text());
    if(rev!==revision)return;
    if(document.querySelector('dialog[open]'))return notify(uiText.closeBeforeProject);
    apply(source,opts,model);previewTop();notify(uiText.projectRestored);
   }
  }catch(e){if(rev===revision)notify(e.message)}
  finally{button.disabled=false}
 };
}
$('models').onclick=modelStudio(()=>state.config,(custom,assets)=>{
 const o={...state.config,custom,assets},next=layout(state.source,o);
 const keep=['wall','island'].every(k=>JSON.stringify(stock(custom,k))===JSON.stringify(stock(state.config.custom,k)));
 if(keep)copyCats(state.model,next);
 apply(state.source,o,next,keep);
},notify);

$('samples').onclick=()=>$('samples-dlg').showModal();
SAMPLES.forEach((s,i)=>{
 const b=make('button'),img=make('canvas'),label=make('span');
 img.width=216;img.height=152;thumbnail(img,sampleSource(s),s.area);
 label.append(make('b',s.area+' m² · '+s.name),make('small',[uiText.sample120,uiText.sample360,uiText.sample88,uiText.sample54][i]));
 b.append(img,label);
 b.onclick=()=>{revision++;$('samples-dlg').close();sample(i);previewTop()};
 $('sample-list').append(b);
});
$('sample-download').onclick=async()=>{
 try{await savePNG(sampleSource(SAMPLES[0]).image,'Jabbar-120sqm-source')}
 catch(e){$('samples-dlg').close();notify(e.message)}
};
$('details-button').onclick=()=>$('details').showModal();
views.forEach(b=>b.onclick=()=>mode(b.dataset.view));
$('overlay-btn').onclick=()=>{
 if(state.mode==='orbit')state.zones=!state.zones;else state.path=!state.path;
 mode(state.mode,true);view?.schedule();
};
$('zoom-in').onclick=()=>view.zoomBy(1.22);
$('zoom-out').onclick=()=>view.zoomBy(1/1.22);
$('reset-camera').onclick=()=>mode(state.mode);
function expand(){
 const on=document.body.classList.toggle('wide'),btn=$('expand');
 pressing(btn,on);btn.title=on?uiText.collapse:uiText.expand;
 btn.setAttribute('aria-label',btn.title);btn.replaceChildren(icon(on?'collapse':'expand'));
 for(const el of document.querySelectorAll('header,.intro,aside,.inventory'))el.inert=on;
 resize();
}
$('expand').onclick=expand;$('mobile-back').onclick=expand;
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&document.body.classList.contains('wide')&&!document.querySelector('dialog[open]'))expand();
});
document.querySelectorAll('[data-walk]').forEach(b=>{
 const step=()=>({left:()=>view.rotate(.206,0),right:()=>view.rotate(-.206,0),forward:()=>view.walk(.34),back:()=>view.walk(-.34)})[b.dataset.walk]();
 let delay,interval;
 function stop(){clearTimeout(delay);clearInterval(interval)}
 b.onpointerdown=e=>{if(e.button!==0)return;stop();b.setPointerCapture(e.pointerId);step();delay=setTimeout(()=>{interval=setInterval(step,140)},380)};
 b.onlostpointercapture=b.onpointercancel=b.onpointerup=stop;
 b.onclick=e=>{if(!e.detail)step()};
 window.addEventListener('blur',stop);
});

const cinema=filmController(view,notify,resize,icon);
$('movie').onclick=()=>cinema(state.model);
$('export').onclick=()=>$('output').showModal();
for(const b of document.querySelectorAll('[data-out]')){
 const k=b.dataset.out;

 b.onclick=async()=>{
  const m=state.model;
  $('output').close();
  try{
   if(k==='film')return cinema(m,true);
   if(k==='project'){
    const text=writeProject(state.source,m);
    saveBlob(new Blob([text],{type:'application/json'}),'Jabbar-'+m.area+'sqm-project.json');
    return;
   }
   if(k==='store'){
    if(m.info.count>220)throw Error(uiText.glbLimit);
    $('export').disabled=true;notify(uiText.prepareGlb);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    saveBlob(await modelFile(m),'Jabbar-'+m.area+'sqm.glb');
    notify(uiText.glbReady);
   }else await imageOutput(k,view,m,state.mode,state.zones,state.path);
  }catch(e){notify(e.message)}finally{$('export').disabled=false}
 };
}
async function boot(){
 const realData=realPack;
 for(const p of FIXTURES)realMeshes[p.id]=await importItem(textToBytes(realData[p.id]),p.id);
 try{
  const content=specialPack;
  for(const [id,raw] of Object.entries(content))displays[id]=await importItem(textToBytes(raw),'island');
 }catch{
  $('exhibits').disabled=true;notify(uiText.fallbackDisplays);
 }
 if(view)try{
  const library={custom:{},assets:{}};
  for(const [id,value] of Object.entries(nativePack)){
   const a=await importItem(textToBytes(value),id);
   library.assets[id]=a;
   const {color,accent,levels}=stock({},id);
   library.custom[id]={...a.dims,color,accent,...(levels?{levels}:{})};
  }
  starter=library;
 }catch{notify(uiText.useLite)}
 sample(0);
 starter=null;
 syncGraphics();
 $('loading').hidden=true;
 $('open-project').disabled=$('export').disabled=false;
 document.querySelector('main').inert=false;
}
boot().catch(()=>{
 $('loading').firstElementChild.textContent=uiText.retryLoad;
});
