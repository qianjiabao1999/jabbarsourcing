import {uiText,format} from './uiText.js';
import {loadPacks,nativePack} from './packs.js';
import {FIXTURES,fixtures,realMeshes,faceSpan} from './fixtures.js';
import {displays,classify} from './feature.js';
import {importItem,textToBytes} from './glb.js';
import {MODELS,stock,UNASSIGNED} from './models.js';
import {countPegs,pegStatus} from './peg-stock.js';
import {packingEditor} from './peg-editor.js';
import {fixtureInventory,hookCount,pegCount,showsHanging} from './fixture-stock.js';
import {stockMap} from './stock-map.js';
import {stockList,stockWorkbook} from './stock-list.js';
import {numberedCanvas} from './stock-drawing.js';
import {classicInventory} from './classic-stock.js';
import {CATS,SAMPLES,CONFIG,THEMES,layout,areaLabel,referenceLabel} from './plan.js';
import {estimatedRoom,recommend,phasedLayout} from './recommend.js';
import {placementTool} from './placement.js';
import {adjustRack,placements,restorePlacements} from './arrange.js';
import {auditProducts,displayCheck,displayPreview} from './display-check.js';
import {drawnName,sameRun,endList,drawingBasis} from './drawn-layout.js';
import {bill,setupQuote} from './quote.js';
import {quotePicks} from './quote-picks.js';
import {planView} from './plan-view.js';
import {routeMap} from './route.js';
import {loadDrawing,sampleSource,partSource} from './input.js';
import {trace} from './scan.js';
import {ModelView} from './scene.js';
import {drawPlan,fitView,overview,planFrame} from './draw.js';
import {icon,icons} from './icons.js';
import {$,editor,readArea,areaError,thumbnail,scaleText} from './editor.js';
import {filmController,imageOutput,savePNG,coverPreview} from './output.js';
import {labelZones} from './film.js';
import {zoneGuide,largeStore} from './zone-guide.js';
import {modelFile,saveBlob} from './library.js';
import {exportSet} from './export-kit.js';
import {rackNumber,racksOf} from './rack-label.js';
import {navigation,revealSpot} from './navigation.js';
import {showLayouts} from './layout-compare.js';
import {writeProject,readProject,sectionSnapshot} from './project.js';
import {recovery} from './recovery.js';
import {atSpot,rememberView,takeView} from './view-session.js';
import {modelStudio,frontView} from './lab.js';

