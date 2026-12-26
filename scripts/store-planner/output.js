import {uiText,format} from './uiText.js';
import {$} from './editor.js';
import {THEMES,clamp} from './plan.js';
import {saveBlob} from './library.js';
import {drawingBasis} from './drawn-layout.js';
import {drawPlan,flatBackground,text,rounded} from './draw.js';
import {drawFilm,labelZones,DURATION} from './film.js';

const frame=(w,h)=>{
 const c=document.createElement('canvas');c.width=w;c.height=h;
 return c.getContext('2d');
};
export async function savePNG(canvas,name,check){
 const b=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!b)throw Error(uiText.imageFailed);
 check?.();
 saveBlob(b,name+'.png');
}
function planar(m,w=2048,h=1440,route=true){
 const g=frame(w,h);flatBackground(g,w,h);
 drawPlan(g,m,w,h,{route});
 return g.canvas;
}
function snap(v){
 const pose=v.pose(),{width,height}=v.canvas;
 const active=v.active,marker=v.marker.visible;
 v.active=false;v.marker.visible=false;
 return ()=>{
  v.renderer.setSize(width,height,false);v.marker.visible=marker;
  v.active=active&&!v.lost&&!v.canvas.hidden;v.place(pose,false);v.schedule(true);
 };
}
function render(v,m,w,h,mode,labels=false){
 const restore=snap(v);
 try{
  const g=frame(w,h);
  flatBackground(g,w,h);
  if(mode==='inside'){
   if(m.tour.cover)v.place(structuredClone(m.tour.cover),false);
   else v.spot(m.tour.spots[m.tour.featured||0]);
  }
  else if(mode==='orbit')v.setMode('orbit');
  v.renderer.setSize(w,h,false);v.paint();
  if(v.lost||v.renderer.getContext().isContextLost())throw Error(uiText.imageFailed);
  if(!mode&&v.mode==='orbit'){
   // 在合成背景前验明模型可见；不能将透明帧或离屏场景误当作正常图片。
   const probe=frame(128,96);
   probe.drawImage(v.canvas,0,0,128,96);
   if(!probe.getImageData(0,0,128,96).data.some((v,i)=>i%4===3&&v>190))throw Error(uiText.emptyView);
  }
  g.drawImage(v.canvas,0,0,w,h);
  if(labels&&v.mode==='orbit')labelZones(g,v,m,w,h);
  return g.canvas;
 }finally{restore()}
}
export function coverPreview(canvas,view,m){
 const image=render(view,m,canvas.width,canvas.height,'inside');
 canvas.getContext('2d').drawImage(image,0,0);
}
export function imageOutput(action,view,m,mode,overlay,plan,prefix,check){
 const save=(canvas,kind)=>savePNG(canvas,prefix+'-'+kind,check);
 if(action==='plan')return save(planar(m),'plan');
 if(action==='current'&&(mode==='plan'||!view)){
  // 在原视口坐标系中重绘，避免导出分辨率改变缩放中心、边距或平移量。
  const {clientWidth:w,clientHeight:h}=$('flat');
  if(!w||!h)throw Error(uiText.imageFailed);
  const scale=2160/Math.max(w,h);
  const g=frame(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
  g.scale(g.canvas.width/w,g.canvas.height/h);
  flatBackground(g,w,h);
  drawPlan(g,m,w,h,plan);
  return save(g.canvas,'plan-view');
 }
 if(action==='current'){
  const aspect=view.canvas.width/view.canvas.height;
  const [w,h]=aspect>1?[2160,Math.round(2160/aspect)]:[Math.round(2160*aspect),2160];
  return save(render(view,m,w,h,null,overlay),mode);
 }
 const w=2260,h=1580,g=frame(w,h);
 const {info}=m;
 g.fillStyle='#f2f5f2';g.fillRect(0,0,w,h);
 text(g,'Jabbar Sourcing',74,59,33,'#08635f','left',700);
 text(g,THEMES[m.config.theme].name+(m.config.series!=='classic'?' · '+uiText.fixtureTrial:' · '+uiText.shopDesign),74,125,53,'#183639','left',700,875);
 const stats=[[m.part?uiText.area:uiText.shopArea,m.area+' m²'],[uiText.wallUnits,info.wall],[m.drawn||m.config.series!=='classic'?uiText.fixtureUnits:info.special?uiText.customUnits:uiText.gondolas,info.island],[m.pendingTill?uiText.tillFound:uiText.checkout,info.cash],[uiText.frontage,info.length+' m']];
 stats.forEach(([name,value],i)=>{
  const x=978+i*255;
  text(g,name,x,62,28,'#486069','left',500,234);
  text(g,value,x,116,42,'#193e40','left',700,234);
 });
 const panel=(img,x,y,title)=>{
  g.save();g.beginPath();g.roundRect(x,y,img.width,img.height,23);g.clip();
  g.drawImage(img,x,y);
  rounded(g,x+21,y+21,245,54,11,'#123635ea');text(g,title,x+144,y+48,26,'#fff','center',700,222);
  g.restore();
 };
 panel(render(view,m,1210,1256,'orbit',true),66,199,uiText.overhead);
 panel(planar(m,891,626),1303,199,uiText.plan);
 panel(render(view,m,891,606,m.tour.spots.length?'inside':'orbit'),1303,849,m.tour.spots.length?uiText.insideView:uiText.farView);
 const orientation=(m.drawn?uiText[drawingBasis(m)]:m.config.direction==='along'?uiText.along:uiText.across)+
  (m.outlineChanged?' · '+uiText.boundaryEdited:'');
 const section=m.part?[format(uiText.cadSection,m.part,m.parts),uiText[m.role]].filter(Boolean).join(' · ')+' · ':'';
 const target=uiText.spacing+': '+m.config.spacing.toFixed(2)+' m';
 const measured=m.facing?' · '+format(uiText.minFacing,m.facing.d.toFixed(3)):'';
 text(g,section+orientation+' · '+target+measured+' · '+uiText.verifySite,71,m.drawn?1493:1518,28,'#465f5e','left',500,1620);
 if(m.drawn){
  const count=m.review.bad.size;
  text(g,format(uiText.cadCounts,m.review.rows,m.review.ends)+(count?' · '+format(uiText.cadConflict,count):''),71,1542,28,count?'#a03419':'#08635f','left',600,1620);
 }
 text(g,'JABBAR    /    STORE   STUDIO',w-66,1519,23,'#597172','right',700);
 return save(g.canvas,'design');
}
function getMime(){
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)return;
 return ['video/mp4;codecs=avc1.42001f','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(s=>MediaRecorder.isTypeSupported(s));
}

export function filmController(view,notify,resize,icon){
 const dlg=$('screening'),msg=$('record-msg'),canvas=$('reel'),bar=$('playhead'),save=$('render-film'),toggle=$('toggle-film');
 const mime=getMime();
 let restore,scene,timer=0,started=0,elapsed=0,running=false,last=-1,capture=null;
 function frameAt(v){
  elapsed=clamp(v,0,DURATION);
  drawFilm(canvas,view,scene,elapsed);
  $('elapsed').value='0:'+String(Math.floor(elapsed)).padStart(2,'0')+' / 0:34';
  bar.value=elapsed;
 }
 function controls(){
  toggle.replaceChildren(icon(running?'pause':'play'));
  toggle.setAttribute('aria-label',running?uiText.pause:uiText.play);
  toggle.disabled=bar.disabled=!!capture;
  save.textContent=capture?uiText.cancelRecording:uiText.saveVideo;
  save.classList.toggle('film-recording',!!capture);
  save.disabled=!mime;
 }
 function pause(){
  running=false;cancelAnimationFrame(timer);controls();
 }
 function stop(success){
  const current=capture;capture=null;
  if(!current)return;
  current.keep=success;
  if(current.recorder.state!=='inactive')current.recorder.stop();
  current.stream.getTracks().forEach(t=>t.stop());
  msg.textContent=success?uiText.encoding:uiText.cancelled;
  controls();
 }
 function loop(now){
  if(!running||!dlg.open||view.lost)return;
  if(now-last>=31){
   last=now;frameAt((now-started)/1000);
   if(elapsed>=DURATION){pause();stop(true);return}
  }
  timer=requestAnimationFrame(loop);
 }
 function play(){
  if(running)return;
  if(elapsed>=DURATION)frameAt(0);
  running=true;last=-100;started=performance.now()-elapsed*1000;
  controls();timer=requestAnimationFrame(loop);
 }
 function record(){
  if(capture){stop(false);pause();return}
  if(!mime){msg.textContent=uiText.unsupportedRecording;return}
  pause();frameAt(0);
  let stream;
  try{
   stream=canvas.captureStream(25);
   const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6500000});
   const parts=[],name='Jabbar-'+scene.area+'sqm-tour.'+(mime.includes('mp4')?'mp4':'webm');
   const task={stream,recorder,keep:false};
   recorder.ondataavailable=e=>{if(e.data?.size)parts.push(e.data)};
   recorder.onerror=()=>{
    if(capture===task){pause();stop(false);msg.textContent=uiText.recordFailed}
   };
   recorder.onstop=()=>{
    if(!task.keep)return;
    const blob=new Blob(parts,{type:recorder.mimeType||mime});
    if(!blob.size){msg.textContent=uiText.emptyVideo;return}
    saveBlob(blob,name);
    if(!capture)msg.textContent=format(uiText.checkDownload,name);
   };
   recorder.start();capture=task;
   msg.textContent=uiText.stayVisible;
   play();
  }catch(e){
   stream?.getTracks().forEach(t=>t.stop());capture=null;controls();
   msg.textContent=uiText.deviceLimit;
  }
 }
 toggle.onclick=()=>running?pause():play();
 save.onclick=record;
 bar.oninput=()=>{const v=+bar.value;pause();frameAt(v)};
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden||!dlg.open)return;
  pause();
  if(capture){stop(false);msg.textContent=uiText.backgroundStop}
 });
 dlg.addEventListener('close',()=>{
  pause();stop(false);restore?.();restore=null;scene=null;resize();
 });
 return (model,download=false)=>{
  if(!view)return notify(uiText.needWebgl);
  scene=model;restore=snap(view);
  dlg.showModal();view.renderer.setSize(canvas.width,canvas.height,false);
  msg.textContent=mime?'':uiText.playbackOnly;
  if(download)record();else{frameAt(0);play()}
 };
}
