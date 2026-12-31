import {draftStore,revisionOf} from './draft-store.js';
import {uiText,format} from './uiText.js';
import {readProject,writeProject} from './project.js';
import {bytesToText} from './glb.js';
import {nativePack} from './packs.js';
import {areaRoles,bounds,footprint} from './plan.js';

// 只保存可复算的几何参数。照片、图纸文件名、相机画面及询价内容不进入数据库。
const $=id=>document.getElementById(id),life=24*3600*1000;
const marker='jabbar.planner.current',preference='jabbar.planner.pause',switching='jabbar.planner.language';
const copyMarker='jabbar.planner.copy',deleted='jabbar.planner.deleted';
const token=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join('-');
const fresh=row=>row&&row.time<=Date.now()+60000&&Date.now()-row.time<life;
const title=row=>row.area+' m² · '+format(uiText.totalCount,row.count)+' · '+new Date(row.time).toLocaleString(document.documentElement.lang,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});

// 列表只读摘要。存放约化轮廓而非截图、文件名或真实平面图，避免恢复列表加载整套模型。
function digest(model,source){
 const {x,z,w,d}=bounds(model.outline),s=96/Math.max(w,d);
 const xy=([a,b])=>[Math.round(50+(a-x-w/2)*s),Math.round(50+(b-z-d/2)*s)];
 const racks=model.units.filter((_,i)=>i%Math.ceil(model.units.length/200)===0);
 return {part:model.part,parts:model.parts,role:model.role,conflicts:model.review?.bad.size||0,only:!!source.onlyRacks,review:!!source.reviewScope,
  edited:!!(source.sales||source.role!=null||model.siteChanged||model.dropped?.length||model.units.some(r=>r.placed||r.manual||r.fixedFixture)||model.paperArea&&model.area!==model.paperArea),
  outline:model.outline.map(xy),racks:racks.map(r=>footprint(r).map(xy))};
}
function tile(row,active){
 const wrap=document.createElement('div'),info=document.createElement('span'),titleLine=document.createElement('strong');
 wrap.className='draft-tile';
 titleLine.textContent=title(row)+' · #'+row.id.slice(-5).toUpperCase();
 info.append(titleLine);
 const valid=(v,n)=>Array.isArray(v)&&v.length<=n&&v.every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isInteger(x)&&Math.abs(x)<400));
 if(valid(row.outline,64)&&Array.isArray(row.racks)&&row.racks.length<=200&&row.racks.every(v=>valid(v,4))){
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
  canvas.width=canvas.height=200;canvas.setAttribute('aria-hidden','true');
  const shape=(points,color)=>{
   g.beginPath();for(const [x,y] of points)g.lineTo(2*x,2*y);
   g.closePath();g.fillStyle=color;g.fill();g.strokeStyle='#397971';g.lineWidth=2;g.stroke();
  };
  shape(row.outline,'#f7fbfa');
  for(const rack of row.racks)shape(rack,'#8dc9bd');
  wrap.append(canvas);
  const meta=document.createElement('small');
  meta.textContent=[active&&uiText.draftActive,row.part&&format(uiText.cadSection,row.part,row.parts),
   areaRoles.includes(row.role)&&uiText[row.role],row.edited&&uiText.draftEdited,
   row.review?uiText.confirmScope:row.only?uiText.racksOnly:uiText.stockScope,row.conflicts&&format(uiText.cadConflict,row.conflicts)].filter(Boolean).join(' · ');
  info.append(meta);
 }
 wrap.append(info);
 return wrap;
}