icons();
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
let changed=false;
const historyPlans=[];
function replaceOK(){
 const warning=changed||state.source?.pendingZones?.size?
  (state.source?.pendingZones?.size||!drafts.saved?uiText.replacePlan:uiText.replaceSaved):'';
 const prompt=[picker.pending().length?uiText.switchPicks:'',warning].filter(Boolean).join('\n');
 return !prompt||confirm(prompt);
}
const inputMarker='jabbar.planner.pendingArea',scopeMarker='jabbar.planner.scopeOnce';
function pendingInput(){
 return state.config&&readArea(area.value)!==state.config.area;
}
// 临时输入只在原标签页与同一份已核实的草稿间续接。它从不进入工程和报价。
function retainInput(){
 try{
  sessionStorage.removeItem(inputMarker);
  if(!pendingInput())return true;
  if(!drafts.snapshot||area.value.length>32||!/^[\p{Nd}.,，．٫٬\s]*$/u.test(area.value))return false;
  sessionStorage.setItem(inputMarker,JSON.stringify({id:drafts.snapshot,value:area.value}));
  return true;
 }catch{return false}
}
window.addEventListener('beforeunload',e=>{
 if(state.source?.pendingZones?.size||changed&&!drafts.saved||pendingInput()&&!retainInput()){e.preventDefault();e.returnValue=true}
});
window.addEventListener('pagehide',()=>{
 if(!state.config)return;
 retainInput();
 const snapshot=!exporting&&!reading&&!$('screening').open?drafts.snapshot:null;
 rememberView(snapshot,state,activeRack(),view,chart.view,planFit?.scale,selectedSpot,visitRack);
});
const language=document.documentElement.lang.split('-')[0];
const picker=quotePicks(language);
for(const select of document.querySelectorAll('.locale')){
 select.value=language;
 select.onchange=async()=>{
  const next=select.value;
  select.value=language;
  if(!['zh','en','es','ar','fr','pt','ru','de','it','tr'].includes(next)||next===language)return;
  if(reading||drafts.busy||!state.model)return;
  if(failedFile&&!rememberFailure(failedFile)){$('file-alert').focus();return}
  if(pendingInput()){currentPlan();return}
  const picked=picker.pending().length>0;
  if(picked&&drafts.enabled&&!drafts.saved)drafts.save();
  if(await drafts.carry(next)){
   if(!picker.carry(next,state.exportTag)&&!confirm(uiText.confirmSwitch))return;
  }
  else{
   const only=state.source.onlyRacks===true;
   if(changed||picked||!state.source.isSample||historyPlans.length){
    if(!confirm(only?uiText.switchScope:uiText.confirmSwitch))return;
   }else if(only){
    // 关闭自动保存时只传给下一份相同示例，不开启草稿、不保存工程。
    try{sessionStorage.setItem(scopeMarker,JSON.stringify({next,time:Date.now()}))}
    catch{if(!confirm(uiText.switchScope))return}
   }
  }
  changed=false;
  location.assign((next==='zh'?'/':'/'+next+'/')+'store-planner/');
 };
}
const state={source:null,config:null,model:null,mode:'orbit',zones:false,path:true};
let starter=null;
const stage=$('stage'),flat=$('flat'),labels=$('overlay'),area=$('area');
const views=[...document.querySelectorAll('[data-view]')];
const pressing=(node,active)=>node.setAttribute('aria-pressed',String(!!active));
const make=(tag,txt)=>{const el=document.createElement(tag);if(txt!=null)el.textContent=txt;return el};
let noticeTimer,view,map,chosen,revision=0,reading=false,failedFile=null;
const chart=planView(flat,()=>map,()=>state.model,resize,inspectShelf,clearIssue);
const guide=zoneGuide($('zone-guide'),rack=>{
 if(!view?.active||state.mode!=='orbit'||failed)return;
 if(rack){
  frontRack=rack;view.focusRack(rack);
 }else{mode('inside');selectSpot(0)}
 $('view').focus({preventScroll:true});
});
function showWholeButton(){
 const away=state.mode!=='orbit'||view?.zoom>1.02||view?.pan.some(x=>Math.abs(x)>.02);
 $('whole-store').hidden=failed||!largeStore(state.model)||!away;
}
function nearZone(){
 return state.mode==='orbit'&&largeStore(state.model)&&view?.zoom>1.6;
}
let labeledRack=null;
function currentZone(){
 const rack=nearZone()&&frontRack&&CATS[frontRack.cat]?frontRack:null,button=$('zone-current');
 button.hidden=!rack;
 if(!rack||rack===labeledRack)return;
 labeledRack=rack;
 const name=CATS[rack.cat].name,number='#'+rackNumber(state.model,rack.id);
 button.querySelector('span').textContent=name;
 button.querySelector('bdi').textContent=number;
 button.setAttribute('aria-label',name+' · '+number+' · '+uiText.stockMap);
}
function overlayControl(){
 const btn=$('overlay-btn'),plan=state.mode==='plan',near=nearZone();
 const on=plan?state.path:state.zones;
 const text=near?uiText.allZones:plan?(on?uiText.hidePath:uiText.showPath):(on?uiText.hideZones:uiText.showZones);
 if(btn.textContent===text&&btn.hasAttribute('aria-haspopup')===near&&
    (near||btn.getAttribute('aria-pressed')===String(on)))return;
 btn.textContent=text;
 if(near){
  btn.removeAttribute('aria-pressed');btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls','navigator');
 }else{
  btn.removeAttribute('aria-haspopup');btn.removeAttribute('aria-controls');pressing(btn,on);
 }
}
function notify(msg){
 const n=$('notice');n.hidden=!msg;n.textContent=msg;
 clearTimeout(noticeTimer);
 noticeTimer=setTimeout(()=>n.hidden=true,4700);
}
function overlay(){
 if(view?.active&&state.mode==='inside'&&selectedSpot>=0&&!$('screening').open){
  const spot=state.model?.tour.spots[selectedSpot];
  if(!atSpot(spot,view.eye))markSpot(-1);
 }
 if(!view?.active||$('screening').open)return;
 showWholeButton();
 overlayControl();
 currentZone();
 if(state.mode!=='orbit'||!state.zones)return;
 const g=labels.getContext('2d'),w=stage.clientWidth,h=stage.clientHeight;
 fitView(g,w,h);
 if(largeStore(state.model)){
  if(!nearZone())guide.draw(g,view,w,h);
  else guide.hide();
 }else labelZones(g,view,state.model,w,h);
}
$('plan-overview').onclick=()=>chart.reset();
let stockLocation=null,planFit=null;
function resize(observed=false){
 if(!state.model||$('screening').open||!stage.clientWidth||!stage.clientHeight)return;
 const w=state.mode==='plan'?flat.clientWidth:stage.clientWidth,h=stage.clientHeight;
 if(state.mode==='plan'){
  const g=flat.getContext('2d');fitView(g,w,h);
  const numbers=chart.view.zoom>1?new Map(racksOf(state.model).map((r,i)=>[r.id,i+1])):null;
  const frame=planFrame(state.model,w,h);
  if(planFit?.model===state.model&&planFit.scale!==frame.scale){
   chart.view.pan=chart.view.pan.map(v=>v*frame.scale/planFit.scale);
  }
  planFit={model:state.model,scale:frame.scale};
  map=drawPlan(g,state.model,w,h,{frame,route:state.path,numbers,...chart.view});
  overview($('plan-overview'),state.model,map,w,h,chart.view.zoom,chart.view.selection);
  if(stockLocation&&(stockLocation.model!==state.model||stockLocation.id!==chart.view.selection)){
   stockLocation=null;$('stock-selection').hidden=$('located-quote').hidden=true;
  }
 }else view.size(w,h,observed===true);
}
let failed=false,exporting=false,edition=null,priorEdition=false;
try{view=new ModelView($('view'),row=>inspectShelf(row,true),notify);view.afterPaint=overlay}
catch{failed=true;state.mode='plan';$('fallback').hidden=false}
function syncGraphics(){
 $('models').disabled=failed;
 updateActions();
 for(const b of document.querySelectorAll('[data-out]')){
  // GLB 模型在 CPU 上构建，不需要 WebGL 预览上下文。
  if(['sheet','film'].includes(b.dataset.out))b.disabled=failed;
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
const drawingSize=new ResizeObserver(()=>resize(true));
drawingSize.observe(stage);drawingSize.observe(flat);
// 宽屏用同一组按钮放进画布工具栏，窄屏回到原操作行。按实际占用量
// 计算可用高度，兼顾草稿提示、较长的翻译和浏览器缩放，不随滚动缩小。
const desktop=matchMedia('(min-width:861px) and (min-height:541px)');
const spread=matchMedia('(pointer: coarse) and (min-width: 640px) and (max-width: 1024px) and (min-height: 540px) and (min-aspect-ratio: 3/4) and (max-aspect-ratio: 4/3), (horizontal-viewport-segments: 2)');
const workspace=document.querySelector('.workspace');
function fitWorkArea(){
 if((!desktop.matches&&!spread.matches)||document.body.classList.contains('wide')||!stage.offsetWidth)return;
 const top=el=>Math.round(el.getBoundingClientRect().top+scrollY);
 workspace.style.setProperty('--panel-top',top(workspace)+'px');
 workspace.style.setProperty('--drawing-top',top(stage)+'px');
 workspace.style.setProperty('--jump-h',$('jump-bar').offsetHeight+'px');
}
function moveRackTools(){
 const host=desktop.matches?$('rack-tools'):document.querySelector('.placement-row');
 host.append($('add-rack'),$('quick-stock'),$('undo-placement'));
 fitWorkArea();
}
let measureFrame;
const panels=new ResizeObserver(()=>{
 cancelAnimationFrame(measureFrame);
 measureFrame=requestAnimationFrame(fitWorkArea);
});
for(const el of document.querySelectorAll('header,.intro,.local-info,.notices,#preview .toolbar,#feedback,#jump-bar'))panels.observe(el);
desktop.addEventListener('change',moveRackTools);
spread.addEventListener('change',fitWorkArea);
window.addEventListener('resize',fitWorkArea);
// 横屏极低视口切换到整窗滚动时，浏览器可能仍沿用原来内层的滚动位置。
const shortPanel=matchMedia('(pointer:coarse) and (max-height:230px)');
shortPanel.addEventListener('change',()=>{
 const field=document.activeElement;
 if(!shortPanel.matches||!field?.matches('#quick-panel[open] :is(input,select),#edit[open] :is(input,select)'))return;
 requestAnimationFrame(()=>{
  if(!shortPanel.matches||document.activeElement!==field)return;
  const r=field.getBoundingClientRect(),box=field.closest('dialog').getBoundingClientRect();
  if(r.top<box.top+4||r.bottom>box.bottom-4)field.scrollIntoView({block:'center',behavior:'instant'});
 });
});
// WebKit 转屏可能沿用旧滚动位置。只保持已贴顶的工作区，不把正在读清单的人拉回画布。
const shortWide=matchMedia('(orientation:landscape) and (max-height:540px)');
const touchLayout=matchMedia('(pointer:coarse)');
let turning=0,previewWidth=innerWidth,atToolbar=false;
function trackToolbar(){
 if(!turning&&touchLayout.matches&&previewWidth===innerWidth)
  atToolbar=Math.abs($('preview').getBoundingClientRect().top)<=16;
}
function cancelTurn(){
 cancelAnimationFrame(turning);
 turning=0;
}
function alignPreview(){
 cancelTurn();
 const mode=state.mode;
 turning=requestAnimationFrame(()=>{
  turning=requestAnimationFrame(()=>{
   turning=0;
   if(state.mode!==mode||document.body.classList.contains('wide')||
      document.querySelector('dialog[open],input:focus,textarea:focus,select:focus'))return;
   $('preview').scrollIntoView({block:'start',behavior:'instant'});
   resize();
   trackToolbar();
  });
 });
}
window.addEventListener('scroll',trackToolbar,{passive:true});
for(const event of ['touchstart','pointerdown','wheel','keydown'])
 window.addEventListener(event,cancelTurn,{passive:true,capture:true});
window.addEventListener('resize',()=>{
 if(previewWidth===innerWidth)return;
 previewWidth=innerWidth;
 if(touchLayout.matches&&atToolbar&&!shortWide.matches&&!document.querySelector('dialog[open]'))alignPreview();
});
shortWide.addEventListener('change',()=>{
 const visible=stage.getBoundingClientRect();
 if(state.mode!=='inside'||visible.bottom<=0||visible.top>=innerHeight||document.querySelector('dialog[open]'))return;
 alignPreview();
});
moveRackTools();
for(const k of ['theme','edit-theme'])THEMES.forEach((t,i)=>$(k).add(new Option(t.name,i)));
CATS.forEach((c,i)=>$('shelf-cat').add(new Option(c.name,i)));
for(const p of FIXTURES.filter(v=>v.wall))$('same-id').add(new Option(p.name,p.id));
const cameras=new Map();
let selectedSpot=-1,frontRack=null,visitRack=null;
function activeRack(){
 if(state.mode==='orbit')return frontRack;
 const id=state.mode==='plan'?chart.view.selection:state.model.tour.spots[selectedSpot]?.unit;
 return id?state.model.units.find(r=>r.id===id&&r.type!=='counter')||null:null;
}
const showNavigation=navigation(()=>({
 model:state.model,flatOnly:failed||!view,focused:activeRack(),
 position:state.mode==='inside'?view?.pose():null,spot:state.mode==='inside'?selectedSpot:-1
}),(key,target,focused)=>{
 mode(key);
 if(focused)frontRack=focused;
 visitRack=key==='inside'?null:target;
 if(key==='plan')chart.focusRack(target);
 else if(key==='inside')selectSpot(target);
 else view.focusRack(target);
 previewTop();(key==='plan'?flat:$('view')).focus({preventScroll:true});
});
function mode(key,keep=false,reset=false){
 const plan=key==='plan',inside=key==='inside',orbit=key==='orbit';
 if(!plan&&(failed||!view||inside&&!state.model.tour.spots.length))return;
 if(view?.active&&!view.lost&&view.model===state.model&&key!==state.mode&&state.mode!=='plan'){
  cameras.set(state.mode,{pose:view.pose(),spot:selectedSpot,rack:frontRack?.id});
 }
 if(reset)cameras.delete(key);
 if(reset||inside)visitRack=null;
 if(reset&&orbit)frontRack=null;
 if(key!=='orbit'||reset)view?.select(null);
 state.mode=key;$('preview').dataset.mode=key;
 const whole=$('whole-store'),host=plan?$('jump-bar'):stage;
 if(whole.parentElement!==host)host.prepend(whole);
 views.forEach(b=>{
  pressing(b,b.dataset.view===key);
  b.disabled=(b.dataset.view==='inside'&&!state.model.tour.spots.length)||(b.dataset.view!=='plan'&&failed);
 });
 flat.hidden=!plan;$('view').hidden=plan;$('plan-overview').hidden=true;
 labels.hidden=!orbit||!state.zones;
 guide.hide();$('zone-current').hidden=true;
 showWholeButton();
 const controls=$('tools3d'),parent=plan?$('plan-bar'):stage;
 if(controls.parentElement!==parent)parent.append(controls);
 $('plan-bar').hidden=!plan;controls.hidden=inside;showNavigation(inside);
 $('reset-camera').disabled=false;
 $('rack-hover').hidden=true;

 $('overlay-btn').hidden=inside;
 overlayControl();
 $('overlay-btn').disabled=plan&&!state.model.tour.path.length;
 $('hint').hidden=plan;$('hint').textContent=inside?uiText.hintWalk:uiText.hintOrbit;
 if(view){
  view.active=!plan;
  if(inside&&keep)markSpot(selectedSpot);
  if(view.active&&!keep&&cameras.has(key)){
   const saved=cameras.get(key);
   view.place(saved.pose,false);
   if(inside)markSpot(saved.spot);
  }else if(view.active&&!keep){view.setMode(key);if(inside){
   const {tour}=state.model;
   if(tour.cover){view.place(structuredClone(tour.cover),false);markSpot(-1)}
   else selectSpot(tour.featured||0);
  }}
 }
 if(orbit)view?.select(frontRack);
 fitWorkArea();resize();
}

function markSpot(i){
 selectedSpot=i;
 const rail=$('spots'),items=[...rail.querySelectorAll('[data-spot]')];
 items.forEach((t,j)=>pressing(t,j===i));
 if(items[i])requestAnimationFrame(()=>{
  if(rail.hidden||!items[i].isConnected||selectedSpot!==i)return;
  revealSpot(items[i]);
 });
}
function selectSpot(i,from=view.eye){
 const {tour,units}=state.model;
 let spot=tour.spots[i];if(!spot)return;
 if(spot.close){
  const id=units.includes(frontRack)?frontRack.id:chart.view.selection;
  const next=tour.closeUp(id,from);
  if(next)tour.spots[i]=spot=next;
  const b=$('spots').querySelector('[data-spot="'+i+'"]');
  if(b)b.textContent=spot.name+' #'+rackNumber(state.model,spot.unit);
 }
 markSpot(i);
 view.spot(spot);
}
function addSpots(){
 $('spots').replaceChildren();
 const {tour}=state.model;
 const pin=make('button',uiText.pinView);
 pin.className='pin-view';
 const refresh=()=>{
  pin.textContent=tour.cover?uiText.unpinView:uiText.pinView;
  pressing(pin,!!tour.cover);
 };
 pin.onclick=()=>{
  tour.cover=tour.cover?null:view.pose();
  state.model.lockedCover=tour.cover;
  $('cover-reset').hidden=true;drafts.save();
  refresh();
  notify(tour.cover?uiText.viewPinned:uiText.viewAuto);
 };
 refresh();
 $('spots').append(pin);
 tour.spots.forEach((spot,i)=>{
  const b=make('button',spot.name);
  b.dataset.spot=String(i);
  b.onclick=()=>selectSpot(i);
  $('spots').append(b);
 });
}
function commitPlacement(model,id){
 apply(state.source,state.config,model,true);
 if($('shelf').open)$('shelf').close();
 chart.view.mark=false;chart.view.selection=id||null;
 if(state.mode==='plan'){
  const rack=model.units.find(r=>r.id===id);
  if(chart.view.zoom>1&&rack)chart.focusRack(rack);
  resize();
 }
 notify(uiText.layoutSaved);
}
const place=placementTool(commitPlacement,inspectShelf);
function locateRack(rack,caption,target){
 // 先用离开时的柜号保存 3D 镜头，再定位编号图中新选的柜位。
 mode('plan');visitRack=frontRack=rack;chart.focusRack(rack);
 if(typeof caption==='string'){
  stockLocation={model:state.model,id:rack.id,target};
  const ask=$('located-quote');
  ask.hidden=!target;
  if(target){
   ask.textContent=uiText.pickAsk+' · #'+target.number;
   ask.setAttribute('aria-label',uiText.pickAsk+' · '+target.name+' · #'+target.number);
  }
  $('stock-selection').textContent=caption;$('stock-selection').hidden=false;
  flat.setAttribute('aria-label',uiText.plan+' · '+caption);
 }
 previewTop();flat.focus({preventScroll:true});
}
const syncCheck=displayCheck(()=>state.model,locateRack,inspectShelf,()=>state.source,scroll=>resumeQuote(scroll));
function askForRack(target){
 if(!target||target.edition!==edition?.common.edition||stockLocation?.model!==state.model||
    stockLocation.id!==chart.view.selection||$('quote-plan').disabled)return;
 resumeQuote(0,target);
}
$('located-quote').onclick=()=>askForRack(stockLocation?.target);
const openStock=stockMap(locateRack,inspectShelf,askForRack);
const stockData=set=>set.stockData??=stockList(set);
$('zone-current').onclick=()=>{
 if(!frontRack||reading||failedFile||exporting||!currentPlan()||!nearZone())return;
 try{openStock(stockData(edition),frontRack.id,frontRack.cat)}
 catch(e){notify(e.message)}
};
for(const button of document.querySelectorAll('[data-stock-map]'))button.onclick=()=>{
 if(reading||failedFile||exporting||!state.model?.info.count||!currentPlan())return;
 try{
  const data=stockData(edition);
  button.closest('dialog')?.close();
  openStock(data,chart.view.selection);
 }catch(e){notify(e.message)}
};
$('add-rack').onclick=()=>{if(currentPlan())place(state.model)};
// 小屏底部编辑面板借用同一组输入控件。关闭面板也保留待确认的面积。
const quickPanel=$('quick-panel'),quickFields=$('quick-fields');
const quickInputs=[area.closest('.field-pair'),$('area-info'),$('area-change'),$('area-actions'),$('area-basis'),$('reset-scale'),$('restore-initial'),$('series').closest('label'),$('fronts-box'),$('strategy-field'),$('compare-goals')];
$('quick-edit').onclick=()=>{
 quickFields.append(...quickInputs);
 quickPanel.showModal();quickFields.scrollTop=0;
};
quickPanel.addEventListener('close',()=>{if(!quickPanel.open)$('cad-result').after(...quickInputs)});
$('quick-stock').onclick=()=>$('check-stock').click();
function selected(){
 if(!chosen)return null;
 const key=$('same-size').hidden?chosen.fixture:$('same-id').value;
 return {...chosen,cat:+$('shelf-cat').value,fixture:key,levels:fixtures[key]?.decks.length??chosen.levels};
}
function displayTargets(){
 const units=state.model.units,scope=$('bulk-scope').value;
 return scope==='run'?sameRun(units,chosen):scope==='group'?units.filter(r=>r.type!=='counter'&&r.cat===chosen.cat):[chosen];
}
function updateStockPreview(){
 if(chosen)displayPreview(state.model,displayTargets(),selected());
}
$('shelf-cat').onchange=$('same-id').onchange=updateStockPreview;
$('move-rack').onclick=()=>{if(chosen)place(state.model,selected())};
$('copy-rack').onclick=()=>{if(chosen)place(state.model,selected(),true)};
$('delete-rack').onclick=()=>{
 if(!chosen||!confirm(uiText.deleteCheck))return;
 try{commitPlacement(adjustRack(state.model,chosen,true))}
 catch(e){$('shelf-info').textContent=e.message}
};
const openPacking=packingEditor(()=>state.model,packing=>{
 const config={...state.config,packing},next={...state.model,config,units:state.model.units.map(r=>({...r}))};
 apply(state.source,config,next,true);
 if($('shelf').open)$('shelf').close();
 notify(uiText.packApplied);
});
$('pack-rack').onclick=()=>{if(chosen)openPacking(chosen)};
function inspectShelf(row,fromScene=false){
 if(!row)return;
 // 从清单查看另一柜不改变背后的镜头，取消后还原当前选框。
 if(fromScene&&row.type!=='counter')visitRack=frontRack=row;
 if(row.type==='counter')return notify(format(uiText.counterSize,row.w.toFixed(2),row.d.toFixed(2)));
 chosen=row;view?.select(row);
 const fixture=row.fixture&&fixtures[row.fixture];
 const name=fixture?fixture.name:row.drawing?drawnName(row):
  row.exhibit==='beauty'?uiText.beautyDisplay:row.exhibit==='toys'?uiText.toyDisplay:row.type==='wall'?uiText.wallSingle:uiText.gondolas;
 const dims=fixture?[fixture.w,fixture.d,fixture.h]:[row.w,row.d,row.size].map(v=>Math.round(v*1000));
 const info=['#'+rackNumber(state.model,row.id),name,dims.join(' × ')+' mm'];
 if(row.estimated)info.push(uiText.heightEstimate);
 if(row.drawing==='table'&&!fixture)info.push(row.tiers?uiText.tierMeasure+' · '+row.tiers.map(pair=>pair.map(v=>Math.round(v*1000)).join(' × ')).join(' / ')+' mm':uiText.tierGuess);
 if(fixture)info.push(fixture.key==='hook'?uiText.hookInfo:format(uiText.deckCount,fixture.decks.length));
 else if(!row.exhibit)info.push(row.mount?format(uiText.mixedEstimate,row.levels,row.mount.count):format(uiText.levelCount,row.levels));
 $('pack-rack').hidden=!pegCount(row)||row.cat===UNASSIGNED;
 if(pegCount(row))info.push(pegStatus(state.model.config,row));
 $('shelf-info').textContent=info.join(' · ');
 $('stock-origin').textContent=row.manual?uiText.byHand:row.use?uiText.fromPlan+' · '+drawnName(row):uiText.suggestedStock;
 const rowSize=sameRun(state.model.units,row).length;
 const groupSize=state.model.units.filter(r=>r.type!=='counter'&&r.cat===row.cat).length;
 const select=$('bulk-scope');select.replaceChildren(new Option(uiText.oneRack,'one'));
 if(rowSize>1)select.add(new Option(format(uiText.sameRun,rowSize),'run'));
 if(groupSize>1)select.add(new Option(format(uiText.sameDept,groupSize),'group'));
 $('bulk-label').hidden=select.options.length<2;
 $('same-size').hidden=!row.fixture||row.type!=='wall';
 $('same-id').value=row.fixture||'';
 $('shelf-cat').value=String(row.cat);
 select.onchange=()=>{
  const single=select.value==='one';
  $('same-size').hidden=!single||!row.fixture||row.type!=='wall';
  $('follow-theme').hidden=!single||!row.manual;
  $('one-only').hidden=!single;
  updateStockPreview();
 };
 select.onchange();
 $('front-open').hidden=failed;
 $('shelf').showModal();
 $('shelf').querySelector('.shelf-body').scrollTop=0;
}
$('front-open').onclick=()=>{
 if(!chosen)return;
 const row=selected();
 // 预览尚未保存的换款和分区，关闭后只有点“应用”才改变方案。
 classify({config:state.config,units:[row],info:{}});
 if(!frontView(state.model,row))$('shelf-info').textContent=uiText.previewFailed;
};
// 原生 close 可能在下一次打开后才送达，不能取消新选中的货架。
$('shelf').addEventListener('close',()=>{
 if($('shelf').open)return;
 view?.select(state.mode==='orbit'?frontRack:null);chosen=null;
});
$('follow-theme').onclick=()=>{
 if(!chosen?.manual)return;
 try{
  const initial=layout(state.source,state.config).units.find(r=>r.id===chosen.id);
  const cat=initial?.cat??THEMES[state.config.theme].categories[0];
  const model={...state.model,units:state.model.units.map(r=>r===chosen?{...r,cat,manual:false}:r)};
  apply(state.source,state.config,model,true);
  $('shelf').close();notify(format(uiText.appliedCategory,CATS[cat].name));
 }catch(e){$('shelf-info').textContent=e.message}
};
$('save-shelf').onclick=()=>{
 if(!chosen)return;
 const k=+$('shelf-cat').value;
 const scope=$('bulk-scope').value;
 if(scope!=='one'){
  const units=state.model.units;
  const targets=new Set(displayTargets());
  if(!confirm(format(uiText.bulkCheck,targets.size,CATS[k].name)))return;
  const next={...state.model,units:units.map(r=>targets.has(r)?{...r,cat:k,manual:true}:r)};
  try{apply(state.source,state.config,next,true);$('shelf').close();notify(format(uiText.appliedCategory,CATS[k].name))}
  catch(e){$('shelf-info').textContent=e.message}
  return;
 }
 if(k===chosen.cat&&($('same-size').hidden||chosen.fixture===$('same-id').value)){
  $('shelf').close();return;
 }
 const change={cat:k,manual:chosen.manual||k!==chosen.cat};
 if(!$('same-size').hidden){
  const f=fixtures[$('same-id').value];
  change.fixture=f.id;change.levels=f.decks.length;
  if(f.id!==chosen.fixture&&!chosen.placed){
   change.fixedFixture=f.id!==layout(state.source,state.config).units.find(r=>r.id===chosen.id)?.fixture;
  }
 }
 const model={...state.model,units:state.model.units.map(r=>r===chosen?{...r,...change}:r)};
 try{
  apply(state.source,state.config,model,true);
  $('shelf').close();notify(format(uiText.appliedCategory,CATS[k].name));
 }catch(e){$('shelf').close();notify(e.message)}
};
$('review-plan').onclick=()=>{previewTop();$('preview').focus({preventScroll:true})};
let selectedIssue=null,defaultNotes='';
function expandNotes(expanded){
 $('review-notes').setAttribute('aria-expanded',String(expanded));
 $('feedback').classList.toggle('expanded',expanded);
}
$('review-notes').onclick=()=>{
 if(selectedIssue){
  clearIssue();chart.reset();expandNotes(true);return;
 }
 expandNotes($('review-notes').getAttribute('aria-expanded')!=='true');
};
$('review-stock').onclick=()=>$('check-stock').click();
function clearIssue(){
 if(!selectedIssue)return;
 selectedIssue=null;
 for(const b of document.querySelectorAll('.gap-link'))b.removeAttribute('aria-current');
 expandNotes(false);
 $('notes').textContent=defaultNotes;$('notes').hidden=!defaultNotes;
 $('fix-gap').textContent=uiText.fixGap;
}
function chooseIssue(m,id,text,gap){
 const number=rackNumber(m,id);
 if(!number)return;
 selectedIssue={model:m,id,gap};
 expandNotes(true);
 $('notes').hidden=false;$('notes').textContent='#'+number+' · '+text;
 $('fix-gap').textContent=uiText.fixGap+' #'+number;
}
$('cad-locate').onclick=()=>{
 const m=state.model,ids=[...(m.review?.bad||[])];
 if(!ids.length)return;
 const i=((+$('cad-locate').dataset.last||0)%ids.length);
 $('cad-locate').dataset.last=String(i+1);
 const r=m.units.find(t=>t.id===ids[i]);if(!r)return;
 const problem=m.review.conflicts.find(c=>c.id===r.id||c.other===r.id);
 const detail={entry:uiText.moveEntry,overlap:uiText.moveOverlap,outside:uiText.moveOutside,block:uiText.moveBlock};
 mode('plan');chart.focusRack(r);previewTop();flat.focus({preventScroll:true});
 chooseIssue(m,r.id,(i+1)+' / '+ids.length+' · '+detail[problem.kind]);
};
function sideToAdjust(m,g){
 const pair=m.units.filter(u=>u.type!=='counter'&&(u.id===g.rack||u.id===g.opposite));
 return pair.find(u=>u.placed)||pair.find(u=>u.type==='island')||pair[0];
}
function gapLabel(m,key){
 return {facing:uiText.shelfGapLabel,closest:m.closest?.obstacle==='column'?uiText.columnGapLabel:uiText.obstacleGapLabel,
  radial:uiText.round,checkout:uiText.checkoutGapLabel}[key];
}
const gapValue=(key,gap)=>gap.d.toFixed(key==='closest'?2:3)+' m';
function gapLink(id,m,key){
 const button=$(id),gap=key&&m[key];
 button.hidden=!gap;
 button.dataset.measure=key||'';
 if(!gap)return;
 const label=gapLabel(m,key);
 const value=make('bdi',gapValue(key,gap));
 value.dir='ltr';
 button.querySelector('span').replaceChildren(label+' ',value);
 button.title=uiText.locate+' · '+label+' '+value.textContent;
 button.setAttribute('aria-label',button.title);
}
function locateIssue(key){
 const m=state.model,gap=m[key];
 if(!gap)return;
 const row=sideToAdjust(m,gap);
 if(!row)return;
 mode('plan');visitRack=null;chart.locate(key,row.id);
 describeGap(key,row,gap);
 previewTop();flat.focus({preventScroll:true});
}
function describeGap(key,row,gap){
 const m=state.model;
 chooseIssue(m,row.id,gapLabel(m,key)+' · '+gapValue(key,gap),gap);
 for(const b of document.querySelectorAll('.gap-link'))if(b.dataset.measure===key)b.setAttribute('aria-current','location');
 flat.setAttribute('aria-label',$('notes').textContent);
}
$('locate-gap').onclick=()=>locateIssue(state.model.cashTight?'checkout':'closest');
$('locate-obstacle').onclick=()=>locateIssue('closest');
$('walk-gap').onclick=$('gap-measured').onclick=$('locate-aisle').onclick=()=>locateIssue('facing');
function narrowest(m){
 return [m.facing,m.radial].filter(g=>g&&g.d<m.config.spacing-1e-5).sort((a,b)=>a.d-b.d)[0]||(m.cashTight?m.checkout:null);
}
$('fix-gap').onclick=()=>{
 if(!currentPlan())return;
 const m=state.model,g=narrowest(m);
 if(selectedIssue?.model===m&&selectedIssue.id===chart.view.selection){
  const r=m.units.find(u=>u.id===selectedIssue.id);
  if(r)return place(m,r,false,true,selectedIssue.gap);
 }
 if(m.review?.bad.size){
  const ids=[...m.review.bad],index=Number($('cad-locate').dataset.last)||1;
  const unit=m.units.find(r=>r.id===ids[(index-1)%ids.length]);
  if(unit)return place(m,unit,false,true);
 }
 if(!g)return;
 const row=sideToAdjust(m,g);
 if(row)place(m,row,false,true,g);
};
$('gap-round').onclick=()=>locateIssue('radial');

let previewTimer;
function warning(msg=''){
 const nextArea=readArea(area.value),pending=nextArea!==state.config.area;
 const status=$('area-change'),{source,model}=state;
 clearTimeout(previewTimer);status.hidden=true;
 $('reset-scale').hidden=!source.cad||nextArea===model.paperArea;
 if(pending&&nextArea&&model.drawn&&!msg){
  previewTimer=setTimeout(()=>{
   try{
    const next=layout(source,{...state.config,area:nextArea});
    status.textContent=scaleText(model,next);
   }catch(e){status.textContent=e.message}
   status.hidden=false;
  },180);
 }
 drafts.pending(pending,nextArea);
 $('area-info').textContent=msg||(pending?format(uiText.pendingArea,state.config.area):'');
 area.setAttribute('aria-invalid',String(!!msg));
 $('restore-area').hidden=!msg;
 updateActions();
}
function sourceType(){
 if(state.source?.areaOnly)return uiText.areaPlan;
 return state.source?.isSample?uiText.examples:state.source?.saved?uiText.savedFile:uiText.localFile;
}
const pendingImport='jabbar.planner.failedImport';
function rememberFailure(id){
 try{
  if(id)sessionStorage.setItem(pendingImport,id);
  else sessionStorage.removeItem(pendingImport);
  return true;
 }catch{return false}
}
function fileAlert(id=null,message=''){
 failedFile=id;
 rememberFailure(id);
 $('file-alert').hidden=!id;$('file-error').textContent=message;
 updateActions();
 if(id)$('file-alert').focus();
}
$('keep-plan').onclick=()=>{fileAlert();$('preview').focus()};
$('retry-file').onclick=()=>{if(failedFile&&!reading)$(failedFile).click()};
function updateActions(){
 const stale=!state.config||area.getAttribute('aria-invalid')==='true'||readArea(area.value)!==state.config.area;
 const different=!!state.config&&readArea(area.value)!==state.config.area;
 $('quick-edit').classList.toggle('pending',different);
 if(state.model)$('plan-label').textContent=stale?$('area-info').textContent:
  sourceType()+' · '+state.config.area+' m² · '+format(uiText.totalCount,state.model.info.count);
 const starter=state.source?.starterRoom;
 $('apply-area').hidden=(!different&&!starter)||!readArea(area.value);
 $('apply-area').textContent=starter||state.source?.areaOnly?uiText.generateArea:uiText.applyArea;
 if(different)$('restore-area').hidden=false;
 $('area-actions').hidden=$('apply-area').hidden&&$('restore-area').hidden;
 if(failedFile&&state.model)$('file-active').textContent=format(uiText.openFailed,sourceType()+' · '+state.config.area+' m² · '+format(uiText.totalCount,state.model.info.count));
 const locked=stale||!!failedFile||reading||!$('loading').hidden;
 $('export').disabled=locked||exporting;
 for(const b of document.querySelectorAll('[data-stock-map],.export-stock [data-out],.number-downloads [data-out]')){
  b.disabled=locked||exporting||!state.model?.info.count;
 }
 document.querySelector('.export-stock').hidden=!state.model?.info.count;
 $('movie').disabled=locked||failed||exporting;
 $('fix-gap').disabled=$('add-rack').disabled=stale;
 $('located-quote').disabled=$('quote-preview-cta').disabled=$('quote-plan').disabled=$('quote-details').disabled=$('quote-list').disabled=locked;
 document.querySelector('.planner-footer .main').setAttribute('aria-disabled',String(locked));
}
function quoteLabels(count){
 const label=editActive?uiText.updateDesign:count?uiText.quotePlan:uiText.manualPlan;
 $('quote-plan').textContent=!editActive&&count?uiText.quote:label;
 $('quote-plan').setAttribute('aria-label',label);
 $('quote-preview-cta').textContent=$('quote-list').textContent=$('quote-details').textContent=label;
 document.querySelector('.planner-footer .main').textContent=$('quote-plan').textContent;
}
function sync(preserveArea=false){
 clearIssue();expandNotes(false);
 const {source,config:o,model:m}=state,{info}=m;
 syncCheck();
 $('source-name').textContent=source.areaOnly?o.area+' m²':source.name;
 $('source-name').title=$('source-name').textContent;
 $('source-type').textContent=sourceType();
 const basis=source.areaOnly?source.room?format(uiText.roomHint,m.box.w.toFixed(2),m.box.d.toFixed(2),m.door.width.toFixed(2))+' · '+uiText[roomSide(m.door)]:
  format(uiText.assumedRoom,m.box.w.toFixed(2),m.box.d.toFixed(2)):
  source.starterRoom?uiText.areaPrompt:m.drawn?uiText.drawingPriority:uiText.areaRange;
 $('area-basis').textContent=(o.smart&&!m.drawn?uiText[o.direction]+' · ':'')+basis;
 thumbnail($('thumb'),source,o.area);
 if(!preserveArea&&readArea(area.value)!==o.area)area.value=String(o.area);
 warning(preserveArea&&!readArea(area.value)?areaError:'');
 $('theme').value=String(o.theme);
 $('gap').value=String(Math.round(o.spacing*100));showGap();
 for(const k of ['cash','walls','exhibits'])$(k).checked=o[k];
 $('style').value=o.style;
 document.querySelectorAll('[data-dir]').forEach(b=>pressing(b,b.dataset.dir===(o.smart?'smart':o.direction)));
 const real=o.series!=='classic';
 $('series').value=o.series;$('fronts').value=o.fronts;
 const drawn=!!m.drawn;
 $('reset-text').textContent=source.cad?uiText.restoreZone:uiText.reset;
 $('restore-initial').hidden=!source.areaOnly||!source.initialArea||source.initialArea===o.area;
 $('restore-initial').textContent=format(uiText.restoreInitial,source.initialArea??o.area);
 $('compare-goals').hidden=$('strategy-field').hidden=drawn||o.series!=='real'||!source.areaOnly&&!o.flow;
 $('strategy').value=o.strategy||'balanced';
 $('cad-result').hidden=!source.cad;
 $('cad-result').textContent=source.cad?[areaLabel(source.cad,source.cad.active,m.role),
  uiText[drawingBasis(m)],
   m.outlineChanged&&uiText.boundaryEdited,
   source.pendingZones?.size&&format(uiText.pendingZones,[...source.pendingZones.keys()].map(k=>k+1).join(', ')),
  format(uiText.insideEstimate,m.paperArea),referenceLabel(source.cad),m.sales&&format(uiText.salesReported,m.sales),
  drawn&&format(uiText.cadCounts,m.review.rows,m.review.ends)].filter(Boolean).join(' · '):'';
 $('cad-locate').hidden=!m.review?.bad.size;
 $('series').closest('label').hidden=drawn;
 $('axis').hidden=$('directions').hidden=drawn;
 $('walls').closest('.switches').hidden=drawn;
 $('fronts-box').hidden=drawn||!real||!o.walls;
 $('exhibits').closest('.display-option').hidden=real||drawn;
 $('peg-control').hidden=!o.packing&&!m.units.some(u=>pegCount(u)&&u.cat!==UNASSIGNED);
 const mounted=[...m.inventory.pegs.values()];
 $('pack-status').textContent=mounted.length?format(uiText.hungCount,mounted.reduce((n,x)=>n+x.output.length,0),mounted.reduce((n,x)=>n+x.free,0)):'';
 $('show-pegs').checked=o.showPegs!==false;
 $('isle-label').textContent=real||drawn?uiText.fixtureUnits:info.special?uiText.customUnits:uiText.gondolas;
 $('wall-n').textContent=info.wall;$('isle-n').textContent=info.island;
 $('cash-n').textContent=info.cash;$('lining').textContent=info.length;
 $('count-total').textContent=format(uiText.totalCount,info.count);
 quoteLabels(info.count);
 $('cad-locate').dataset.last='0';
 $('fix-gap').hidden=!m.review?.bad.size&&!narrowest(m);
 $('gap-measured').hidden=!m.facing;
 $('gap-measured').textContent=m.facing?format(uiText.minFacing,m.facing.d.toFixed(3)):'';
 $('gap-round').hidden=!m.radial;
 $('gap-round').textContent=m.radial?format(uiText.roundGap,m.radial.d.toFixed(3)):'';
 $('gap-round').classList.toggle('tight',!!m.radial&&m.radial.d<o.spacing-1e-5);
 $('gap-measured').classList.toggle('tight',!!m.facing&&m.facing.d<o.spacing-1e-5);
 const tightAisle=m.facing&&m.facing.d<o.spacing-1e-5;
 gapLink('locate-aisle',m,tightAisle||m.closest||m.cashTight?'facing':null);
 $('locate-aisle').classList.toggle('clear-gap',!tightAisle);
 gapLink('locate-gap',m,m.cashTight?'checkout':'closest');
 gapLink('locate-obstacle',m,m.cashTight?'closest':null);
 const a=stock(o.custom,'wall'),b=stock(o.custom,'island');
 $('scale-tip').textContent=format(uiText.standardSizes,a.w,b.w);
 $('parts-tip').textContent=format(uiText.sizeKey,[a.w,a.d,a.h].join(' × '),[b.w,b.d,b.h].join(' × '));
 const notes=[...m.notes],inventory=m.inventory;
 if(m.unconfirmed)notes.unshift(format(uiText.candidateCount,m.unconfirmed));
 if(m.excludedCount)notes.unshift(format(uiText.excludedAreas,source.cad.excluded.join(' / ')));
 const pending=m.units.filter(r=>r.type!=='counter'&&r.cat===UNASSIGNED).length;
 if(pending)notes.push(uiText.unassigned+' × '+pending+' · '+uiText.pendingDisplay);
 if(drawn)$('scale-tip').textContent=(m.entryConfirmed?uiText.cadChecked:uiText.cadQuote);
 if(m.glazing)notes.unshift(uiText.glassOverlap);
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
 const blocked=inventory.audit.blocked;
 $('cad-locate').textContent=uiText.conflicts+' · '+(m.review?.bad.size||0);
 $('cad-locate').title=uiText.cadLocate;
 $('walk-gap').hidden=!m.facing;
 if(m.facing){
  $('walk-gap').textContent=m.facing.d.toFixed(3)+' m';
  $('walk-gap').setAttribute('aria-label',uiText.locateAisle+' · '+$('walk-gap').textContent);
  $('walk-gap').title=$('walk-gap').getAttribute('aria-label');
 }
 $('review-stock').hidden=!pending&&!blocked&&!inventory.misses;
 $('review-stock').textContent=pending?uiText.unassigned+' · '+pending:blocked?uiText.unfit+' · '+blocked:format(uiText.emptyLevelCount,inventory.misses);
 $('check-stock').textContent=[uiText.stockCheck,pending&&uiText.unassigned+' × '+pending,inventory.misses&&format(uiText.emptyLevelCount,inventory.misses),blocked&&format(uiText.noFitCount,blocked)].filter(Boolean).join(' · ');
 $('check-stock').classList.toggle('missing',!!(inventory.misses||blocked||pending));
 $('check-stock').disabled=!info.count;
 $('quick-stock').disabled=!info.count;
 $('quick-stock').classList.toggle('pending',!!(inventory.misses||blocked||pending));
 const emptyLabel=inventory?.misses?format(uiText.noStock,inventory.misses)+(inventory.ends?' · '+format(uiText.endOnly,inventory.ends):''):'';
 if(emptyLabel)notes.push(emptyLabel);
 $('notes').hidden=!notes.length;$('notes').textContent=defaultNotes=notes.join(' ');
 $('feedback').hidden=!notes.length&&!blocked;
 $('review-notes').hidden=!notes.length;
 if(!notes.length||!pending&&!blocked&&!inventory.misses&&!m.review?.bad.size&&!narrowest(m)||m.glazing)expandNotes(true);
 $('mini-stats').textContent=o.area+' m² · '+format(uiText.totalCount,info.count);
 const mini=$('mini-map');drawPlan(mini.getContext('2d'),m,mini.width,mini.height,{compact:true,route:false});
 const oversized=info.count>220;
 batchStatus();
 document.querySelector('[data-out="store"]').disabled=oversized;
 document.querySelector('[data-out="store"]').hidden=oversized;
 $('output').classList.toggle('oversized',oversized);
 $('export-limit').hidden=!oversized;
 $('export-limit').textContent=oversized?format(uiText.totalCount,info.count)+' / 220. '+uiText.glbLimit:'';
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
   if(p.key==='hook')$('parts-tip').textContent+=' '+format(uiText.pegsIncluded,num*hookCount);
  }
  $('parts').prepend(grid);
 }
 if(drawn){
  const grid=make('table'),head=make('tr');
  for(const title of [uiText.cadOriginal,uiText.dimensions,uiText.quantity])head.append(make('th',title));
  grid.append(head);
  for(const {name,dims,qty,rack} of bill(m)){
   const tr=make('tr');
   tr.append(make('td',name+(rack.estimated?' · '+uiText.heightEstimate:'')+(rack.drawing==='table'&&!rack.fixture?' · '+(rack.tiers?uiText.tierMeasure:uiText.tierGuess):'')+(rack.mount?' · '+format(uiText.mixedEstimate,rack.levels,rack.mount.count):'')),make('td',dims.join(' × ')),make('td',qty));
   grid.append(tr);
  }
  for(const {basis,size,qty} of endList(m)){
   const tr=make('tr');
   tr.append(make('td',uiText.endAccessory+' · '+uiText[basis]),make('td',size),make('td',qty));grid.append(tr);
  }
  $('parts').prepend(grid);
  $('parts-tip').textContent=format(uiText.cadCounts,m.review.rows,m.review.ends)+' · '+(m.entryConfirmed?uiText.cadChecked:uiText.cadQuote);
 }
 if(inventory?.counts.size){
  const list=make('p');
  list.textContent=uiText.unitExamples+MODELS.filter(p=>inventory.counts.get(p.id)).map(p=>p.name+' '+inventory.counts.get(p.id)).join(' · ');
  if(view?.shop.sampled)$('parts-tip').textContent+=' '+uiText.simplifiedView;
  $('parts').append(list);
 }
 const hanging=m.units.reduce((n,r)=>n+(showsHanging(r,o)?pegCount(r):0),0);
 if(hanging)$('parts').append(make('p',uiText.stockHooks+': '+hanging+' · '+uiText.pegHint));
 if(inventory?.shortages.length){
  const gaps=make('details'),title=make('summary',emptyLabel);
  gaps.className='empty-levels';gaps.append(title);
  for(const {rack,levels} of inventory.shortages){
   const name=rack.drawing?drawnName(rack):rack.fixture?fixtures[rack.fixture].name:rack.type==='wall'?uiText.wallSingle:uiText.doubleIsland;
   const ends=inventory.rows.get(rack.id)?.ends;
   const b=make('button',[name,CATS[rack.cat].name,uiText.levels+': '+levels.join(', '),ends?format(uiText.endOnly,ends):'',uiText.locate].filter(Boolean).join(' · '));
   b.onclick=()=>{$('details').close();mode('plan');chart.focusRack(rack);previewTop();flat.focus({preventScroll:true})};
   gaps.append(b);
  }
  $('parts').append(gaps);
 }
 const badge=Object.keys(o.assets||{}).length;
 const actualKinds=new Set(m.units.filter(r=>r.fixture).map(r=>r.fixture));
 $('source-type').textContent+=drawn?' · '+uiText.measuredModel:real?' · '+uiText.catalogModel+' · '+format(uiText.types,actualKinds.size):'';
 $('models').title=real?uiText.realTitle:badge?'GLB: '+badge:uiText.configureModels;
 addSpots();
}
function apply(source,config,model=null,keep=false,{record=true,restoredTag=null,reflow=false}={}){
 // 局部编辑只更新已应用的布局，不能把输入中的新面积回写为旧值并解锁报价。
 const preserveArea=source===state.source&&config.area===state.config?.area&&readArea(area.value)!==config.area;
 const next=classify(model||layout(source,config));next.tour=preparedTours.get(next)??routeMap(next);
 // 按同一张图的原始坐标保留机位。入口或面积改变时坐标系和朝向要同时转换。
 const previous=state.model,same=source.image===state.source?.image&&previous?.part===next.part;
 const base=same?previous:source.cad?state.source?.sections?.get(source.cad.active)?.model:null;
 const related=base&&(same||state.source.cad?.parts===source.cad.parts);
 let cover=next.lockedCover;
 if(related&&record&&base.lockedCover){
  cover=structuredClone(base.lockedCover);
  cover.eye=next.toLocal(base.toScreen(cover.eye));
  cover.yaw+=Math.atan2(base.U[1],base.U[0])-Math.atan2(next.U[1],next.U[0]);
 }
 const locked=!!cover&&next.tour.spots.length&&next.tour.canStand(cover.eye);
 next.lockedCover=next.tour.cover=locked?structuredClone(cover):null;
 config=next.config;
 if(next.glazing&&!source.saved)throw Error(uiText.glassOverlap);
 next.inventory=next.config.series==='classic'?classicInventory(next):fixtureInventory(next);
 if(next.drawn&&next.units.some(r=>r.fixture)){
  const actual=fixtureInventory(next);
  for(const [id,row] of actual.rows)next.inventory.rows.set(id,row);
  for(const [id,n] of actual.counts)next.inventory.counts.set(id,(next.inventory.counts.get(id)||0)+n);
  next.inventory.misses+=actual.misses;
  next.inventory.shortages.push(...actual.shortages);
 }
 countPegs(next);
 next.inventory.audit=auditProducts(next);
 const before=keep&&view?view.pose():null;
 if(view)view.setModel(next);
 if(!keep){cameras.clear();selectedSpot=-1;visitRack=null}
 else if(cameras.has('inside')&&!next.tour.canStand?.(cameras.get('inside').pose.eye))cameras.delete('inside');
 if(state.model&&record){
  // 撤销无需保存渲染缓存和漫游网格；不同图纸和自建资产只保留最近的上一套。
  if(source.image!==state.source.image||config.assets!==state.config.assets)historyPlans.length=0;
  const {tour,inventory,...model}=state.model;
  historyPlans.push({source:state.source,config:state.config,model,changed,cart:picker.checkpoint()});
  if(historyPlans.length>20)historyPlans.shift();
  changed=true;
 }
 $('undo-placement').hidden=$('undo-design').hidden=!historyPlans.length;
 if(!keep)chart.reset(false);
 if(edition?.model!==next){
  priorEdition=!!(same&&!restoredTag&&(priorEdition||edition?.done.size));
  edition=exportSet(next,restoredTag);
  state.exportTag=edition.common.edition;
 }
 if(!previous||largeStore(previous)!==largeStore(next))state.zones=largeStore(next);
 guide.build(next);
 labeledRack=planFit=null;
 state.source=source;state.config=config;state.model=next;
 frontRack=keep&&frontRack?next.units.find(r=>r.id===frontRack.id&&r.type!=='counter')||null:null;
 if(previous&&record){
  if(!same&&!reflow)picker.restore(null);
  else if(picker.pending().length)picker.remember();
 }
 if($('stock-map').open){
  if(same&&keep&&$('shelf').open&&chosen&&next.info.count){
   try{openStock(stockData(edition),chosen.id)}
   catch(e){$('stock-map').close();notify(e.message)}
  }else $('stock-map').close();
 }
 $('cover-reset').hidden=!cover||!!locked;
 sync(preserveArea);
 const current=state.mode==='inside'&&!next.tour.spots.length?'orbit':state.mode;
 const restore=before&&current===state.mode&&(current!=='inside'||next.tour.canStand?.(before.eye));
 mode(current,!!restore);
 if(restore)view.place(before,false);
 if(!drafts.busy)drafts.save();
}
function previewTop(){
 if(innerWidth<=860||innerHeight<=540){
  $('preview').scrollIntoView({block:'start',behavior:'instant'});
  // WebKit 可能先派发转屏、再派发这次定位的 scroll；不能沿用跳柜前的贴顶状态。
  trackToolbar();
 }
 else{
  const bounds=stage.getBoundingClientRect();
  if(bounds.top<0||bounds.bottom>innerHeight)stage.scrollIntoView({block:'center'});
 }
}
function sample(i,starterRoom=false){
 const ref=SAMPLES[i];
 const src={...sampleSource(ref),initialArea:ref.area,initialTheme:ref.theme,starterRoom};
 const c=state.config||starter,previous=state.mode;
 state.mode=failed?'plan':'orbit';
 const fresh={...CONFIG,series:Object.keys(realMeshes).length===7?(c?.series??'real'):'classic',fronts:c?.fronts??'mix',area:ref.area,theme:ref.theme,exhibits:!!displays.beauty,custom:{},assets:{}};
 try{apply(src,{...fresh,custom:c?.custom||{},assets:c?.assets||{},exhibits:c?.exhibits??fresh.exhibits});changed=false}
 catch(e){
  if(!state.model&&c){apply(src,fresh);notify(uiText.simplified)}
  else if(c&&confirm(e.message+'\n'+uiText.confirmLite))apply(src,fresh);
  else if(c)mode(previous);else throw e;
 }
}
function showGap(){$('gap-n').value=(+$('gap').value/100).toFixed(2)+' m'}
function roomSide(door){return door.t<.499?'frontRight':door.t>.501?'frontLeft':'frontMiddle'}
function estimateSource(source,a){
 const room=estimatedRoom(a,source.room);
 const door={...room.door,width:room.door.fixed??Math.min(1.9,Math.max(1.25,Math.sqrt(a)*.18))};
 return {...sampleSource({...room,door,precise:true,name:uiText.areaPlan}),
  isSample:false,areaOnly:true,initialArea:source.initialArea,initialTheme:source.initialTheme,confident:true,found:true,
  room:source.room,onlyRacks:source.onlyRacks,attachFit:source.attachFit,reviewScope:source.reviewScope};
}
const preparedTours=new WeakMap();
async function prepare(source,config,accept=()=>true){
 if(config.area<900){
  const m=recommend(source,config);
  return accept(m)?m:null;
 }
 const main=document.querySelector('main'),dlg=$('layout-progress');
 if(dlg.open||main.inert)return null;
 const split=config.smart&&!source.cad?.original;
 const advance=async n=>{
  $('phase-label').textContent=n===4?uiText.building:n===3?uiText.checkingPaths:
   uiText.arrangingShelves+(split?' · '+(n===1?uiText.along:uiText.across):'…');
  $('layout-meter').value=n;
  await new Promise(done=>requestAnimationFrame(()=>setTimeout(done,0)));
  if(!dlg.open)throw dlg;
 };
 dlg.showModal();main.setAttribute('aria-busy','true');main.inert=true;
 try{
  const m=await phasedLayout(source,config,advance);
  if(!accept(m))return null;
  await advance(3);
  preparedTours.set(m,routeMap(classify(m)));
  await advance(4);
  return m;
 }catch(e){if(e===dlg)return null;throw e}
 finally{
  main.inert=false;main.removeAttribute('aria-busy');
  if(dlg.open)dlg.close();
 }
}
async function update(change){
 // 切换品类、系列或样式不会替用户按下“应用面积”，也不会丢掉尚未输入完的数字。
 const explicit=!Object.keys(change).length;
 const a=explicit?readArea(area.value):state.config.area;
 if(!a){warning(areaError);return}
 const next={...state.config,...change,area:a};
 try{
  let source=state.source;
  const estimate=explicit&&(source.starterRoom||source.areaOnly);
  if(!(estimate&&source.starterRoom)&&next.area===state.config.area&&Object.keys(change).every(k=>next[k]===state.config[k])){warning();return}
  if(estimate){
   next.strategy??='balanced';
   if(source.starterRoom){next.flow=true;next.smart=!source.fixedAxis}
   source=estimateSource(source,a);
  }
  if('smart' in change&&source.starterRoom)source={...source,fixedAxis:!change.smart};
  const preserve=next.area===state.config.area&&Object.keys(change).every(k=>k==='style'||k==='exhibits'||k==='showPegs'||k==='packing');
  const m=preserve?layout(source,next):await prepare(source,next,v=>carryChanges(state.model,v,true));
  if(!m||preserve&&!carryChanges(state.model,m,estimate)){
   sync(readArea(area.value)!==state.config.area);
   if(explicit)area.focus();
   return;
  }
  apply(source,next,m,preserve,{reflow:estimate});
 }catch(e){
  sync(!explicit&&readArea(area.value)!==state.config.area);
  if(explicit)warning(e.message);else notify(e.message);
 }
}
function compatibleGeometry(before,after){
 return !!before.drawn===!!after.drawn&&['area',...(before.drawn?[]:['spacing']),'direction','series','walls','cash'].every(k=>before.config[k]===after.config[k])&&
   JSON.stringify(before.outline)===JSON.stringify(after.outline)&&
   JSON.stringify(before.blocks)===JSON.stringify(after.blocks)&&
   JSON.stringify(before.windows)===JSON.stringify(after.windows)&&
   JSON.stringify(before.openings)===JSON.stringify(after.openings);
}
function carryChanges(before,after,review=false){
 let check=review&&picker.pending().length>0;
 const ask=msg=>{
  const ok=confirm(check?[msg.trim(),uiText.reflowPicks].filter(Boolean).join('\n'):msg);
  check=false;return ok;
 };
 if(before.drawn&&after.drawn&&(before.area!==after.area||before.boundary!==after.boundary)&&!ask(scaleText(before,after)))return false;
 const prompt=msg=>ask((before.area===after.area?'':format(uiText.areaChange,before.area,after.area)+'\n')+msg);
 const edited=placements(before);
 if(edited){
  // 只改风格、品类、专柜或不影响占地的模型时，保留增删和位姿。
  const same=compatibleGeometry(before,after);
  let restored=false;
  if(same){
   try{
    Object.assign(after,restorePlacements(after,edited));restored=true;
   }catch{/* 新柜尺寸可能使原位置放不下，须明确确认才能切换为自动方案。 */}
  }
  if(!restored&&!prompt(uiText.reflowLayout))return false;
 }
 const available=new Set(after.units);
 let lost=0;
 for(const r of before.units){
  if(!(r.manual||r.fixedFixture)||r.placed)continue;
  // 用图纸中的真实坐标与朝向匹配，不按序号套用，避免相邻货架被错改。
  const centre=after.toLocal(before.toScreen(r.c));
  const xaxis=after.toLocal(before.toScreen([r.c[0]+r.U[0],r.c[1]+r.U[1]]));
  const angle=Math.atan2(xaxis[1]-centre[1],xaxis[0]-centre[0]);
  const next=[...available].find(n=>!n.placed&&n.type===r.type&&!!n.fixture===!!r.fixture&&Math.abs(n.w-r.w)<.001&&Math.abs(n.d-r.d)<.001&&Math.cos(n.angle-angle)>.999&&Math.hypot(n.c[0]-centre[0],n.c[1]-centre[1])<.015);
  if(!next){lost++;continue}
  available.delete(next);
  if(r.manual){next.cat=r.cat;next.manual=true}
  if(r.fixedFixture&&next.fixture&&r.type==='wall'){
   next.fixture=r.fixture;next.levels=r.levels;next.fixedFixture=true;
  }
 }
 return lost?prompt(format(uiText.reflowWarning,lost)):!check||prompt('');
}
area.oninput=()=>{
 warning(readArea(area.value)?'':areaError);
};
// 暂停输入或收起软键盘不提交半个数字。确认取消后保留输入，不覆盖现有布局。
function commitArea(){
 const value=readArea(area.value);
 if(!value)warning(areaError);
 else if(value!==state.config.area||state.source.starterRoom)update({});
}
function restoreArea(){area.value=String(state.config.area);warning()}
$('restore-area').onclick=()=>{restoreArea();area.focus()};
$('apply-area').onclick=commitArea;
$('reset-scale').onclick=()=>{area.value=String(state.model.paperArea);area.oninput();commitArea()};
area.onkeydown=e=>{
 if(e.isComposing)return;
 if(e.key==='Enter'){e.preventDefault();commitArea();if(readArea(area.value)===state.config.area)area.blur()}
 if(e.key==='Escape')restoreArea();
};
for(const k of ['cash','walls','exhibits'])$(k).onchange=()=>update({[k]:$(k).checked});
$('show-pegs').onchange=()=>update({showPegs:$('show-pegs').checked});
$('theme').onchange=()=>update({theme:+$('theme').value});
$('series').onchange=()=>update({series:$('series').value});
$('fronts').onchange=()=>update({fronts:$('fronts').value});
$('strategy').onchange=()=>update({strategy:$('strategy').value});
$('compare-goals').onclick=async()=>{
 if(!currentPlan()||reading||drafts.busy||state.model.drawn)return;
 const {source,config,model}=state;
 const button=$('compare-goals'),designs=[];
 button.disabled=true;
 try{
  for(const strategy of ['balanced','capacity','experience']){
   const candidate=config.strategy===strategy?model:await prepare(source,{...config,strategy});
   if(!candidate||state.model!==model)return;
   designs.push(candidate);
  }
  showLayouts(designs,config.strategy,choice=>{
   if(state.model===model)update({strategy:choice.config.strategy});
  },true);
 }catch(e){notify(e.message)}
 finally{button.disabled=false}
};
$('style').onchange=()=>update({style:$('style').value});
$('gap').oninput=showGap;$('gap').onchange=()=>update({spacing:+$('gap').value/100});
document.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>update(b.dataset.dir==='smart'?
 {smart:true,flow:true}:{direction:b.dataset.dir,smart:false}));
