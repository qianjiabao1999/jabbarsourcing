import {uiText,format} from './uiText.js';
import {nativePack} from './packs.js';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {FIXTURES,realMeshes} from './fixtures.js';
import {displays} from './feature.js';
import {SPECIALS,PRODUCTS,SHELVES,base,limits,stock,checkSpec} from './models.js';
import {assemble,soloScene,modelFile,saveBlob} from './library.js';
import {textToBytes,importItem,assetBytes,maxAssets} from './glb.js';
import {fitText} from './display-check.js';
import {bay} from './classic-stock.js';
import {CATS} from './plan.js';
import {drawnName} from './drawn-layout.js';
import {$} from './editor.js';
import {writeLibrary,readLibrary} from './project.js';

// 与模型库复用同一画布和渲染器，手机上反复切换货架不会新增 WebGL 上下文。
let sharedBench;
const viewer=()=>sharedBench??=bench();
export function frontView(m,r){
 const dlg=$('closeup'),container=$('bench');
 const restore=()=>{
  if(dlg.open||!dlg.contains(container))return;
  sharedBench?.clear();$('lab').querySelector('.model-main').prepend(container);
 };
 const id=r.fixture||r.exhibit||r.type,opts=m.config;
 const isolated=soloScene(id,opts.custom,true,r.cat,opts.style,opts.assets);
 isolated.config.showPegs=opts.showPegs;isolated.config.packing=opts.packing;
 const index=m.units.findIndex(item=>item.id===r.id),original=m.units[index];
 isolated.isolated.closeup=true;isolated.isolated.index=index;
 isolated.units=[{...r,c:[0,0],U:[1,0],angle:0,edge:0}];
 if(original.cat===r.cat&&original.fixture===r.fixture)isolated.inventory=m.inventory;
 isolated.bay=bay(m,r);
 const fit=fitText({...m,inventory:isolated.inventory},r);
 $('front-fit').textContent=fit.text;$('front-fit').classList.toggle('warn',!!fit.misses);
 $('front-caption').textContent=(r.drawing?drawnName(r):base(id).name)+' · '+CATS[r.cat].name;
 dlg.classList.toggle('long-bay',r.w>r.size*1.2);
 $('front-preview').append(container);
 dlg.onclose=restore;dlg.showModal();
 try{
  viewer().update(isolated,true);
 }catch{
  dlg.close();restore();return false;
 }
 return true;
}

// 渲染一次模型正侧视图，再复制到普通 2D 画布。复用模型库的 WebGL 上下文。
export function modelIcon(model,id,target){
 const {custom,style,assets}=model.config;
 const single=soloScene(id,custom,false,0,style,assets);
 const r=model.units.find(t=>(t.fixture||t.exhibit||t.type)===id);
 single.units=[{...r,c:[0,0],angle:0,U:[1,0],edge:0}];
 return viewer().thumbnail(single,target);
}

