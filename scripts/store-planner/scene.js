import {uiText} from './uiText.js';
import * as T from 'three';
import {decorate} from './merch.js';
import {nearby} from './nearby.js';
import {clamp,plus,minus,mul,norm,dist,inside,nearest,touches,footprint} from './plan.js';
export class ModelView{
 constructor(canvas,interaction,explain){
  this.canvas=canvas;
  this.interaction=interaction;this.explain=explain;
  const flags={alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'};
  // 由浏览器判断图形开销。不读取显卡型号；纯软件设备仍可操作 3D。
  const gpu=canvas.getContext('webgl2',{...flags,failIfMajorPerformanceCaveat:true});
  const context=gpu||canvas.getContext('webgl2',{...flags,antialias:false});
  this.software=!gpu;
  this.compact=this.software||navigator.deviceMemory<=4||navigator.hardwareConcurrency<=4;
  if(!context)throw Error(uiText.glMissing);
  this.renderer=new T.WebGLRenderer({canvas,context,...flags});
  this.renderer.setClearColor(0,0);
  this.renderer.shadowMap.enabled=!this.software;
  this.renderer.shadowMap.type=T.PCFShadowMap;
  this.renderer.shadowMap.autoUpdate=false;
  this.scene=new T.Scene();
  const sky=new T.HemisphereLight(0xfffdfb,0xeae6e0,2.12);
  this.sun=new T.DirectionalLight(0xfff5e7,2.08);
  this.sun.castShadow=true;
  this.sun.shadow.mapSize.setScalar(this.compact?1024:2048);
  this.sun.shadow.bias=-.00026;
  this.sun.shadow.normalBias=.018;
  this.sun.shadow.radius=3.6;
  this.rim=new T.DirectionalLight(0xe6faff,.86);
  this.rim.position.set(-4,6,-3);
  this.scene.add(sky,this.sun,this.sun.target,this.rim);
  this.sky=sky;
  this.ortho=new T.OrthographicCamera(-1,1,1,-1,.01,600);
  this.persp=new T.PerspectiveCamera(60,1,.05,400);
  this.marker=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry()),new T.LineBasicMaterial({color:'#ef752d',transparent:true,depthTest:false}));
  this.marker.visible=false;this.marker.renderOrder=10;
  this.scene.add(this.marker);
  this.pointers=new Map();this.active=false;this.pending=0;
  this.bind();this.setMode('orbit');
  canvas.addEventListener('webglcontextlost',e=>{
   e.preventDefault();this.lost=true;this.active=false;this.pointers.clear();
   this.onContext?.(false);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
   this.lost=false;
   this.renderer.shadowMap.enabled=!this.software&&(this.model?.info.count??0)<138;
   this.renderer.shadowMap.type=T.PCFShadowMap;
   this.renderer.shadowMap.autoUpdate=false;
   this.onContext?.(true);this.schedule(true);
  });
 }
 setModel(m){
  const next=decorate(this.scene,m,null,null,{compact:this.compact,software:this.software});
  if(next.externalFaces>8500000){
   next.dispose();
   throw Error(uiText.tooComplex);
  }
  this.shop?.dispose();this.model=m;this.shop=next;
  this.obstacles=nearby(m.units.concat(m.blocks).map(r=>({...r,w:r.w+.29,d:r.d+.29})));
  this.marker.visible=false;this.aimRack=null;
  const [x,z]=m.box.c,b=Math.max(6,m.box.w,m.box.d)*.94;
  this.sun.target.position.set(x,0,z);
  this.sun.position.set(x+b*.6,1.8*b,z+b*.8);
  Object.assign(this.sun.shadow.camera,{left:-b,right:b,bottom:-b,top:b,near:.1,far:b*5});
  this.sun.shadow.camera.updateProjectionMatrix();
  this.renderer.shadowMap.enabled=!this.software&&m.info.count<138;
  this.setMode(this.mode);
 }
 setMode(mode){
  this.mode=mode;this.panAspect=null;this.aimRack=null;
  const U=this.model?.drawn?this.model.U:null;
  this.yaw=mode==='inside'?0:U?Math.atan2(U[1],U[0])+.36:.53;
  this.pitch=mode==='inside'?-.08:U?.84:.67;
  this.zoom=1;this.pan=[0,0];
  this.eye=this.model?.tour?.spots[0]?.p.slice()??[0,-.46];this.progress=1;this.altitude=1.59;
  this.schedule(true);
 }
 pose(){
  const {mode,yaw,pitch,eye,zoom,pan,progress,altitude}=this;
  return {mode,yaw,pitch,eye:eye.slice(),zoom,pan:pan.slice(),progress,altitude,
   ...(mode==='orbit'?{panAspect:this.panAspect}:{})};
 }
 place(v,now=true){
  this.aimRack=null;this.panAspect=null;
  Object.assign(this,v,{pan:v.pan.slice()});
  if(now)this.paint();else this.schedule();
 }
 spot(v){
  this.setMode('inside');this.eye=v.p.slice();this.yaw=v.yaw;this.pitch=v.pitch;this.zoom=v.zoom??1;
  this.schedule();
 }
 project([x,z],y,w,h){
  const p=new T.Vector3(x,y,z).project(this.camera);
  return [(p.x+1)*w/2,(1-p.y)*h/2];
 }
 focusRack(r){
  this.setMode('orbit');this.aimRack=r;
  this.zoomBy(Math.max(this.model.box.w,this.model.box.d)/8+1.25);
  this.select(r);
 }
 select(r){
  this.marker.visible=!!r;
  if(r){this.marker.position.set(r.c[0],r.size*.5,r.c[1]);this.marker.rotation.y=-r.angle;this.marker.scale.set(r.w+.023,r.size+.075,r.d+.036)}
  this.schedule();
 }
 size(width,height){
  if(!width||!height)return;
  const dpr=Math.min(window.devicePixelRatio||1,this.software?1:this.compact?1.6:2.2,(this.software?900:2400)/Math.max(width,height));
  const w=Math.round(dpr*width),h=Math.round(dpr*height);
  if(w!==this.canvas.width||h!==this.canvas.height)this.renderer.setSize(w,h,false);
  this.schedule();
 }
 schedule(shadow=false){
  if(shadow)this.renderer.shadowMap.needsUpdate=true;
  if(!this.pending&&this.active&&this.model)this.pending=requestAnimationFrame(()=>{this.pending=0;if(this.active)this.paint()});
 }
 paint(){
  if(this.lost||!this.model||!this.canvas.width||!this.canvas.height)return;
  const indoor=this.mode==='inside';
  const c=this.camera=indoor?this.persp:this.ortho;
  const aspect=this.canvas.width/this.canvas.height;
  const v=new T.Vector3(Math.sin(this.yaw)*Math.cos(this.pitch),Math.sin(this.pitch),Math.cos(this.yaw)*Math.cos(this.pitch));
  const [x,z]=this.model.box.c;
  if(indoor){
   c.aspect=aspect;c.fov=clamp((aspect<1?78:60)/this.zoom,39,95);
   c.position.set(this.eye[0],this.altitude,this.eye[1]);
   c.lookAt(c.position.clone().add(new T.Vector3(v.x,v.y,-v.z)));
   this.scene.background=new T.Color('#f6f1e8');
  }else{
   this.scene.background=null;
   c.position.copy(new T.Vector3(x,1.1,z)).addScaledVector(v,200);
   c.lookAt(x,1.1,z);c.updateMatrixWorld();
   let lo=Infinity,hi=-Infinity,l=Infinity,h=-Infinity;
   for(const p of this.model.outline)for(const y of [-.35,(this.model.roomHeight??3.138)+.052]){
    let t=new T.Vector3(p[0],y,p[1]).applyMatrix4(c.matrixWorldInverse);
    lo=Math.min(lo,t.x);hi=Math.max(hi,t.x);l=Math.min(l,t.y);h=Math.max(h,t.y);
   }
   const mag=Math.max((hi-lo)/aspect,h-l)*.53/this.zoom;
   const cx=(hi+lo)/2,cy=(h+l)/2;
   if(this.aimRack){
    const {c:[rx,rz],size}=this.aimRack;
    const p=new T.Vector3(rx,size/2,rz).applyMatrix4(c.matrixWorldInverse);
    this.pan=[(p.x-cx)/(2*mag*aspect),(p.y-cy)/(2*mag)];
    this.aimRack=null;
   }else if(this.panAspect&&this.panAspect!==aspect){
    // pan 是画布宽高的比例。先还原旧视口的米制偏移，再投到新视口；
    // 保持镜头中心而非强制回到货架，用户双指平移过的视角也能保留。
    const scale=Math.max((hi-lo)/this.panAspect,h-l)/Math.max((hi-lo)/aspect,h-l);
    this.pan=[this.pan[0]*scale*this.panAspect/aspect,this.pan[1]*scale];
   }
   this.panAspect=aspect;
   // 按当前投影下的真实轮廓限制平移；窄长店或凹形店不能仅依赖外接框。
   const floor=this.model.outline.map(([x,z])=>{
    const p=new T.Vector3(x,0,z).applyMatrix4(c.matrixWorldInverse);
    return [(p.x-cx)/(mag*2*aspect),(p.y-cy)/(mag*2)];
   });
   if(!inside(floor,this.pan)){
    const {d,point}=nearest(floor,this.pan);
    if(d>.17)this.pan=plus(point,mul(minus(this.pan,point),.17/d));
   }
   const x0=cx+this.pan[0]*mag*2*aspect,y0=cy+this.pan[1]*mag*2;
   Object.assign(c,{left:x0-mag*aspect,right:x0+mag*aspect,top:y0+mag,bottom:y0-mag});
  }
  c.updateProjectionMatrix();c.updateMatrixWorld();
  this.shop.build(this.progress);this.shop.cut(c,indoor);
  if(this.renderedProgress!==this.progress){this.renderedProgress=this.progress;this.renderer.shadowMap.needsUpdate=true}
  // 切换剖切面时同步刷新投影，不在静止画面空转。
  const visibility=this.shop.root.children.map(v=>Number(v.visible)).join('');
  if(visibility!==this.visibility){this.renderer.shadowMap.needsUpdate=true;this.visibility=visibility}
  this.sky.intensity=indoor?2.27:1.94;this.sky.groundColor.set(this.model.config.style==='warm'?0xf0d6c5:0xe6e7f0);
  this.sun.intensity=indoor?.95:1.37;
  this.renderer.render(this.scene,c);this.afterPaint?.();
 }
 zoomBy(k){
  const inner=this.mode==='inside',box=this.model.box;
  const maxZoom=clamp(Math.max(box.w,box.d)/6,4.5,36);
  const old=this.zoom;
  this.zoom=clamp(this.zoom*k,inner?.81:.69,inner?1.76:maxZoom);
  if(!inner)this.pan=this.pan.map(x=>clamp(x*this.zoom/old,-this.panLimit(),this.panLimit()));
  this.schedule();
 }
 panLimit(){return .17+this.zoom*.5}
 rotate(dx,dy){
  const a=this.mode==='inside';
  this.yaw-=dx;
  this.pitch=clamp(this.pitch+dy,a?-1.09:.20,a?.86:1.48);
  if(!a&&this.zoom===1)this.pan=[0,0];
  this.schedule();
 }
 walk(step,strafe=0){
  if(this.mode!=='inside')return;
  const U=[Math.sin(this.yaw),-Math.cos(this.yaw)],V=[-U[1],U[0]];
  const shift=plus(mul(U,step),mul(V,strafe));
  const move=mul(shift,1/8),model=this.model;
  const allowed=p=>inside(model.outline,p)&&nearest(model.outline,p).d>.125&&
    !this.obstacles.around({c:p,w:0,d:0}).some(r=>touches(p,r));
  let moved=false;
  for(let i=0;i<8;i++){
   let next=plus(this.eye,move);
   if(!allowed(next)){
    next=plus(this.eye,[move[0],0]);
    if(!allowed(next)||dist(next,this.eye)<.0002)next=plus(this.eye,[0,move[1]]);
    if(!allowed(next)||dist(next,this.eye)<.0002)break;
   }
   moved=true;this.eye=next;
  }
  if(!moved)this.explain(uiText.blocked);
  this.schedule();
 }
 pick(point){
  const b=this.canvas.getBoundingClientRect();
  const xy=new T.Vector2(2*(point[0]-b.left)/b.width-1,1-2*(point[1]-b.top)/b.height);
  const ray=new T.Raycaster();ray.setFromCamera(xy,this.camera);
  const hit=ray.intersectObjects(this.shop.pickables.filter(p=>p.userData.group.visible),false)[0];
  this.interaction(hit?.object.userData.row??null);
 }
 bind(){
  const el=this.canvas,ps=this.pointers;
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('pointerdown',e=>{
   if(!this.active)return;
   el.setPointerCapture(e.pointerId);ps.set(e.pointerId,[e.clientX,e.clientY]);
   this.start=[e.clientX,e.clientY];this.moved=ps.size>1;
  });
  el.addEventListener('pointermove',e=>{
   if(!this.active||!ps.has(e.pointerId))return;
   const from=ps.get(e.pointerId),p=[e.clientX,e.clientY],old=Array.from(ps.values());
   ps.set(e.pointerId,p);
   if(!this.moved&&dist(p,this.start)<4)return;
   this.moved=true;
   const w=el.clientWidth,h=el.clientHeight;
   const shift=[(p[0]-from[0])/w,(p[1]-from[1])/h];
   const pan=k=>{
    const limit=this.panLimit();
    this.pan[0]=clamp(this.pan[0]-shift[0]*k,-limit,limit);
    this.pan[1]=clamp(this.pan[1]+shift[1]*k,-limit,limit);this.schedule();
   };
   if(ps.size===2){
    this.zoomBy(Math.max(1,dist(...ps.values()))/Math.max(1,dist(...old)));
    if(this.mode==='orbit')pan(.5);
   }else if((e.shiftKey||e.buttons===2)&&this.mode==='orbit')pan(1);
   else this.rotate(shift[0]*4,shift[1]*1.8);
  });
  el.addEventListener('pointerup',e=>{
   if(!ps.has(e.pointerId))return;
   if(this.active&&!this.moved&&e.button===0&&this.camera)this.pick([e.clientX,e.clientY]);
   ps.delete(e.pointerId);
  });
  for(const type of ['lostpointercapture','pointercancel'])el.addEventListener(type,e=>ps.delete(e.pointerId));
  el.addEventListener('wheel',e=>{
   if(!this.active||e.ctrlKey)return;
   e.preventDefault();
   this.zoomBy(Math.exp(-clamp(e.deltaY,-190,190)*.0017));
  },{passive:false});
  el.addEventListener('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey)return;
   const key=e.key.toLowerCase();
   if(['arrowleft','arrowright','arrowdown','arrowup','+','-','=','w','s','a','d','0','escape'].includes(key)){
    e.preventDefault();
    if(key==='escape'){this.interaction(null);return}
    if(key==='0'){this.setMode(this.mode);return}
    if(['=','+','-'].includes(key)){this.zoomBy(key==='-'?.85:1.16);return}
    const move=(key==='arrowup'||key==='w'?1:key==='arrowdown'||key==='s'?-1:0);
    const side=(key==='arrowleft'||key==='a'?-1:key==='arrowright'||key==='d'?1:0);
    if(this.mode==='inside'){
     if(key==='a'||key==='d')this.walk(0,side*.29);
     else if(move)this.walk(move*.36);
     else this.rotate(-side*.14,0);
    }else this.rotate(-side*.14,.09*move);
   }
  });
 }
}