$('undo-placement').onclick=$('undo-design').onclick=()=>{
 const previous=historyPlans.at(-1);
 if(!previous||picker.replacesPicks(previous.cart)&&!confirm(uiText.undoPicks))return;
 historyPlans.pop();
 const input=area.value,unfinished=readArea(input)!==state.config.area;
 try{
  apply(previous.source,previous.config,previous.model,false,{record:false});
  picker.restore(previous.cart);
  if(unfinished){area.value=input;area.oninput()}
  changed=previous.changed;notify(uiText.undone);
 }catch(e){historyPlans.push(previous);notify(e.message)}
};
$('start-over').onclick=()=>resetDesign(false);
$('restore-initial').onclick=()=>resetDesign(true);
async function resetDesign(original){
 if(drafts.busy||reading)return;
 const {source,config,model}=state;
 const {cad}=source,part=cad?.parts[cad.active];
 if(!currentPlan())return;
 const next={...CONFIG,series:config.series,area:part?.area??(source.areaOnly&&!original?config.area:source.initialArea??config.area),theme:source.initialTheme??config.theme,custom:config.custom,assets:config.assets,exhibits:!!displays.toys};
 if(source.areaOnly)next.strategy='balanced';
 try{
  let target=source.areaOnly?estimateSource(source,next.area):source;
  if(part){
   if(!currentPlan())return;
   // 只清除本区的几何和陈列调整，其他分区以及用户选择的报价范围不变。
    target={...partSource(source,cad.active),sections:source.sections,pendingZones:source.pendingZones,onlyRacks:source.onlyRacks,
    initialArea:part.area,initialTheme:next.theme,role:source.role};
   delete target.cad.include;delete target.cad.selected;
   target.cad.original=part.marks.length>0;
   if(source.sales<=part.area)target.sales=source.sales;
   if(source.sheet)target.image=source.image;
  }
  if(!target.cad?.original&&(source.areaOnly||config.flow)){next.flow=true;next.smart=true}
  const reset=await prepare(target,next);
  if(!reset)return;
  const summary=format(uiText.areaChange,model.area,reset.area)+'\n'+format(uiText.resetLayout,model.info.count,reset.info.count);
  if(!confirm((part?uiText.restoreZoneCheck+'\n':'')+summary+(picker.pending().length?'\n'+uiText.reflowPicks:'')))return;
  if(!await drafts.beforeReset())return notify(uiText.draftError);
  if(state.model!==model||reading||drafts.busy)return;
  apply(target,next,reset,false,{reflow:true});
 }catch(e){notify(e.message);return}
 notify(uiText.defaults);
}