function bench(){
 const c=$('model-preview'),scene=new T.Scene();
 const render=new T.WebGLRenderer({canvas:c,antialias:true,alpha:true});
 render.setClearColor(0,0);
 const sky=new T.HemisphereLight(0xfff9f1,0xd2e6f8,1.84);
 const key=new T.DirectionalLight(0xfff5ed,2.03),fill=new T.DirectionalLight(0xd6ebfe,.65);
 key.position.set(3,5,4);fill.position.set(-4,2,-2);
 scene.add(sky,key,fill);
 const cam=new T.OrthographicCamera(-1,1,1,-1,.001,55);
 const controls=new OrbitControls(cam,c);
 controls.enablePan=false;controls.maxPolarAngle=Math.PI*.86;
 controls.minZoom=.52;controls.maxZoom=6;
 let item,rad=.72,target=.6,pending=0,front=false,span=1,height=1;
 function paint(){
  if(!item||!c.clientWidth||!c.clientHeight||!(front?$('closeup'):$('lab')).open)return;
  const w=c.clientWidth,h=c.clientHeight,a=w/h;
  const dpr=Math.min(window.devicePixelRatio||1,2);
  render.setSize(Math.round(w*dpr),Math.round(h*dpr),false);
  const r=front?Math.max(height,span/a)*.56:rad*.68/Math.min(1,a);
  Object.assign(cam,{left:-r*a,right:r*a,top:r,bottom:-r});
  cam.updateProjectionMatrix();
  render.render(scene,cam);
 }
 const queue=()=>{if(!pending)pending=requestAnimationFrame(()=>{pending=0;paint()})};
 new ResizeObserver(queue).observe(c);
 controls.addEventListener('change',queue);
 function reset(){
  if(front)cam.position.set(0,target,5.58);
  else cam.position.set(2.75,1.81+target,5.58);
  cam.zoom=1;
  controls.target.set(0,target,0);controls.update();queue();
 }
 $('bench-reset').onclick=reset;
 const zoom=f=>{cam.zoom=Math.max(.52,Math.min(6,cam.zoom*f));controls.update();queue()};
 $('front-plus').onclick=()=>zoom(1.25);$('front-minus').onclick=()=>zoom(.8);
 c.onkeydown=e=>{
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','0'].includes(e.key)){
   e.preventDefault();
   if(e.key==='0')reset();
   else{
    let axis=e.key==='ArrowUp'||e.key==='ArrowDown';
    if(axis)cam.zoom=Math.min(6,Math.max(.52,cam.zoom*(e.key==='ArrowUp'?1.18:.82)));
    else cam.position.applyAxisAngle(new T.Vector3(0,1,0),e.key==='ArrowRight'?.15:-.15);
    controls.update();queue();
   }
  }
 };
 const clear=()=>{if(item){item.root.removeFromParent();item.dispose();item=null}};
 return {
  thumbnail(m,targetCanvas){
   if(item)return false;
   const sample=assemble(m);
   try{
    const bounds=new T.Box3().setFromObject(sample.root,true);
    const mid=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
    const extent=Math.max(size.x*.9+size.z*.44,size.y+.28*size.z+.12*size.x)*.57;
    const eye=new T.OrthographicCamera(-extent,extent,extent,-extent,.001,35);
    eye.position.copy(mid).add(new T.Vector3(2.9,1.95,6));
    eye.lookAt(mid);scene.add(sample.root);
    render.setSize(targetCanvas.width,targetCanvas.height,false);render.render(scene,eye);
    const g=targetCanvas.getContext('2d');
    g.clearRect(0,0,targetCanvas.width,targetCanvas.height);
    g.drawImage(c,0,0);return true;
   }finally{sample.root.removeFromParent();sample.dispose()}
  },
  update(m,recenter){
   const built=assemble(m);
   clear();item=built;scene.add(item.root);
   const sz=new T.Box3().setFromObject(item.root,true).getSize(new T.Vector3());
   front=!!m.isolated.closeup;span=sz.x;height=sz.y;
   controls.enablePan=front;controls.zoomToCursor=front;
   const old=target;
   rad=Math.max(sz.x,sz.z,sz.y,Math.hypot(sz.x,sz.z)*.88);
   target=sz.y*.5;
   if(recenter)reset();
   else{cam.position.y+=target-old;controls.target.y=target;controls.update();queue()}
  },clear
 };
}
export function modelStudio(getOptions,commit,toast){
 const dlg=$('lab'),source=$('model-id'),trial=$('trial');
 const fields=['w','d','h','levels','color','accent'];
 let draw,cache,assets,custom,id,delay=0,epoch=0,locked=false;
 function opt(group,p){group.add(new Option(p.name,p.id))}
 const initGroup=(name,models)=>{
  const group=document.createElement('optgroup');group.label=name;
  models.forEach(p=>group.append(new Option(p.name,p.id)));source.add(group);
 };
 initGroup(uiText.sevenStyles,FIXTURES);
 initGroup(uiText.standardGroup,Object.values(SHELVES));
 initGroup(uiText.specialGroup,SPECIALS);
 CATS.forEach((cat,i)=>{
  const items=PRODUCTS.filter(p=>p.cat===i);
  if(items.length){initGroup(cat.name,items);trial.add(new Option(cat.name,String(i)))}
 });
 function error(v){$('lab-error').textContent=v||''}
 function busy(v){
  locked=v;
  for(const node of dlg.querySelectorAll('button:not([data-close]),input,select'))node.disabled=v;
 }
 const input=k=>$('size-'+k);
 function form(){
  const data={};
  for(const k of fields)data[k]=k==='color'||k==='accent'?input(k).value:Number(input(k).value);
  return checkSpec(id,data);
 }
 function preview(recenter=false){
  clearTimeout(delay);
  const hint=$('trial-fit');hint.hidden=true;hint.textContent='';
  try{
   const data=form(),spec=base(id),ref=assets[id]||realMeshes[id]||displays[id],library={...custom,[id]:data};
   const m=soloScene(id,library,trial.value!=='-1',Math.max(0,+trial.value),getOptions().style,assets);
   m.config.showPegs=getOptions().showPegs;m.config.packing=getOptions().packing;
   draw.update(m,recenter);cache=m;
   if(m.isolated.stocked&&m.units[0]&&id!=='counter'){
    const fit=fitText(m,m.units[0]);hint.hidden=false;
    hint.textContent=fit.text;hint.classList.toggle('warn',!!fit.misses);
   }
   $('model-code').textContent=(ref?'Blender / GLB':uiText.parameters)+'   ·   '+id.toUpperCase();
   $('model-dim').textContent=[data.w,data.d,data.h].join(' × ')+' mm';
   $('model-info').textContent=ref?(format(uiText.triangles,ref.triangles.toLocaleString(document.documentElement.lang))+' '+(data.levels?(ref.levels.length===data.levels?uiText.meshLevels:uiText.evenlySpaced):uiText.importedGeometry)):
    data.levels?uiText.resizeHint:uiText.swapHint;
   if(spec.fixture)$('model-info').textContent=(assets[id]?uiText.revised:uiText.original)+' · '+spec.name+' · '+format(uiText.shelfHeights,spec.decks.map(Math.round).join(' / '))+' '+(spec.key==='hook'?'6 × 8. ':'')+uiText.keepSupports;
   if(spec.special)$('model-info').textContent=uiText.keepPlatform;
   error();return data;
  }catch(e){error(e.message);cache=null;return null}
 }

 function choose(){
  id=source.value;
  const p=stock(custom,id),rules=limits(id);
  const fixed=!!(p.fixture||p.special);
  $('level-box').hidden=!p.levels&&!fixed;
  $('level-value').hidden=!p.levels;
  $('level-box').style.gridTemplateColumns=p.levels?'':'1fr';
  $('finishes').hidden=fixed||!!assets[id];
  for(const k of ['w','h','d'])input(k).readOnly=fixed;
  for(const o of trial.options)o.hidden=!!(p.special&&o.value!=='-1'&&Number(o.value)!==p.cat);
  $('model-note').textContent=p.fixture?uiText.blenderHelp:
   uiText.importHint;
  for(const k of fields){
   input(k).value=p[k]??'';
   if(rules[k]){
    const [a,b]=rules[k];Object.assign(input(k),{min:a,max:b,title:a+' – '+b});
   }
  }
  if(!p.levels&&!fixed)trial.value='-1';
  else if(p.special&&trial.value!=='-1')trial.value=String(p.cat);
  input('levels').disabled=!!assets[id]?.levels.length;
  preview(true);
 }
 function adopt(id,mesh){
  const v={...stock(custom,id),...mesh.dims};
  if(mesh.levels.length&&base(id).levels)v.levels=mesh.levels.length;
  const next={...assets,[id]:mesh};
  if(assetBytes(next)>maxAssets)throw Error(uiText.importedSize);
  const spec=checkSpec(id,v);
  custom[id]=spec;assets=next;
 }
 function finish(c,a,tip){
  // 打开面板会浅复制库。只有替换实际模型才切换资产版本；
  // 仅查看、试摆或改回原值，不添加虚假撤销步骤。
  const cfg=getOptions(),old=cfg.assets||{};
  const sameAssets=Object.keys(old).length===Object.keys(a).length&&Object.keys(a).every(k=>a[k]===old[k]);
  const ids=new Set([...Object.keys(cfg.custom||{}),...Object.keys(c)]);
  if(sameAssets&&[...ids].every(k=>{
   const before=stock(cfg.custom,k),after=stock(c,k);
   return fields.every(key=>before[key]===after[key]);
  })){dlg.close();return}
  commit(c,sameAssets?cfg.assets:a);dlg.close();toast(tip);
 }
 $('commit-model').onclick=()=>{
  const data=preview();if(!data)return;
  try{
   const c={...custom,[id]:data};
   if(!assets[id]&&Object.entries(data).every(([k,v])=>v===base(id)[k]))delete c[id];
   finish(c,assets,uiText.updated);
  }catch(e){error(e.message)}
 };
 $('default-model').onclick=()=>{delete custom[id];delete assets[id];choose()};
 $('light-pack').onclick=()=>{
  if((Object.keys(getOptions().assets||{}).length||Object.keys(getOptions().custom||{}).length)&&!window.confirm(uiText.confirmRestore))return;
  try{finish({},{} ,uiText.liteReady)}catch(e){error(e.message)}
 };

 async function transaction(fn){
  const rev=epoch;
  if(locked)return;
  try{busy(true);error();await fn(()=>rev===epoch&&dlg.open)}
  catch(e){if(rev===epoch)error(e.message||uiText.failedModel)}
  finally{if(rev===epoch){busy(false);input('levels').disabled=!!assets[id]?.levels.length}}
 }
 $('native-pack').onclick=()=>transaction(async active=>{
  const packed=nativePack;
  if(Object.keys(packed).some(key=>custom?.[key])&&!window.confirm(uiText.confirmSet))return;
  const pending=[];
  for(const [key,raw] of Object.entries(packed)){
   if(!active())return;
   $('model-info').textContent=uiText.loadingBlender+' '+(pending.length+1)+' / '+Object.keys(packed).length;
   pending.push([key,await importItem(textToBytes(raw),key)]);
  }
  if(!active())return;
  const old={...custom},oldAssets={...assets};
  try{
   for(const [id,p] of pending)adopt(id,p);
   finish(custom,assets,uiText.setReady);
  }catch(e){custom=old;assets=oldAssets;choose();throw e}
 });
 $('load-glb').onclick=()=>$('glb-file').click();
 $('glb-file').onchange=e=>{
  const f=e.target.files?.[0];e.target.value='';
  if(!f)return;
  transaction(async active=>{
   if(f.size>3*1024*1024)throw Error(uiText.singleSize);
   const bytes=await f.arrayBuffer();
   if(!active())return;
   const mesh=await importItem(bytes,id);
   if(active()){adopt(id,mesh);choose()}
  });
 };
 $('save-glb').onclick=()=>transaction(async active=>{
  if(!preview())return;
  const ref=assets[id]||realMeshes[id]||displays[id];
  const filename='Jabbar-'+id+(cache.isolated.stocked?'-stocked':'')+'.glb';
  const b=ref&&!cache.isolated.stocked&&['w','d','h'].every(k=>ref.dims[k]===form()[k])?
   new Blob([ref.data],{type:'model/gltf-binary'}):await modelFile(cache);
  if(active())saveBlob(b,filename);
 });
 function remember(){
  const data=form();
  if(!assets[id]&&Object.entries(data).every(([k,v])=>v===base(id)[k]))delete custom[id];
  else custom[id]=data;
 }
 source.onchange=()=>{
  try{remember();choose()}catch(e){source.value=id;error(e.message)}
 };
 $('lib-save').onclick=()=>{
  try{
   remember();
   const file=new Blob([writeLibrary(custom,assets)],{type:'application/json'});
   saveBlob(file,'Jabbar-Models-'+new Date().toISOString().slice(0,19).replace(/[:T]/g,'-')+'.json');
   error();$('model-info').textContent=uiText.libraryReady;
  }catch(e){error(e.message)}
 };
 $('lib-open').onclick=()=>$('lib-file').click();
 $('lib-file').onchange=e=>{
  const f=e.target.files?.[0];e.target.value='';
  if(!f)return;
  transaction(async active=>{
   if(f.size>18*1024*1024)throw Error(uiText.librarySize);
   const data=await readLibrary(await f.text(),{custom,assets});
   if(!active())return;
   custom=data.custom;assets=data.assets;
   if(data.focus)source.value=data.focus;
   choose();
   $('model-info').textContent=uiText.libraryOpened+' '+(data.replaced?format(uiText.merged,data.replaced)+' ':'')+uiText.applyHint;
  });
 };
 trial.onchange=()=>preview();
 // 部分手机只缩小可视窗口，100dvh 仍包含键盘。只调整本弹窗，不滚动底层页面；
 // 双指放大时仍让浏览器掌管视口。
 const viewport=window.visualViewport,grid=dlg.querySelector('.model-grid');
 let frame;
 function fitKeyboard(){
  if(!dlg.open)return;
  const reduced=viewport&&Math.abs(viewport.scale-1)<.02&&innerHeight-viewport.height>80;
  const height=reduced?viewport.height:innerHeight;
  dlg.classList.toggle('keyboard',!!reduced);
  dlg.classList.toggle('short-keyboard',height<280);
  if(reduced)dlg.style.setProperty('--key-top',Math.ceil(viewport.offsetTop)+'px');
  dlg.style.setProperty('--key-room',Math.floor(height)+'px');
  const field=document.activeElement;
  if((reduced||height<280)&&grid.contains(field)&&field.matches('input,select')){
   const a=field.getBoundingClientRect(),b=grid.getBoundingClientRect();
   if(a.top<b.top+4||a.bottom>b.bottom-4)grid.scrollTop+=(a.top+a.bottom-b.top-b.bottom)/2;
  }
 }
 function queueFit(){
  if(!dlg.open)return;
  cancelAnimationFrame(frame);frame=requestAnimationFrame(fitKeyboard);
 }
 viewport?.addEventListener('resize',queueFit);
 viewport?.addEventListener('scroll',queueFit);
 dlg.addEventListener('focusin',queueFit);
 for(const k of fields)input(k).oninput=()=>{
  clearTimeout(delay);delay=setTimeout(()=>preview(),120);
 };
 dlg.addEventListener('close',()=>{
  if(dlg.open)return;
  epoch++;clearTimeout(delay);busy(false);
  if(dlg.contains($('bench')))draw?.clear();
  assets={};custom={};cache=null;
 });
 return ()=>{
  const cfg=getOptions();
  epoch++;busy(false);
  assets={...cfg.assets};custom={...cfg.custom};
  source.value=cfg.series==='classic'?'wall':'real_'+(cfg.series==='real'?'display':cfg.series);
  if(!dlg.contains($('bench')))dlg.querySelector('.model-main').prepend($('bench'));
  trial.value='-1';dlg.showModal();dlg.scrollTop=grid.scrollTop=0;fitKeyboard();
  try{
   draw??=viewer();choose();
  }catch(e){busy(true);error(uiText.previewFailed)}
 };
}