export function recovery(get,accept,notify,fail,forgetCart){
 const manager=$('draft-manager'),toggle=$('draft-enabled'),label=$('draft-open'),panel=$('draft-notice');
 const choice=$('save-choice'),event=$('draft-event'),pausedHere='jabbar.planner.pauseHere';
 let db,bundled,active,previous,assets,last=null,busy=false,seq=0,ready=false;
 let committed=false,fork=false,revision=null,generation=0,activeImage=null;
 let pendingArea=false,nextArea,lastText='';
 const display=text=>{
  lastText=text;
  const caption=pendingArea&&text===uiText.draftReady?
   format(Number.isFinite(nextArea)?uiText.savedPendingArea:uiText.savedArea,get().config.area,nextArea):text;
  label.textContent=caption;$('draft-status').textContent=caption;
 };
 function pending(value,area){
  pendingArea=value;nextArea=area;
  if(lastText)display(lastText);
 }
 // 恢复结果与后台存储状态分开。异步另存只补充说明，不覆盖刚打开的工程。
 function savedNotice(text=''){
  event.textContent=text;event.hidden=!text;
  if(text)label.title=text;
  else label.removeAttribute('title');
 }
 const status=()=>display(!db?uiText.draftError:!toggle.checked?uiText.draftPaused:active?uiText.draftReady:uiText.drafts);
 const hide=()=>{panel.hidden=true;previous=null};
 const error=()=>display(uiText.draftError);
 function reset(keepLatestUndo=false){
  savedNotice();
  forgetCart?.(keepLatestUndo);
  seq++;generation++;active=assets=last=revision=activeImage=null;committed=fork=false;
  try{sessionStorage.removeItem(marker);sessionStorage.removeItem(copyMarker)}catch{}
  status();
 }
 function save(){
  // 即使本机存储已停用，换到下一份方案也要撤掉旧提示。
  savedNotice();
  if(!ready||!db||!toggle.checked||!get().model)return;
  const serial=++seq,epoch=generation;
  committed=false;
  display(uiText.draftSaving);
  hide();
  try{
   const {source,model,exportTag}=get();
   const data=writeProject(source,model,true);
   const pack=model.config.assets;
   const library=()=>Object.fromEntries(Object.entries(pack||{}).map(([key,v])=>{
    // 从草稿复原的内置模型不再是原对象；完整字节相同也只需存引用，避免备用库重复占用。
    const encoded=v===bundled?.[key]?null:bytesToText(v.data);
    return [key,encoded===nativePack[key]?null:encoded];
   }));
   const same=()=>serial===seq;
   // 连续调整只排队写最新版本。首次编辑恢复副本时始终另存，包括换语、刷新之后。
   last=Promise.resolve(last).then(async()=>{
    if(!same())return false;
    // 换示例、导入另一张图或打开其他工程时另存；原图上重新校准仍写回同一份。
    const identity=source.cad?.parts||source.image;
    const update=active&&!fork&&identity===activeImage;
    const separate=active&&!update;
    const row={id:update?active:token(),time:Date.now(),revision:token(),area:model.area,count:model.info.count,exportTag,...digest(model,source)};
    const written=await db.write(row,data,library,!!update&&assets===pack,update?revision:null,same);
    if(!written){
     if(!same())return false;
     // 原记录被别页修改或移除，保留当前编辑为独立且完整的一份。
     row.id=token();
     if(!await db.write(row,data,library,false,null,same))throw Error();
    }
    if(generation!==epoch)return false;
    active=row.id;activeImage=identity;revision=row.revision;fork=false;
    assets=pack;
    if(!same())return false;
    if(!await db.verified(row))throw Error();
    if(!same())return false;
    sessionStorage.setItem(marker,row.id);
    sessionStorage.removeItem(copyMarker);
    if(!written||separate)savedNotice([event.textContent,uiText.draftCopy].filter(Boolean).join(' '));
    committed=true;status();return true;
   }).catch(()=>{if(serial===seq){assets=null;error()}return false});
  }catch{error();last=null}
 }
 async function remove(id){
  await db.remove(id);
  if(id===active)reset();
  else if(!toggle.checked)forgetCart?.();
  if(id===previous)hide();
  try{localStorage.setItem(deleted,id);localStorage.removeItem(deleted)}catch{}
 }
 async function rows(){
  const all=await db.all();
  for(const row of all)if(!fresh(row))await remove(row.id);
  return all.filter(fresh).sort((a,b)=>b.time-a.time);
 }
 async function resume(id,auto=false){
  if(busy)return;
  busy=true;
  try{
   const [row,data,library]=await db.read(id);
   if(!fresh(row)||!library||typeof data!=='string')throw Error();
   const meshes=Object.fromEntries(Object.entries(library).map(([key,value])=>[key,value===null?nativePack[key]:value]));
   const project=await readProject(data,meshes);
   // 导入外部 JSON 不经过此处，不能指定生成记录或伪造已导出批次。
   const tag=row.area===project.model.area&&row.count===project.model.info.count?row.exportTag:null;
   // 重读图纸会重建画布。只有本机记录、修订号和版号都没有变化时才保留原场景。
   const unchanged=!auto&&committed&&id===active&&revisionOf(row)===revision&&!!tag&&tag===get().exportTag;
   if(!accept(project,auto,tag,unchanged))return;
   if(unchanged){manager.close();hide();savedNotice(uiText.draftRestored);return}
   seq++;generation++;
   fork=auto?sessionStorage.getItem(copyMarker)===id||!!window.opener:id!==active||fork;
   revision=revisionOf(row);
   committed=toggle.checked;
   manager.close();hide();
   active=id;activeImage=project.source.cad?.parts||project.source.image;assets=project.opts.assets;last=Promise.resolve(true);
   if(toggle.checked){
    sessionStorage.setItem(marker,id);
    if(fork)sessionStorage.setItem(copyMarker,id);
    else sessionStorage.removeItem(copyMarker);
   }else{
    // 暂停保存时的手动开稿仍可立即撤销；不续接草稿、版号或选品的存储引用。
    reset(!auto);
   }
   status();savedNotice(uiText.draftRestored);
  }catch{
   manager.close();error();fail(uiText.draftError);
  }finally{busy=false}
 }
 async function list(){
  const root=$('draft-list');root.replaceChildren();
  if(!db)return;
  try{
   for(const row of await rows()){
    const card=document.createElement('div'),heading=tile(row,row.id===active);
    const open=document.createElement('button'),del=document.createElement('button');
    open.className='bare';open.textContent=uiText.resumeDraft;
    open.onclick=()=>resume(row.id);
    del.className='action';del.textContent=uiText.draftDelete;
    del.onclick=async()=>{
     if(!confirm(uiText.draftRemove))return;
     try{await remove(row.id);await list()}catch{error()}
    };
    card.append(heading,open,del);root.append(card);
   }
  }catch{error()}
 }
 label.onclick=()=>{manager.showModal();list()};
 $('resume-copy').onclick=()=>{toggle.checked=true;toggle.onchange()};
 $('stay-paused').onclick=()=>{
  choice.hidden=true;
  try{sessionStorage.setItem(pausedHere,'1')}catch{error()}
 };
 toggle.onchange=()=>{
  try{
   choice.hidden=true;
   sessionStorage.removeItem(pausedHere);
   if(!toggle.checked){localStorage.setItem(preference,'1');reset();hide()}
   else{localStorage.removeItem(preference);save()}
  }catch{error()}
 };
 window.addEventListener('storage',e=>{
  if(e.key===preference&&db){
   if(e.newValue){choice.hidden=true;toggle.checked=false;reset();hide()}
   else if(!toggle.checked){
    // 另一页只能邀请继续保存，不替本页做选择，也不写回关闭前的草稿。
    choice.hidden=false;status();
    if(manager.open)$('draft-status').textContent=uiText.askResume;
    else notify(uiText.askResume);
   }
  }
  if(e.key===deleted&&e.newValue){
   if(previous===e.newValue)hide();
   if(active===e.newValue){
    const pending=!committed;
    reset();display(uiText.draftDeleted);notify(uiText.draftDeleted);
    if(pending)save();
   }else if(!toggle.checked)forgetCart?.();
   if(manager.open)list();
  }
 });
 $('draft-resume').onclick=()=>{if(previous)resume(previous)};
 $('draft-dismiss').onclick=hide;
 async function init(native,edit){
  bundled=native;
  try{
   db=await draftStore();
   toggle.checked=!localStorage.getItem(preference)&&!sessionStorage.getItem(pausedHere);
   const id=sessionStorage.getItem(marker),next=sessionStorage.getItem(switching);
   sessionStorage.removeItem(switching);
   const entries=await rows();
   if(edit&&!edit.started){
    // 仅恢复用户明确选择的那一版。不能用“最近使用”猜是哪一张图。
    const requested=entries.find(row=>row.exportTag===edit.edition);
    if(toggle.checked&&requested){
     sessionStorage.setItem(copyMarker,requested.id);
     await resume(requested.id,true);
    }
    return;
   }
   if(next&&(!toggle.checked||!entries.some(row=>row.id===id))){reset();fail(uiText.draftError);return}
   const current=entries.find(row=>row.id===id);
   // Firefox 有时把刷新报成普通导航。同一标签页的会话引用与数据库记录
   // 同时有效才续接；新标签页只展示恢复入口，切换语言无需依赖 referrer。
   if(toggle.checked&&current&&(!next||next===document.documentElement.lang.split('-')[0])){
    await resume(id,true);
   }else{
    reset();
    if(toggle.checked&&entries.length){
     previous=entries[0].id;
     $('draft-info').textContent=format(uiText.draftFound,title(entries[0]));
     panel.hidden=false;
    }
   }
  }catch{toggle.disabled=true;toggle.checked=false;db?.close();db=null;error()}
  finally{ready=true}
 }
 async function carry(next){
  const saving=last;
  if(!saving||!toggle.checked)return false;
  try{
   // 第一次选品后立即换语时，首份草稿的 id 要等写入校验成功才可用。
   if(!await saving||saving!==last||!active||!toggle.checked)return false;
   const [row]=await db.read(active,true);
   if(saving!==last||!active||!toggle.checked||!fresh(row)||revisionOf(row)!==revision)return false;
   sessionStorage.setItem(switching,next);
   return true;
  }catch{error();return false}
 }
 // 重置前等最后一次编辑落盘。重置后的方案另存，不能覆盖可恢复的原件。
 async function beforeReset(){
  if(!toggle.checked||!db)return true;
  const pending=last;
  if((pending&&!await pending)||pending!==last)return false;
  if(active)fork=true;
  return true;
 }
 // 已交接给询价页的版本必须可原样找回。继续编辑时另存，而不额外复制一遍当前文件。
 function keepQuoted(tag){
  const mark=()=>{
   if(!committed||!active||!toggle.checked||tag!==get().exportTag)return;
   fork=true;
   try{sessionStorage.setItem(copyMarker,active)}catch{}
  };
  if(committed)mark();
  else if(last)last.then(mark);
 }
 return {init,save,carry,beforeReset,pending,keepQuoted,savedNotice,get busy(){return busy},get saved(){return committed&&!!db},
  get enabled(){return !!db&&toggle.checked},
  async ensureSaved(){
   if(!db||!toggle.checked)return false;
   if(!committed&&!last)save();
   const write=last;
   return !!(write&&await write&&write===last&&committed);
  },
  get snapshot(){return committed&&active&&toggle.checked?active+':'+revision:null}};
}
