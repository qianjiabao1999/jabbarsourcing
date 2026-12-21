import {uiText,format} from './uiText.js';
import {readProject,writeProject} from './project.js';
import {bytesToText} from './glb.js';
import {nativePack} from '/assets/store-planner/products-v1.js';

// 只保存可复算的几何参数。照片、图纸文件名、相机画面及询价内容不进入数据库。
const $=id=>document.getElementById(id),life=24*3600*1000;
const marker='jabbar.planner.current',preference='jabbar.planner.pause',switching='jabbar.planner.language';
const stores=['summary','plans','libraries'];
function openDB(){
 return new Promise((resolve,reject)=>{
  const op=indexedDB.open('jabbar-store-drafts',1);
  const timer=setTimeout(()=>reject(Error()),2500);
  op.onupgradeneeded=()=>{for(const name of stores)op.result.createObjectStore(name)};
  op.onerror=op.onblocked=()=>{clearTimeout(timer);reject(Error())};
  op.onsuccess=()=>{clearTimeout(timer);resolve(op.result)};
 });
}
function request(db,write,action){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,write?'readwrite':'readonly');
  tx.onabort=()=>reject(tx.error);
  const result=action(...stores.map(name=>tx.objectStore(name)));
  tx.oncomplete=()=>resolve(result?.map(r=>r.result));
 });
}
const token=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join('-');
const fresh=row=>row&&row.time<=Date.now()+60000&&Date.now()-row.time<life;
const title=row=>row.area+' m² · '+format(uiText.totalCount,row.count)+' · '+new Date(row.time).toLocaleString(document.documentElement.lang,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});

export function recovery(get,accept,notify,fail){
 const manager=$('draft-manager'),toggle=$('draft-enabled'),label=$('draft-open'),panel=$('draft-notice');
 let db,bundled,active,previous,assets,last=null,busy=false,seq=0,ready=false;
 let committed=false,fork=false;
 const display=text=>{label.textContent=text;$('draft-status').textContent=text};
 const status=()=>display(!db?uiText.draftError:!toggle.checked?uiText.draftPaused:active?uiText.draftReady:uiText.drafts);
 const hide=()=>{panel.hidden=true;previous=null};
 const error=()=>display(uiText.draftError);
 function reset(){
  seq++;active=assets=last=null;committed=fork=false;
  try{sessionStorage.removeItem(marker)}catch{}
  status();
 }
 function save(){
  if(!ready||!db||!toggle.checked||!get().model)return;
  const serial=++seq;
  committed=false;
  hide();
  try{
   // 另一个标签页恢复过来的方案在首次编辑时分叉，不覆盖原标签页。
   if(fork){active=assets=null;fork=false}
   const {source,model}=get(),id=active||token();
   const data=writeProject(source,model,true);
   const summary={id,time:Date.now(),area:model.area,count:model.info.count};
   const pack=model.config.assets;
   // 默认模型只记内置编号；换库时才写自建 GLB。三个对象仓库同一事务提交。
   const library=active&&assets===pack?null:Object.fromEntries(Object.entries(pack||{}).map(([key,v])=>
    [key,v===bundled?.[key]?null:bytesToText(v.data)]));
   active=id;
   last=request(db,true,(index,plans,libraries)=>{
    index.put(summary,id);plans.put(data,id);
    if(library)libraries.put(library,id);
   }).then(()=>{
    if(serial!==seq)return false;
    assets=pack;
    sessionStorage.setItem(marker,id);
    committed=true;status();return true;
   }).catch(()=>{if(serial===seq){assets=null;error()}return false});
  }catch{error();last=null}
 }
 async function remove(id){
  await request(db,true,(...tables)=>{for(const table of tables)table.delete(id)});
  if(id===active)reset();
  if(id===previous)hide();
 }
 async function rows(){
  const [all]=await request(db,false,table=>[table.getAll()]);
  for(const row of all)if(!fresh(row))await remove(row.id);
  return all.filter(fresh).sort((a,b)=>b.time-a.time);
 }
 async function resume(id,auto=false){
  if(busy)return;
  busy=true;
  try{
   const [row,data,library]=await request(db,false,(...tables)=>tables.map(t=>t.get(id)));
   if(!fresh(row)||!library||typeof data!=='string')throw Error();
   const meshes=Object.fromEntries(Object.entries(library).map(([key,value])=>[key,value===null?nativePack[key]:value]));
   const project=await readProject(data,meshes);
   if(!accept(project,auto))return;
   fork=!auto&&id!==active;
   committed=toggle.checked;
   manager.close();hide();
   active=id;assets=project.opts.assets;last=Promise.resolve(true);
   if(toggle.checked)sessionStorage.setItem(marker,id);else reset();
   status();notify(uiText.draftRestored);
  }catch{
   manager.close();error();fail(uiText.draftError);
  }finally{busy=false}
 }
 async function list(){
  const root=$('draft-list');root.replaceChildren();
  if(!db)return;
  try{
   for(const row of await rows()){
    const card=document.createElement('div'),heading=document.createElement('strong');
    const open=document.createElement('button'),del=document.createElement('button');
    heading.textContent=title(row);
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
 toggle.onchange=()=>{
  try{
   if(!toggle.checked){localStorage.setItem(preference,'1');reset();hide()}
   else{localStorage.removeItem(preference);save()}
  }catch{error()}
 };
 window.addEventListener('storage',e=>{
  if(e.key===preference&&e.newValue){toggle.checked=false;reset();hide()}
 });
 $('draft-resume').onclick=()=>{if(previous)resume(previous)};
 $('draft-dismiss').onclick=hide;
 async function init(native){
  bundled=native;
  try{
   db=await openDB();
   db.onversionchange=()=>{db.close();db=null;error()};
   toggle.checked=!localStorage.getItem(preference);
   const id=sessionStorage.getItem(marker),next=sessionStorage.getItem(switching);
   sessionStorage.removeItem(switching);
   const entries=await rows();
   if(next&&(!toggle.checked||!entries.some(row=>row.id===id))){reset();fail(uiText.draftError);return}
   const current=entries.find(row=>row.id===id);
   // Firefox 有时把刷新报成普通导航。同一标签页的会话引用与数据库记录
   // 同时有效才续接；新标签页只展示恢复入口，切换语言无需依赖 referrer。
   if(toggle.checked&&current&&(!next||next===document.documentElement.lang.split('-')[0])){
    await resume(id,true);
    if(!next&&window.opener)fork=true;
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
  if(!active||!last||!toggle.checked)return false;
  try{
   if(!await last||!active)return false;
   const [row]=await request(db,false,t=>[t.get(active)]);
   if(!fresh(row))return false;
   sessionStorage.setItem(switching,next);
   return true;
  }catch{error();return false}
 }
 return {init,save,carry,get busy(){return busy},get saved(){return committed&&!!db}};
}