function designOptions(source,changes,previous){
 const cfg={...state.config,...previous?.config,custom:state.config.custom,assets:state.config.assets,...changes};
 if(source.cad?.original){delete cfg.smart;delete cfg.flow;delete cfg.strategy}
 else if(!previous||previous.drawn){cfg.smart=true;cfg.flow=true;cfg.strategy='balanced'}
 if((previous||state.model).drawn&&!source.cad?.original&&Object.keys(realMeshes).length===7)cfg.series='real';
 return cfg;
}
function compareLayout(source,changes,previous){
 const next=recommend(source,designOptions(source,changes,previous));
 const edits=previous&&placements(previous);
 return edits&&compatibleGeometry(previous,next)?restorePlacements(next,edits):next;
}
const edit=editor(async(source,changes)=>{
 // 一旦用户亲自校准边界/入口，后续面积修改须沿用这张图。
 if(source.areaOnly){source.areaOnly=false;source.saved=true}
 source.starterRoom=false;
 const freshDrawing=source.image!==state.source.image;
 const sibling=source.cad&&source.cad.parts===state.source.cad?.parts&&source.cad.active!==state.source.cad.active;
 const previous=sibling?source.sections?.get(source.cad.active)?.model:!freshDrawing?state.model:null;
 if(sibling){
  source.sections=new Map(source.sections);
  source.sections.delete(source.cad.active);
  source.sections.set(state.source.cad.active,sectionSnapshot(state.source,state.model));
 }
 const cfg=designOptions(source,changes,previous);
 if(!source.initialArea){source.initialArea=cfg.area;source.initialTheme=cfg.theme}
 const prev=state.mode;
 const next=await prepare(source,cfg,candidate=>!previous||carryChanges(previous,candidate,!sibling));
 if(!next)return false;
 if(!previous&&next.drawn&&(next.area!==next.paperArea||next.outlineChanged)){
   const original=layout({...source,...source.cad.parts[source.cad.active],windows:[],sales:undefined},{...cfg,area:next.paperArea});
  if(!confirm(scaleText(original,next)))return false;
 }
 if((freshDrawing||sibling)&&picker.pending().length||!previous&&!sibling&&changed&&(!state.source.isSample||placements(state.model)||state.model.units.some(r=>r.manual||r.fixedFixture))){
  if(!replaceOK())return false;
 }
 try{state.mode=failed?'plan':'orbit';apply(source,cfg,next)}catch(e){state.mode=prev;throw e}
 if(freshDrawing)fileAlert();
 requestAnimationFrame(previewTop);
},compareLayout);
$('calibrate').onclick=()=>{if(currentPlan())edit(state.source,state.config,state.model)};
$('upload').onclick=()=>{if(currentPlan())$('file').click()};
$('open-project').onclick=()=>{if(currentPlan())$('project-file').click()};
for(const id of ['file','project-file']){
 const load=id==='file';
 const button=load?$('upload'):$('open-project');
 $(id).onchange=async e=>{
  const file=e.target.files?.[0];e.target.value='';
  if(!file||!currentPlan())return;
  const rev=++revision;
  try{
   reading=true;updateActions();button.disabled=true;notify(load?uiText.readDrawing:uiText.readSaved);
   if(load){
    const result=await loadDrawing(file);
    if(rev!==revision)return;
    if(document.querySelector('dialog[open]'))return notify(uiText.closeBeforeFile);
    const src=result.cad?partSource({...result,sheet:result.image,name:file.name},0):
     {...result,...trace(result.image),name:file.name,isSample:false,refine:true};
    notify('');edit(src,{theme:state.config.theme});
   }else{
    if(file.size>18*1024*1024)throw Error(uiText.invalidProjectSize);
    const {source,model,opts}=await readProject(await file.text());
    if(rev!==revision)return;
    if(document.querySelector('dialog[open]'))return notify(uiText.closeBeforeProject);
    if((picker.pending().length||changed&&(!state.source.isSample||placements(state.model)||state.model.units.some(r=>r.manual||r.fixedFixture)))&&!replaceOK())return;
    apply(source,opts,model);changed=false;fileAlert();notify('');
    drafts.savedNotice(uiText.projectRestored);
    previewTop();
    if(!shortWide.matches)$('draft-event').scrollIntoView({block:'nearest'});
   }
  }catch(e){if(rev===revision){notify('');fileAlert(id,e.message)}}
  finally{button.disabled=false;if(rev===revision){reading=false;updateActions()}}
 };
}
$('models').onclick=modelStudio(()=>state.config,(custom,assets)=>{
 const o={...state.config,custom,assets},next=layout(state.source,o);
 const keep=['wall','island'].every(k=>JSON.stringify(stock(custom,k))===JSON.stringify(stock(state.config.custom,k)));
 if(!carryChanges(state.model,next,!keep))throw Error(uiText.modelUnchanged);
 apply(state.source,o,next,keep);
},notify);

const freshArea=$('fresh-area'),freshBuild=$('fresh-build'),examples=$('samples-dlg');
const widthInput=$('room-width'),doorInput=$('room-door'),sideInput=$('room-side'),goalInput=$('fresh-strategy');
goalInput.replaceChildren(...[...$('strategy').options].map(o=>o.cloneNode(true)));
function roomFields(a){
 const width=widthInput.value.trim()?readArea(widthInput.value,1.8):undefined;
 const door=doorInput.value.trim()?readArea(doorInput.value,.65):undefined;
 const side=+sideInput.value;
 const room={width,door,side};
 const {outline}=estimatedRoom(a,room),w=outline[1][0],d=outline[2][1];
 const bad=width!==undefined&&(!width||Math.min(w,d)<1.8||Math.max(w,d)>Math.max(110,Math.sqrt(a)*2.5)+1e-6);
 const invalidDoor=door!==undefined&&(!door||door>w||door>110);
 widthInput.setAttribute('aria-invalid',String(!!a&&bad));
 doorInput.setAttribute('aria-invalid',String(!!a&&invalidDoor));
 $('room-size').textContent=a&&!bad?w.toFixed(2)+' × '+d.toFixed(2)+' m':'';
 return {room:width||door||side?room:undefined,error:bad?uiText.narrowShop:invalidDoor?uiText.doorRange:'',field:bad?widthInput:doorInput};
}
function freshError(message=''){
 $('fresh-error').textContent=message;
 freshArea.setAttribute('aria-invalid',String(!!message));
}
$('samples').onclick=()=>{
 if(!currentPlan())return;
 freshArea.value=String(state.config.area);freshError();
 const room=state.source.room;
 widthInput.value=room?.width??'';doorInput.value=room?.door??'';
 sideInput.value=String(room?.side||0);goalInput.value=state.config.strategy||'balanced';
 $('room-details').open=!!room;
 roomFields(state.config.area);
 examples.showModal();examples.scrollTop=0;
};
for(const input of [freshArea,widthInput,doorInput,sideInput])input.oninput=()=>{
 const a=readArea(freshArea.value),fields=roomFields(a);
 freshError(!a?freshArea.value?areaError:'':fields.error);
 freshArea.setAttribute('aria-invalid',String(!!freshArea.value&&!a));
};
freshArea.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'){e.preventDefault();freshBuild.click()}};
freshBuild.onclick=async()=>{
 const a=readArea(freshArea.value);
 if(!a){freshError(areaError);freshArea.focus();return}
 const {room,error,field}=roomFields(a);
 if(error){freshError(error);freshArea.setAttribute('aria-invalid','false');$('room-details').open=true;field.focus();return}
 const {config,model}=state;
 if(drafts.busy||reading||!replaceOK())return;
 freshBuild.disabled=true;
 try{
  const source=estimateSource({initialArea:a,initialTheme:config.theme,room},a);
  const opts={...CONFIG,area:a,theme:config.theme,style:config.style,strategy:goalInput.value,
   series:Object.keys(realMeshes).length===7?'real':'classic',exhibits:config.exhibits,
   custom:config.custom,assets:config.assets,smart:true,flow:true};
  const next=await prepare(source,opts);
  if(!next)return;
  if(!await drafts.beforeReset())throw Error(uiText.draftError);
  if(!examples.open||model!==state.model||readArea(freshArea.value)!==a)return;
  const previous=state.mode;
  try{state.mode=failed?'plan':'orbit';apply(source,opts,next)}
  catch(e){state.mode=previous;throw e}
  examples.close();fileAlert();previewTop();
 }catch(e){freshError(e.message)}
 finally{freshBuild.disabled=false}
};
SAMPLES.forEach((s,i)=>{
 const b=make('button'),img=make('canvas'),label=make('span');
 img.width=216;img.height=152;thumbnail(img,sampleSource(s),s.area);
 label.append(make('b',s.area+' m² · '+s.name),make('small',[uiText.sample120,uiText.sample360,uiText.sample88,uiText.sample54][i]));
 b.append(img,label);
 b.onclick=()=>{if((!drafts.saved||picker.pending().length)&&!replaceOK())return;revision++;reading=false;$('samples-dlg').close();sample(i);fileAlert();previewTop()};
 $('sample-list').append(b);
});
$('sample-download').onclick=async()=>{
 try{await savePNG(sampleSource(SAMPLES[0]).image,'Jabbar-120sqm-source')}
 catch(e){$('samples-dlg').close();notify(e.message)}
};
$('details-button').onclick=()=>{
 $('details').showModal();$('details').querySelector('.list-scroll').scrollTop=0;
};
views.forEach(b=>b.onclick=()=>{
 const key=b.dataset.view;
 if(state.mode!==key){
  // 仅手动切换视图联动；校验净距、选品等专用入口保留自己的定位。
  frontRack=activeRack();
  // 明确查柜优先于旧的商品近景；未换柜时仍保留手动漫游的方向、缩放与站位。
  const spots=state.model.tour.spots,previous=spots[cameras.get('inside')?.spot];
  const follow=key==='inside'&&frontRack&&(visitRack===frontRack||previous?.close&&previous.unit!==frontRack.id);
  mode(key);
  if(follow){
   const close=spots.findIndex(s=>s.close);
   if(close>=0)selectSpot(close);
   if(spots[selectedSpot]?.unit!==frontRack.id){
    const exact=spots.findIndex(s=>s.unit===frontRack.id);
    if(exact>=0)selectSpot(exact);
    else notify(format(uiText.noClose,rackNumber(state.model,frontRack.id)));
   }
  }
  if(key==='plan'&&frontRack&&(chart.view.selection!==frontRack.id||chart.view.mark))chart.focusRack(frontRack);
  if(key==='orbit'&&frontRack&&cameras.get('orbit')?.rack!==frontRack.id)view.focusRack(frontRack);
 }
 if(innerHeight<=540&&!document.body.classList.contains('wide'))previewTop();
});
$('overlay-btn').onclick=()=>{
 if(nearZone())return $('jump-open').click();
 if(state.mode==='orbit')state.zones=!state.zones;else state.path=!state.path;
 mode(state.mode,true);view?.schedule();
};
const zoom=f=>state.mode==='plan'?chart.zoom(f):view.zoomBy(f);
$('zoom-in').onclick=()=>zoom(1.35);
$('zoom-out').onclick=()=>zoom(1/1.35);
$('reset-camera').onclick=()=>state.mode==='plan'?chart.reset():mode(state.mode,false,true);
$('whole-store').onclick=()=>{
 if(failed)return;
 visitRack=frontRack=null;chart.reset(false);
 mode('orbit',false,true);previewTop();
 $('view').focus({preventScroll:true});
};
function expand(){
 const on=document.body.classList.toggle('wide'),btn=$('expand');
 pressing(btn,on);btn.title=on?uiText.collapse:uiText.expand;
 btn.setAttribute('aria-label',btn.title);btn.replaceChildren(icon(on?'collapse':'expand'));
 for(const el of document.querySelectorAll('header,main > :not(.workspace),aside,footer'))el.inert=on;
 btn.focus({preventScroll:true});fitWorkArea();resize();
}
$('expand').onclick=expand;$('mobile-back').onclick=expand;
document.addEventListener('keydown',e=>{
 if(!document.body.classList.contains('wide')||document.querySelector('dialog[open]'))return;
 if(e.key==='Escape'){e.preventDefault();expand();return}
 if(e.key!=='Tab'||e.altKey||e.ctrlKey||e.metaKey)return;
 // 重叠的分区仍参与测量，但 visibility:hidden 不能接收焦点。
 const items=[...$('preview').querySelectorAll('button:enabled,[tabindex="0"]')].filter(b=>
  b.tabIndex>=0&&!b.disabled&&b.getClientRects().length&&getComputedStyle(b).visibility==='visible'&&!b.closest('[inert]'));
 const i=items.indexOf(document.activeElement);
 if(items.length){
  // iOS / WebKit 默认跳过部分按钮；全屏时显式循环，避免焦点落到浏览器或背景。
  e.preventDefault();
  const next=i<0?(e.shiftKey?items.length-1:0):(i+(e.shiftKey?-1:1)+items.length)%items.length;
  items[next].focus({preventScroll:true});
 }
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
$('movie').onclick=()=>{if(currentPlan())cinema(state.model)};
function currentPlan(){
 if(readArea(area.value)===state.config.area&&!$('area-info').textContent)return true;
 if(!quickPanel.open&&$('quick-edit').getClientRects().length)$('quick-edit').click();
 area.focus();return false;
}
// 初次交接仍走一次性同源通道。回改沿用询价标签页，只传版本号和已确认的报价文字。
const editKey='jabbar.planner.edit',revisedKey='jabbar.planner.revised';
const editLifetime=30*60000,warningTime=2*60000;
function editingRequest(){
 try{
  const v=JSON.parse(sessionStorage.getItem(editKey));
  if(v&&/^[a-f0-9]{16}$/.test(v.edition)&&Number.isFinite(v.time)&&Date.now()>=v.time&&Date.now()-v.time<editLifetime)return v;
  sessionStorage.removeItem(editKey);
 }catch{}
 return null;
}
let editRequest=editingRequest(),editActive=false,editExpired=false,expiryTimer;
// 只依据原询价的时限切换入口，不续期、不从设计室访问联系资料。
function checkEditTime(){
 if(!editActive)return;
 clearTimeout(expiryTimer);
 const remaining=editRequest.time+editLifetime-Date.now();
 const warning=remaining<=warningTime;
 if(remaining>0&&remaining<=editLifetime){
  expiryTimer=setTimeout(checkEditTime,warning?remaining:remaining-warningTime);
  $('return-status').textContent=warning?uiText.editSoon:uiText.editSession;
 }else{
  editActive=false;editExpired=true;
  picker.reset();
  if($('quote-review').open&&state.model.info.count){
   try{picker.start(stockData(edition).products,state.exportTag)}catch{}
  }
  try{sessionStorage.removeItem(editKey)}catch{}
  $('return-status').textContent=uiText.editExpired;
  $('cancel-return').textContent=uiText.editRestart;
  quoteLabels(state.model.info.count);
 }
 $('return-design').classList.toggle('editing',!warning&&!editExpired);
 if(warning||editExpired){
  $('quote-expiry').hidden=false;
  $('quote-expiry').textContent=$('return-status').textContent;
  if(editExpired){
   $('quote-privacy').textContent=uiText.quotePrivacy;
   $('quote-next').textContent=uiText.editRestart;
   $('quote-next').setAttribute('aria-label',uiText.editRestart);
  }
 }
}
window.addEventListener('pageshow',checkEditTime);
window.addEventListener('focus',checkEditTime);
document.addEventListener('visibilitychange',checkEditTime);
const revisionFlow={
 stock:()=>stockData(edition).products,
 selection:()=>editActive?editRequest:null,
 active:()=>editActive,
 checkTime:checkEditTime,
 expired:()=>editExpired,
 enabled:()=>drafts.enabled,
 prepare:()=>{if(drafts.enabled&&!drafts.saved)drafts.save()},
 keep:edition=>drafts.keepQuoted(edition),
 async update(data,href,active){
  const current=editingRequest();
  if(!editActive||current?.edition!==editRequest.edition||data.edition!==state.exportTag)return false;
  if(!await drafts.ensureSaved()||!active()||data.edition!==state.exportTag||editingRequest()?.edition!==current.edition)return false;
  try{
   sessionStorage.setItem(revisedKey,JSON.stringify({previous:current.edition,time:Date.now(),plan:{...data,canEdit:true}}));
   sessionStorage.removeItem(editKey);picker.forget();
   drafts.keepQuoted(data.edition);
   changed=false;location.replace(href);return true;
  }catch{return false}
 }
};
$('cancel-return').onclick=()=>{
 checkEditTime();
 if(editExpired){$('quote-plan').click();return}
 try{sessionStorage.removeItem(editKey);sessionStorage.removeItem(revisedKey)}catch{}
 picker.forget();location.replace($('quote-manual').href);
};
const resumeQuote=setupQuote(()=>{
 if(failedFile){$('file-alert').focus();return null}
 if(reading||$('quote-plan').disabled){area.focus();return null}
 if(state.model.glazing){$('details').close();edit(state.source,state.config);return null}
 $('quote-source').textContent=sourceType();
 return currentPlan()?state.model:null;
},()=>!failed,()=>state.source,()=>drafts.save(),()=>state.exportTag,revisionFlow,picker);
function batchStatus(){
 const {batches,common,done}=edition,select=$('export-batch');
 const total=batches.length;
 $('edition-label').textContent=uiText.exportEdition+' · '+common.edition;
 $('export-plan').textContent=common.area+' m² · '+format(uiText.totalCount,common.unitCount);
 $('batch-options').hidden=total<2;
 document.querySelector('.export-parts').hidden=total<2;
 for(const k of ['portion','kit','manifest'])document.querySelector('[data-out="'+k+'"]').hidden=total<2;
 $('batch-alert').hidden=total<2||!priorEdition||done.size>0;
 const first=batches.findIndex((b,i)=>!done.has(i));
 select.replaceChildren(...batches.map(({units},i)=>new Option((done.has(i)?'✓ ':'')+(i+1)+' / '+total+' · '+format(uiText.totalCount,units.length),i)));
 select.value=String(Math.max(first,0));
 $('batch-progress').textContent=format(uiText.batchProgress,done.size,total);
}
$('export').onclick=()=>{
 if(reading||failedFile||exporting||!currentPlan())return;
 // 只有导出时需要逐柜统计模型复用，避免每次改动陈列都再遍历全部商品。
 const estimate=edition.estimate();
 for(const kind of ['kit','store']){
  const mb=estimate[kind];
  $(kind+'-size').textContent=edition.sizes?.[kind]||'≈ '+Math.max(1,Math.floor(mb*.7))+'–'+Math.ceil(mb*1.35)+' MB';
 }
 $('cover-box').hidden=true;
 if(view&&!failed&&state.model.tour.spots.length){
  try{
   coverPreview($('cover-preview'),view,state.model);
   $('cover-box').hidden=false;
  }catch{/* 导出面板在渲染不可用时仍提供工程与平面图。 */}
 }
 $('output').showModal();$('exports').scrollTop=0;
};
let cancelled=false;
$('cancel-export').onclick=()=>{cancelled=true;$('cancel-export').disabled=true};
for(const b of document.querySelectorAll('[data-out]')){
 const k=b.dataset.out,inMap=!!b.closest('#stock-map');
 const report=msg=>{
  if(inMap&&$('stock-map').open)$('number-status').textContent=msg;
  else notify(msg);
 };

 b.onclick=async()=>{
  const m=state.model;
  $('output').close();
  if(reading||failedFile||exporting||!currentPlan())return;
  try{
   if(k==='film')return cinema(m,true);
   if(k==='project'){
    const text=writeProject(state.source,m);
    saveBlob(new Blob([text],{type:'application/json'}),'Jabbar-'+m.area+'sqm-project.json');changed=false;
    return;
   }
    if(k==='manifest'){
     saveBlob(new Blob([edition.manifest],{type:'application/json'}),edition.prefix+'-manifest.json');
     return;
    }
    const set=edition,rev=revision;
    const check=()=>{
     if(cancelled)throw Error(uiText.exportCancelled);
     if(set!==edition||m!==state.model)throw Error(['store','portion','shell','kit'].includes(k)?uiText.batchStale:uiText.exportInterrupted);
     if(reading||failedFile||pendingInput()||revision!==rev)throw Error(uiText.exportInterrupted);
    };
    exporting=true;cancelled=false;updateActions();
    if(['stockbook','numbered','workbook'].includes(k)){
     report(uiText.stockPreparing);
     await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
     check();
     const data=stockData(set),canvas=numberedCanvas(data);
     const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
     check();
     if(!png)throw Error(uiText.imageFailed);
     const image=k==='numbered',name=set.prefix+(image?'-numbered.png':'-stock.xlsx');
     const file=image?png:stockWorkbook(data,{width:canvas.width,height:canvas.height,data:new Uint8Array(await png.arrayBuffer())});
     check();saveBlob(file,name);
     report(format(uiText.checkDownload,name));
     return;
    }
    if(!['store','portion','shell','kit'].includes(k)){
     await imageOutput(k,view,m,state.mode,state.zones,{route:state.path,...chart.view},set.prefix,check);
     return;
    }
    if(k==='store'&&m.info.count>220)throw Error(uiText.glbLimit);
    const batch=k==='portion',index=+$('export-batch').value;
    const progress=$('export-progress');
    $('cancel-export').disabled=false;$('export-process').hidden=false;
    $('export-stage').textContent=uiText.prepareGlb;
    progress.removeAttribute('value');progress.max=set.batches.length||1;
    $('cancel-export').focus({preventScroll:true});
    notify(uiText.prepareGlb);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    check();
    const file=k==='kit'?await set.archive(async part=>{
     check();progress.value=part-1;
     $('export-stage').textContent=uiText.prepareGlb+' · '+part+' / '+set.batches.length;
     notify($('export-stage').textContent);
     await new Promise(resolve=>setTimeout(resolve,30));
     check();
    }):batch?await set.render(index):await modelFile(m,{bare:k==='shell',meta:{...set.common,part:0}});
    check();
    saveBlob(file,k==='kit'?set.prefix+'.zip':batch?set.batches[index].name:set.prefix+(k==='shell'?'-no-products':'')+'.glb');
    if(batch||k==='kit')set.generated(batch?index:null,drafts.enabled);
    (set.sizes??={})[k]=(file.size/1e6).toFixed(1)+' MB';
    if(k==='store'||set.done.size===set.batches.length)priorEdition=false;
    batchStatus();
    const total=set.batches.length;
    notify(k==='kit'?format(uiText.kitReady,total):batch?format(uiText.batchReady,index+1,total):uiText.glbReady);
  }catch(e){report(e.message)}finally{
   const refocus=exporting&&($('export-process').contains(document.activeElement)||document.activeElement===document.body);
   exporting=false;$('export-process').hidden=true;updateActions();
   if(inMap&&$('stock-map').open){
    if(document.activeElement===document.body||document.activeElement===$('stock-map'))b.focus({preventScroll:true});
   }else if(refocus)$('export').focus({preventScroll:true});
  }
 };
}
const drafts=recovery(()=>state,({source,opts,model},auto,tag,unchanged)=>{
 if(reading||!auto&&(!currentPlan()||!unchanged&&!replaceOK()))return false;
 if(!unchanged)apply(source,opts,model,false,{record:!auto,restoredTag:tag});
 changed=false;if(!auto)fileAlert();return true;
},notify,message=>fileAlert('project-file',message),keepLatestUndo=>{
 picker.forget();
 const latest=keepLatestUndo?historyPlans.at(-1):null;
 for(const entry of historyPlans)if(entry!==latest)entry.cart=null;
});
function resumePreview(){
 const saved=takeView(drafts.snapshot,state);
 if(!saved||editRequest&&!editRequest.started||saved.mode!=='plan'&&(failed||!view))return;
 state.zones=saved.zones;state.path=saved.path;
 frontRack=saved.rack;
 visitRack=saved.visit?saved.rack:null;
 mode(saved.mode,true);
 cameras.clear(); // 启动时的默认全景不属于恢复的平面图或漫游柜位。
 if(saved.mode==='plan'){
  chart.resume(saved.rack,saved.zoom,saved.pan,saved.mark);
  if(saved.mark)describeGap(saved.mark,saved.rack,state.model[saved.mark]);
 }
 else{
  if(saved.mode==='inside'){
   if(state.model.tour.spots[saved.spot]?.close)selectSpot(saved.spot,saved.pose.eye);
   else markSpot(saved.spot);
  }
  view.place(saved.pose,false);
 }
 drafts.savedNotice(uiText.viewResumed);
}
async function boot(){
 const {realPack:realData,specialPack}=await loadPacks();
 const progress=$('building-progress');
 progress.max=FIXTURES.length+Object.keys(specialPack).length+Object.keys(nativePack).length+1;progress.value=0;
 let stamp=performance.now();
 async function advance(){
  progress.value++;
  if(performance.now()-stamp<22)return;
  if(globalThis.scheduler?.yield)await scheduler.yield();
  else await new Promise(resolve=>setTimeout(resolve,0));
  stamp=performance.now();
 }
 for(const p of FIXTURES){
  realMeshes[p.id]=await importItem(textToBytes(realData[p.id]),p.id,true,true);
  await advance();
 }
 try{
  const content=specialPack;
  for(const [id,raw] of Object.entries(content)){
   displays[id]=await importItem(textToBytes(raw),'island');
   await advance();
  }
 }catch{
  $('exhibits').disabled=true;notify(uiText.fallbackDisplays);
 }
 // 平面回退也读取自建模型的实测尺寸，避免同一份方案在不同设备上出现两种明细。
 try{
  const library={custom:{},assets:{}};
  for(const [id,value] of Object.entries(nativePack)){
   const a=await importItem(textToBytes(value),id);
   library.assets[id]=a;
   await advance();
   const {color,accent,levels}=stock({},id);
   library.custom[id]={...a.dims,color,accent,...(levels?{levels}:{})};
  }
  starter=library;
 }catch{notify(uiText.useLite)}
 sample(0,true);
 await drafts.init(starter?.assets,editRequest);
 if(editRequest){
  editActive=!!drafts.snapshot&&(editRequest.started===true||state.exportTag===editRequest.edition);
  try{
   if(editActive)sessionStorage.setItem(editKey,JSON.stringify({...editRequest,started:true}));
  }catch{editActive=false}
  $('return-design').hidden=false;
  $('return-design').classList.toggle('editing',editActive);
  $('return-status').textContent=editActive?uiText.editSession:uiText.cannotEdit;
  if(!editActive){
   // 报价对应的版本不可用时，不把启动用的示例当作客户的方案展示、导出或另行询价。
   const main=document.querySelector('main');
   for(const node of document.querySelectorAll('main > :not(.notices),.notices > :not(#return-design),.planner-footer .main,.header-actions'))node.hidden=true;
   document.querySelector('.planner-footer .locale').disabled=true;
   main.inert=false;$('loading').hidden=true;
   $('quote-plan').disabled=$('export').disabled=$('open-project').disabled=true;
   $('cancel-return').focus();return;
  }else{
   if(!editRequest.started&&typeof editRequest.onlyRacks==='boolean'){
    state.source.onlyRacks=editRequest.onlyRacks;
    state.source.attachFit=!editRequest.onlyRacks&&editRequest.attachFit===true;
    state.source.reviewScope=false;
   }
   quoteLabels(state.model.info.count);
   checkEditTime();
   drafts.savedNotice();
  }
 }
 try{
  const temporary=sessionStorage.getItem(inputMarker),scope=sessionStorage.getItem(scopeMarker);
  sessionStorage.removeItem(inputMarker);sessionStorage.removeItem(scopeMarker);
  if(temporary&&drafts.snapshot){
   const entry=JSON.parse(temporary);
   if(entry?.id===drafts.snapshot&&typeof entry.value==='string'&&entry.value.length<=32){
    area.value=entry.value;area.oninput();
   }
  }
  if(scope&&state.source.isSample&&!drafts.saved){
   const handoff=JSON.parse(scope),age=Date.now()-handoff?.time;
   if(handoff?.next===language&&age>=0&&age<60000)state.source.onlyRacks=true;
  }
 }catch{}
 // 仅保留失败的入口类型。自动恢复旧草稿并不等于确认拿它报价。
 try{
  const pending=sessionStorage.getItem(pendingImport);
  if(!failedFile&&['file','project-file'].includes(pending))fileAlert(pending,uiText.confirmPrevious);
 }catch{}
 picker.resume(()=>({tag:state.exportTag,enabled:drafts.enabled,saved:drafts.saved,ensureSaved:drafts.ensureSaved,
  edit:editActive?editRequest.edition+':'+editRequest.time:null}),revisionFlow.selection());
 starter=null;
 syncGraphics();
 $('loading').hidden=true;
 $('open-project').disabled=false;
 updateActions();
 document.querySelector('main').inert=false;
 resumePreview();
 if(failedFile)$('file-alert').focus();
}
boot().catch(()=>{
 $('building-progress').hidden=true;
 $('loading').firstElementChild.textContent=uiText.retryLoad;
});
