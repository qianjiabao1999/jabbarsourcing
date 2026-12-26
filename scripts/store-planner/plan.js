import {MAX_AREA,MAX_RACKS} from './limits.js';
import {nearby} from './nearby.js';
import {uiText,format} from './uiText.js';
import {routeMap} from './route.js';
import {suggest} from './fit-space.js';
// 单位：平面校准使用图像像素，排架、平面预览和 3D 使用同一套米制坐标。
import {byKey,fixtures,specFor,faceSpan,series,fronts} from './fixtures.js';
import {drawnLayout,reviewDrawing,isRound,isTable} from './drawn-layout.js';
import {classify} from './feature.js';
import {rackDef} from './models.js';
export const CATS=[
  {name:uiText.kitchen,title:'KITCHEN',color:'#218078',code:'01'},
  {name:uiText.homeware,title:'HOME',color:'#c57947',code:'02'},
  {name:uiText.care,title:'CARE',color:'#477aa1',code:'03'},
  {name:uiText.beauty,title:'BEAUTY',color:'#b96478',code:'04'},
  {name:uiText.stationery,title:'STATIONERY',color:'#3568a1',code:'05'},
  {name:uiText.toys,title:'PLAY',color:'#8074a8',code:'06'},
  {name:uiText.unassigned,title:'—',color:'#66767d',code:'—'}
];
export const THEMES=[
  {name:uiText.variety,categories:[0,2,1,3,4,5]},
  {name:uiText.homeCategory,categories:[0,1,2,1,0,1]},
  {name:uiText.careCategory,categories:[3,2,3,3,2,3]},
  {name:uiText.stationery,categories:[4,4,4,4,4,4]},
  {name:uiText.toys,categories:[5,5,5,5,5,5]}
];
export const SAMPLES=[
 {name:uiText.departmentStore,area:120,theme:0,outline:[[0,0],[12,0],[12,10],[0,10]],blocks:[[3.22,4.22,3.66,4.66],[8.34,4.22,8.78,4.66]],door:{edge:2,t:0.50}},
 {name:uiText.supermarket,area:360,theme:0,outline:[[0,0],[20,0],[20,18],[0,18]],blocks:[[5.7,5.6,6.16,6.06],[13.84,5.6,14.3,6.06],[5.7,11.94,6.16,12.4],[13.84,11.94,14.30,12.4]],door:{edge:2,t:.5}},
 {name:uiText.cornerShop,area:88,theme:1,outline:[[0,0],[7,0],[7,3],[11,3],[11,9.0909090909],[0,9.0909090909]],blocks:[[2.1,4.15,2.5,4.55]],door:{edge:4,t:0.52}},
 {name:uiText.smallShop,area:54,theme:2,outline:[[0,0],[5.4,0],[5.4,10],[0,10]],blocks:[],door:{edge:2,t:0.46}}
];
export const plus=([x,z],[a,b])=>[x+a,z+b],minus=([x,z],[a,b])=>[x-a,z-b];
export const mul=([x,z],f)=>[x*f,z*f], dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
export const mix=(p,q,k)=>plus(p,mul(minus(q,p),k));
export const dot=([x,z],[a,b])=>x*a+z*b;
export const perpendicular=([x,z])=>[-z,x], norm=v=>mul(v,1/(Math.hypot(...v)||1));
export const clamp=(x,a,b)=>Math.min(Math.max(x,a),b);
export const edges=P=>P.map((p,i)=>[p,P[(i+1)%P.length]]);
export const signed=P=>edges(P).reduce((s,[[x,z],[a,b]])=>s+x*b-a*z,0)*.5;
export function bounds(P){
 let xs=P.map(p=>p[0]),zs=P.map(p=>p[1]);
 const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,d=Math.max(...zs)-z;
 return {x,z,w,d,c:[x+w/2,z+d/2]};
}
export function project(p,a,b){
 const v=minus(b,a),t=clamp(dot(minus(p,a),v)/(dot(v,v)||1),0,1);
 const point=mix(a,b,t);
 return {point,t,d:dist(point,p)};
}
export function nearest(P,p){
 return edges(P).map(([a,b],edge)=>({...project(p,a,b),edge})).sort((a,b)=>a.d-b.d)[0];
}
const turn=(a,b,c)=>dot(perpendicular(minus(b,a)),minus(c,a));
export function intersects(a,b,c,d,touch=true){
 const n=turn(a,b,c),m=turn(a,b,d),u=turn(c,d,a),v=turn(c,d,b);
 if(n*m<0&&u*v<0)return true;
 if(!touch)return false;
 return Math.min(project(c,a,b).d,project(d,a,b).d,project(a,c,d).d,project(b,c,d).d)<1e-7;
}
export function inside(P,p){
 let on=false;
 for(const [[x,z],[a,b]] of edges(P))if((z>p[1])!==(b>p[1])&&p[0]<(a-x)*(p[1]-z)/(b-z)+x)on=!on;
 return on;
}
export function validate(P){
 if(!Array.isArray(P)||P.length<3)return uiText.minCorners;
 if(P.length>64||P.some(p=>p.length!==2||!p.every(Number.isFinite)))return uiText.outlineLimit;
 const es=edges(P);
 for(let i=0;i<es.length;i++){
  const [a,b]=es[i];
  if(dist(a,b)<0.001)return uiText.closeCorners;
  const c=es[(i+1)%es.length][1];
  if(project(c,a,b).d<1e-7||project(a,b,c).d<1e-7)return uiText.overlapWalls;
  for(let j=i+2;j<es.length;j++)if(!(i===0&&j===es.length-1)&&intersects(a,b,...es[j]))return uiText.crossingWalls;
 }
 const {w,d}=bounds(P);
 if(w<.01||d<.01||Math.abs(signed(P))<w*d*.08)return uiText.fullArea;
 return '';
}
export function defaultDoor(P){
 const {x,z,w,d}=bounds(P);
 return edges(P).map(([a,b],edge)=>{
  const mid=mix(a,b,.5),length=dist(a,b);
  return {edge,t:.5,score:(mid[1]-z)/d+.4*length/Math.max(w,d)-.45*Math.abs(mid[0]-x-w/2)/w};
 }).sort((a,b)=>b.score-a.score)[0];
}
export function quad(c,U,w,d){
 const V=perpendicular(U);
 return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>plus(c,plus(mul(U,a*w/2),mul(V,b*d/2))));
}
// 旧方案以两个对角点记录轴向障碍；斜墙则记录按顺序排列的四个角。
export function rectOf(coords){
 if(coords.length===8){
  const a=coords.slice(0,2),b=coords.slice(2,4),c=coords.slice(4,6),d=coords.slice(6);
  return {c:mix(a,c,.5),U:norm(minus(b,a)),w:dist(a,b),d:dist(a,d)};
 }
 const [x,z,r,s]=coords;
 return {c:[(x+r)/2,(z+s)/2],U:[1,0],w:Math.abs(r-x),d:Math.abs(s-z)};
}
export const footprint=r=>quad(r.c,r.U,r.w,r.d);
const local=(p,r)=>{const a=minus(p,r.c);return [dot(a,r.U),dot(a,perpendicular(r.U))]};
export const touches=(p,r)=>{const [x,z]=local(p,r);return Math.abs(x)<=r.w*.5&&Math.abs(z)<=r.d*.5;};
export function overlap(a,b,space=0){
 const v=minus(a.c,b.c);
 if(Math.abs(v[0])>a.w+a.d+b.w+b.d+space||Math.abs(v[1])>a.w+a.d+b.w+b.d+space)return false;
 const radius=(r,u)=>.5*(r.w*Math.abs(dot(u,r.U))+r.d*Math.abs(dot(u,perpendicular(r.U))));
 for(const u of [a.U,perpendicular(a.U),b.U,perpendicular(b.U)]){
  if(Math.abs(dot(v,u))>=radius(a,u)+radius(b,u)+space-1e-6)return false;
 }
 return true;
}
export function fits(P,r,space=0){
 const corners=quad(r.c,r.U,r.w+space*2,r.d+space*2);
 if(corners.some(p=>!inside(P,p)))return false;
 // 只检查四个角会漏掉穿入凹角的货架。
 return !edges(P).some(([a,b])=>edges(corners).some(([c,d])=>intersects(a,b,c,d,false)));
}
// 楼梯口是室内的到达线，不切开外墙。其坐标与轮廓使用同一个图纸坐标系。
export function openingLine(P,d){
 return d.landing?[d.landing.slice(0,2),d.landing.slice(2)]:edges(P)[d.edge];
}
export function dimensions(P,door,area){
 const scale=Math.sqrt(area/Math.abs(signed(P))),[a,b]=openingLine(P,door);
 const U=mul(norm(minus(a,b)),Math.sign(signed(P))),V=perpendicular(U);
 const anchor=mix(a,b,door.t);
 const toLocal=p=>mul([dot(minus(p,anchor),U),dot(minus(p,anchor),V)],scale);
 const toScreen=([x,z])=>plus(anchor,plus(mul(U,x/scale),mul(V,z/scale)));
 const outline=P.map(toLocal),box=bounds(outline);
 return {scale,U,V,toLocal,toScreen,outline,box};
}
export function doorInfo(P,door,area){
 const [a,b]=openingLine(P,door),L=dist(a,b),scale=Math.sqrt(area/Math.abs(signed(P)));
 const length=L*scale;
 const width=door.fixed??(door.ratio?length*door.ratio:Math.min(1.9,Math.max(1.25,Math.sqrt(area)*.18),length*.88));
 const fraction=Math.min(.5,width/(2*length));
 const t=clamp(door.t,fraction,1-fraction);
 return {edge:door.edge,t,fraction,width,ratio:door.ratio,fixed:door.fixed,...(door.landing?{landing:door.landing}:{}),...(door.glazed===true?{glazed:true}:{})};
}
// 增删同一直墙上的标记时保留门的图纸中心和实际跨度，而非沿用分段前的比例。
export function remapDoors(P,next,door,area){
 const map=d=>{
  if(d.landing)return {...d};
  const [a,b]=edges(P)[d.edge],v=doorInfo(P,d,area),anchor=mix(a,b,v.t);
  const {edge,t}=nearest(next,anchor),length=dist(...edges(next)[edge]);
  const ratio=d.ratio!=null?d.ratio*dist(a,b)/length:undefined;
  return {...d,edge,t,ratio:ratio==null?undefined:Math.min(1,ratio)};
 };
 return {...map(door),extra:(door.extra||[]).map(map)};
}
// 编辑时保留可拖动控制点；确认排布时同一直线只算一堵墙。
export function mergeStraight(plan,area){
 const P=plan.outline;
 const outline=P.filter((p,i)=>project(p,P[(i+P.length-1)%P.length],P[(i+1)%P.length]).d>1e-7);
 if(outline.length===P.length||validate(outline))return plan;
 return {...plan,outline,door:remapDoors(P,outline,plan.door,area),windows:plan.windows?.map(d=>remapDoors(P,outline,d,area))};
}
function metricBlock(b,model){
 const r=rectOf(b);
 const c=model.toLocal(r.c),w=r.w*model.scale,d=r.d*model.scale,U=[dot(r.U,model.U),dot(r.U,model.V)];
 return {c,w,d,U,type:b.length===8?'partition':Math.max(w,d)<=.95?'column':Math.min(w,d)<.28?'partition':'zone'};
}
export const CONFIG={area:120,theme:0,spacing:1.2,style:'modern',direction:'along',walls:true,cash:true,exhibits:false,series:'classic',fronts:'mix'};
export const areaRoles=['leftZone','rightZone','lowerFloor','upperFloor'];
export const areaLabel=(cad,i=cad.active,role=cad.parts[i].role)=>[format(uiText.cadSection,i+1,cad.parts.length),uiText[role]].filter(Boolean).join(' · ');
export const referenceLabel=cad=>cad.references?.length?format(uiText.sheetArea,cad.references.join(' / ')):'';
// 与不可变的原测量数据比较，不能从总面积推断是否仍是原图。忽略保存时补齐的空数组。
export const outlineKey=P=>JSON.stringify(P.map(p=>p.map(n=>Math.round(n*1e6))));
function featuresKey(plan){
 const keys=d=>[d.edge,d.t,d.fixed,d.ratio,d.glazed===true,d.landing];
 return JSON.stringify([plan.blocks,keys(plan.door),(plan.door.extra||[]).map(keys),
  (plan.windows||[]).map(d=>[...keys(d),d.sill])]);
}
export function site(plan,options){
 const shape=validate(plan.outline);
 if(shape)throw Error(shape);
 const area=Number(options.area);
 if(!Number.isFinite(area)||area<8||area>MAX_AREA)throw Error(uiText.areaRange);
 if(!plan.door||!Number.isInteger(plan.door.edge)||(!plan.outline[plan.door.edge]&&!(plan.door.edge===-1&&plan.door.landing))||!Number.isFinite(plan.door.t))throw Error(uiText.entranceWall);
 const door=doorInfo(plan.outline,plan.door,area);
 if(!Number.isFinite(door.width))throw Error(uiText.doorRange);
 const m=dimensions(plan.outline,door,area);
 if(Math.min(m.box.w,m.box.d)<1.8||Math.max(m.box.w,m.box.d)>Math.max(110,Math.sqrt(area)*2.5)+1e-6)throw Error(uiText.narrowShop);
 if(door.width<.65)throw Error(uiText.shortWall);
 const blocks=plan.blocks.map(b=>metricBlock(b,m));
 if(blocks.some(r=>r.w<.015||r.d<.015||!fits(m.outline,r,-.003)))throw Error(uiText.outside);
 const extra=(plan.door.extra||[]).map(d=>doorInfo(plan.outline,d,area));
 const openings=[door,...extra].map(d=>{
  const [a,b]=d.landing?openingLine(plan.outline,d).map(m.toLocal):edges(m.outline)[d.edge],U=mul(norm(minus(b,a)),Math.sign(signed(m.outline)));
  if(!Number.isFinite(d.width)||d.width<.65||d.width>110||d.width>dist(a,b)+1e-6)throw Error(uiText.doorRange);
  const center=mix(a,b,d.t);
  const pad={c:plus(center,mul(perpendicular(U),.72)),w:d.width,d:1.44,U,type:'entry'};
  if(d.landing&&!fits(m.outline,pad))throw Error(uiText.entranceWall);
  const part=plan.cad?.parts[plan.cad.active];
  const swing=!d.landing&&d===door&&part?.swing&&d.edge===part.door.edge&&Math.abs(d.t-part.door.t)<.001?
   {c:plus(center,mul(perpendicular(U),part.swing/2)),w:d.width,d:part.swing,U}:null;
  if(swing&&swing.d>pad.d){pad.d=swing.d;pad.c=swing.c}
  const marks=plan.blocks.filter((_,i)=>overlap(blocks[i],pad,.025));
  if(marks.length)throw Object.assign(Error(uiText.obstruction),{
   blocked:{marks,entry:footprint(pad).map(m.toScreen)}
  });
  return {...d,center,pad,swing};
 });
 for(const [i,d] of openings.entries())for(const q of openings.slice(i+1)){
  if(q.edge===d.edge&&dist(q.center,d.center)<(d.width+q.width)/2)throw Error(uiText.doorOverlap);
 }
 door.extra=extra;
 const windows=(plan.windows||[]).map(d=>{
  const edge=edges(m.outline)[d.edge];
  if(!edge||d.sill!==undefined&&d.sill!==0&&(!Number.isFinite(d.sill)||d.sill<.1||d.sill>3))throw Error(uiText.sillRange);
  const [a,b]=edge,U=mul(norm(minus(b,a)),Math.sign(signed(m.outline)));
  const info=doorInfo(plan.outline,d,area);
  const center=mix(a,b,info.t),width=Math.min(info.width,dist(a,b));
  const pad={c:plus(center,mul(perpendicular(U),.25)),w:width,d:.5,U};
  return {edge:d.edge,center,pad,width,sill:d.sill};
 });
 // 保持旧工程可打开修正。用按实际宽度裁到墙内后的区间判断，
 // 两个洞口仅共享端点时不算重叠。
 const glazing=windowClash(plan,openings,area);
 return {...m,door,blocks,area,openings,windows,glazing,apron:openings[0].pad};
}
function windowClash(plan,openings,area){
 for(const [i,glass] of (plan.windows||[]).entries()){
  const {edge,t,fraction}=doorInfo(plan.outline,glass,area);
  const lo=t-fraction,hi=t+fraction;
  for(const [index,d] of openings.entries()){
   if(d.edge!==edge)continue;
   const a=Math.max(lo,d.t-d.fraction),b=Math.min(hi,d.t+d.fraction);
   if(b-a<1e-7)continue;
   const pieces=[[lo,a],[b,hi]].filter(([x,y])=>y-x>1e-7)
    .map(([x,y])=>({edge,t:(x+y)/2,ratio:y-x,sill:glass.sill}));
   return {i,index,pieces,edge,a,b};
  }
 }
 return null;
}
// 旧版门窗只记位置和宽度，不改变历史排架；新窗默认留空，实测窗台以下可以摆放。
export function coversWindow(m,r,height=r.size){
 return m.windows?.some(d=>d.sill!==undefined&&height>d.sill+1e-6&&placementOverlap(d.pad,r,.02));
}
// 只量相向、正面有重叠且中间没有第三组设施的架面；不把转角或并排接缝当过道。
export function facingGap(groups,blocks,P,focus=null){
 let best=null;
 const faces=[];
 for(const rack of groups){
  if(rack.type==='counter'||isRound(rack))continue;
  const {U,c,w,d,type,fixture}=rack,V=perpendicular(U);
  const add=(axis,size,depth)=>faces.push({rack,axis,c:plus(c,mul(axis,depth/2)),size,i:faces.length});
  add(V,w,d);
  if(type!=='wall'){
   add(mul(V,-1),w,d);
   if(isTable(rack)||fixture&&fixture!=='real_center'){add(U,d,w);add(mul(U,-1),d,w)}
  }
 }
 const occupied=nearby(groups.concat(blocks)),index=nearby(faces,r=>r.size/2);
 for(let i=0;i<faces.length;i++){
  const {rack:a,axis,c,size}=faces[i],along=perpendicular(axis);
  if(focus&&a!==focus)continue;
  // 已知最短距离后，更远的两块架面无需再比较。同距离仍沿用原柜号顺序。
  const local=best?index.around(faces[i],best.d):faces;
  if(best&&local!==faces)local.sort((a,b)=>a.i-b.i);
  for(const b of local){
   if(!focus&&b.i<=i)continue;
   if(a===b.rack||dot(axis,b.axis)>-.9999999)continue;
   const diff=minus(b.c,c),d=dot(diff,axis);
   if(d<.001||d>=(best?.d??Infinity)-1e-6)continue;
   const t=dot(diff,along),l=Math.max(-size/2,t-b.size/2),r=Math.min(size/2,t+b.size/2);
   if(r-l<.08)continue;
   for(const f of [.5,.2,.8]){
    const p=plus(c,mul(along,l+(r-l)*f)),point=plus(p,mul(axis,d));
    const ray={c:mix(p,point,.5),U:axis,w:d-.0005,d:.015};
    if(occupied.around(ray).some(s=>s!==a&&s!==b.rack&&overlap(ray,s))||!fits(P,ray))continue;
    best={p,point,d,rack:a.id,opposite:b.rack.id};break;
   }
  }
 }
 return best;
}
// 圆架没有四个平直的正面。圆对圆取圆心连线，圆对矩形取局部坐标投影；
// 此读数独立于相对架面间距，不把斜角最近点当作整条过道。
function rim(a,b,buffer){
 const circular=isRound(b),radius=a.w/2,other=circular?b.w/2:0;
 const [x,y]=local(a.c,b);
 const target=circular?b.c:plus(b.c,plus(mul(b.U,clamp(x,-b.w/2,b.w/2)),mul(perpendicular(b.U),clamp(y,-b.d/2,b.d/2))));
 const gap=dist(target,a.c)-radius-other;
 if(buffer!==undefined)return gap<buffer-1e-6;
 const axis=norm(minus(target,a.c));
 return {rack:a.id,opposite:b.id,p:plus(a.c,mul(axis,radius)),point:minus(target,mul(axis,other)),d:Math.max(0,gap)};
}
// 保持旧版自动排布的预留范围与存档可复算；手调与恢复按实际圆周验碰撞。
export function placementOverlap(a,b,space=0){
 if(isRound(a))return rim(a,b,space);
 if(isRound(b))return rim(b,a,space);
 return overlap(a,b,space);
}
export function roundGap(groups,focus=null){
 let best=null;
 const index=nearby(groups),order=new Map(groups.map((r,i)=>[r,i]));
 for(const a of groups){
  if(!isRound(a))continue;
  const local=best?index.around(a,best.d):groups;
  if(best&&local!==groups)local.sort((a,b)=>order.get(a)-order.get(b));
  for(const b of local){
   if(a===b||b.type==='counter'||focus&&a!==focus&&b!==focus)continue;
   if(best&&dist(a.c,b.c)>a.w/2+best.d+Math.hypot(b.w,b.d)/2)continue;
   const gap=rim(a,b);
   if(!best||gap.d<best.d-1e-7)best=gap;
  }
 }
 return best;
}
// 收银区与过道是两种不同的距离。矩形按角点到对边、圆架按真实半径计算。
export const checkoutReserve=.84;
export function checkoutGap(units,focus=null){
 let best=null;
 for(const counter of units){
 if(counter.type!=='counter')continue;
 const B=footprint(counter);
 for(const rack of focus?[focus]:units){
  if(rack.type==='counter'||best&&!placementOverlap(rack,counter,best.d))continue;
  if(isRound(rack)){
   const hit=rim(rack,counter);
   if(!best||hit.d<best.d)best=hit;
   continue;
  }
  const A=footprint(rack);
  for(const [corners,other] of [[A,B],[B,A]])for(const p of corners){
   const {d,point}=nearest(other,p);
   if(!best||d<best.d)best={d,p,point,rack:rack.id,opposite:counter.id};
  }
 }
 }
 return best;
}
export function layout(plan,opts={}){
 const o={...CONFIG,...opts};
 const m=site(plan,o),{outline:P,box,door,blocks}=m;
 if(plan.areaOnly&&!plan.cad)m.assumedRoom=true;
 if(m.assumedRoom&&plan.room)m.customRoom=true;
 if(plan.cad){
  const current=plan.cad.parts[plan.cad.active];
  m.roomHeight=plan.cad.clearHeight??current.height;
  m.heightConfirmed=!!plan.cad.clearHeight;
  m.entryConfirmed=!!door.fixed&&plan.cad.entryWidth===door.fixed;
  m.part=plan.cad.active+1;m.parts=plan.cad.parts.length;
  m.excludedCount=plan.cad.excluded?.length||0;
  if(plan.cad.original)m.unconfirmed=plan.cad.include?
   (plan.cad.selected?(current.candidates?.length||0)-plan.cad.selected.length:0):current.candidates?.length||0;
  m.role=plan.role??current.role;m.paperArea=current.area;m.sales=plan.sales;
   m.boundary=outlineKey(plan.outline);
   m.outlineChanged=m.boundary!==outlineKey(current.outline);
   m.siteChanged=m.outlineChanged||featuresKey(plan)!==featuresKey(current);
   const {w,d}=bounds(plan.outline);
   m.extent=[w*m.scale,d*m.scale];
  if(m.sales>o.area)throw Error(uiText.salesInvalid);
 }
 const modern=!!o.strategy&&!plan.cad?.original;
 const experience=o.strategy==='experience';
 const gap=clamp(o.spacing,.88,1.8),middle=Math.max(experience&&modern?2.1:1.58,gap*1.29,door.width*.9);
 const units=[],notes=[];
 const theme=THEMES[o.theme]||THEMES[0],cat=n=>theme.categories[Math.abs(n)%theme.categories.length];
 const clear=(s,buffer=.15)=>blocks.every(b=>!overlap(s,b,buffer))&&m.openings.every(d=>!overlap(s,d.pad,.08));
 const registered=(r,i)=>{r.id=r.type+'-'+i;units.push(r)};
 if(!series.includes(o.series)||!fronts.includes(o.fronts))throw Error(uiText.invalidSeries);
 if(plan.cad?.original){
  const result={...m,...drawnLayout(plan.cad,m,cat),config:{...o,series:'classic'},middle,layoutNotes:[],removed:[]};
  // 内部背靠背单面柜离外墙很远。仅当反面可进入、当前面不可进入时翻转陈列面。
  const reachable=routeMap(result,true);
  for(const r of result.units){
   if(r.type!=='wall'||reachable(r))continue;
   const U=mul(r.U,-1);
   if(reachable({...r,U})){r.U=U;r.angle=Math.atan2(U[1],U[0])}
  }
  // 只从本次校准过的图纸重建基准，不接受存档自报的豁免范围。
  result.paperUnits=new Map(result.units.map(r=>[r.id,{...r,c:[...r.c],U:[...r.U]}]));
  return summarize(result);
 }
 const real=o.series!=='classic',mixed=o.series==='real';
 const wallSpec=real?specFor(byKey('display')):rackDef(o.custom,'wall');
 const isleSpec=real?specFor(byKey(mixed?'center':o.series)):rackDef(o.custom,'island');
 const W=isleSpec.w,wallDepth=wallSpec.d,D=isleSpec.d;
 // 先放接待台，入口所在整段墙不排靠墙货架。
 let counter;
 if(o.cash){
  search:for(const w of [1.84,1.38,1.08]){
   for(const side of [1,-1])for(const dx of [.92,.36,1.36,1.92,.14]){
    const c=[side*(door.width/2+dx+w/2),-1.18];
    const r={type:'counter',c,w,d:.69,U:[1,0]};
    if(fits(P,r,.14)&&clear(r,.17)&&!coversWindow(m,r,1)){
     counter=r;registered(r,0);break search;
    }
   }
  }
  if(!counter)notes.push(uiText.noCash);
 }
 // 随面积在入口两侧布置收银区；无可用位置时不挤占主路、玻璃或第二入口。
 const tills=units.slice();
 if(modern&&counter&&m.area>=900){
  const target=Math.min(12,Math.max(2,Math.ceil(m.area/1250)));
  for(let i=0;i<16&&tills.length<target;i++)for(const side of [-1,1]){
   if(tills.length>=target)break;
   const c=[side*(door.width/2+.92+counter.w/2+i*(counter.w+Math.max(1.25,gap))),-1.18];
   const r={type:'counter',c,w:counter.w,d:counter.d,U:[1,0]};
   if(!fits(P,r,.14)||!clear(r,.17)||coversWindow(m,r,1)||tills.some(t=>overlap(r,t,Math.max(1.2,gap))))continue;
   registered(r,tills.length);tills.push(r);
  }
 }
 const collidesFront=r=>tills.some(t=>overlap(r,t,checkoutReserve));
 if(o.walls){
  const W=wallSpec.w;
  edges(P).forEach(([a,b],i)=>{
   if(i===door.edge)return;
   const U=mul(norm(minus(b,a)),Math.sign(signed(P))),V=perpendicular(U);
   const L=dist(a,b),n=Math.floor((L-.20)/W);
   for(let j=0;j<n;j++){
    const c=plus(mix(a,b,((L-W*n)/2+(j+.5)*W)/L),mul(V,wallDepth*.5+.048));
    const r={type:'wall',U,c,w:W,d:wallDepth,cat:cat(i*2+Math.floor(j/3)),edge:i};
    if(!fits(P,r,.025)||!clear(r,.1)||collidesFront(r)||coversWindow(m,r,wallSpec.h))continue;
    if(units.some(t=>t.edge!==i&&overlap(t,r,.09)))continue;
    if(real)r.fixture=(o.fronts==='hook'||o.fronts==='mix'&&(j+2*i)%4===1)?'real_hook':'real_display';
    registered(r,i+'-'+j);
   }
  });
 }
 const front=box.z+box.d,back=box.z,left=box.x,right=box.x+box.w;
 const keepMain={c:[0,(front+back)*.5],w:middle,d:box.d,U:[1,0]};
 const across=o.direction==='across';
 const main=box.w>=5.7||Math.abs(box.c[0])<box.w*.32;
 const backStart=back+(o.walls?wallDepth+.055:0)+gap+.04;
 const frontEnd=front-(box.d>=6.8?2.38:1.55);
 const aisleZ=(backStart+frontEnd)*.5+.04;
 const orient=across?[1,0]:[0,1],pitch=D+gap+.035;
 // 新方案按连续排长留出横穿通道。原图柜位和已保存的旧方案不重排。
 const breaks=[];
 function segment(lo,hi){
  const n=Math.ceil((hi-lo)/(modern&&experience?9:12));
  for(let j=1;j<n;j++)breaks.push(lo+j*(hi-lo)/n);
 }
 if(o.flow){
  if(across){segment(left,-middle/2);segment(middle/2,right)}
  else segment(backStart,frontEnd);
 }
 function crosses(r){
  const axis=across?0:1,u=Math.abs(r.U[axis]),v=Math.abs(r.U[1-axis]);
  return breaks.some(at=>Math.abs(at-r.c[axis])<(r.w*u+r.d*v+Math.max(1.4,gap))/2);
 }
 // 每条连续的中岛按自建模型宽度分节，按节避开柱、转角和收银台。
 const solid=units.slice(),wallIndex=nearby(solid),rows=nearby();
 function accepts(r){
  if(breaks.length&&crosses(r))return false;
  if(!fits(P,r,Math.min(gap,.98))||!clear(r,.21)||collidesFront(r))return false;
  if(main&&overlap(keepMain,r))return false;
  if(wallIndex.around(r,gap).some(s=>s.type!=='counter'&&overlap(r,s,gap)))return false;
  return !rows.around(r,gap).some(q=>q.lane!==r.lane&&overlap(r,q,gap));
 }
 const candidates=[];
 function include(r){candidates.push(r);rows.add(r)}
 if(mixed){
  // 先给不同尺寸的陈列台分配独立位置，再用标准中柜补齐，两者都按真实占地与净距排布。
  const order=[['table',1,0],['round',-1,0],['end',1,1],['steps',-1,1]];
  for(const [i,[key,side,rear]] of order.entries()){
   const f=specFor(byKey(key));
   const place={type:'island',fixture:f.id,w:f.w,d:f.d,lane:-1-i,cat:o.theme===0?[0,3,1,5][i]:cat(i)};
   let found=false;
   for(const lane of [orient,perpendicular(orient)]){
    const span=Math.abs(lane[0])?f.w:f.d,depth=Math.abs(lane[0])?f.d:f.w;
    const x0=middle/2+span/2+.012;
    const z0=rear?backStart+depth/2:frontEnd-depth/2;
    const reach=side>0?right:-left;
    if(x0+span/2>reach||frontEnd-backStart<depth)continue;
    const dx=reach-span/2-x0,dz=frontEnd-backStart-depth;
    scan:for(let k=0;k<=Math.min(140,Math.ceil((dx+dz)/.18));k++){
     for(let j=0;j<=k;j++){
      const x=x0+j*.18,z=z0+(rear?1:-1)*(k-j)*.18;
      if(x+span/2>reach||z-depth*.5<backStart-.0001||z+depth*.5>frontEnd+.0001)continue;
      const r={...place,c:[side*x,z],U:lane};
      if(accepts(r)){include(r);found=true;break scan}
     }
    }
    if(found)break;
    // 柱边仅有几厘米的可行区间时，18 cm 网格容易因扫描偏差漏掉一整种展台。
    // 沿主通道再细查一次，仍执行同一套净距与碰撞检查，不压缩通道或货架。
    if(plan.refine&&blocks.length){
     for(let j=1;j<=Math.min(840,Math.floor(dz/.03));j++){
      if(j%6===0)continue;
      const r={...place,c:[side*x0,z0+(rear?1:-1)*j*.03],U:lane};
      if(accepts(r)){include(r);found=true;break}
     }
     if(found)break;
    }
   }
  }
 }
 // 大店分散设置主题展位。每个格子先找靠近格心的实物展架位，再由标准中柜补齐；
 // 所有位置沿用同一套真实尺寸、主路、横向通道和禁放区检查。
 if(modern&&mixed&&m.area>=450){
  const target=Math.max(6,Math.round(m.area/(experience?62:o.strategy==='capacity'?198:100)));
  const cols=Math.max(1,Math.round(Math.sqrt(target*box.w/box.d)));
  const bands=Math.ceil(target/cols);
  const cycle=['table','round','steps','end',['table','steps','round','end','steps'][o.theme]];
  const offsets=[[0,0],[.18,0],[-.18,0],[0,.18],[0,-.18],[.32,.25],[-.32,-.25],[.32,-.25],[-.32,.25]];
  for(let j=0;j<bands;j++)for(let i=0;i<cols&&candidates.length<target;i++){
   const idx=i+j*cols,spec=specFor(byKey(cycle[(i+2*j)%cycle.length]));
   search:for(const [dx,dz] of offsets)for(const U of [orient,perpendicular(orient)]){
    const c=[left+(i+.5+dx)*box.w/cols,backStart+(j+.5+dz)*(frontEnd-backStart)/bands];
    const r={c,U,w:spec.w,d:spec.d,fixture:spec.id,type:'island',lane:-5-idx,cat:cat(i+2*j)};
    if(accepts(r)){include(r);break search}
   }
  }
 }
 const lo=across?left:backStart,hi=across?right:frontEnd;
 function row(band,lane,off=0){
  const result=[];
  let from=lo+W/2+off;
  if(across)from-=W;
  for(let at=from;at<=hi-W/2+.0001;at+=W+(real&&!mixed&&o.series!=='center'?gap:0)){
   const c=across?[at,band]:[band,at];
   // 超过一定长度时断开留出横向通道。
   if(!across&&!breaks.length&&frontEnd-backStart>=5.05&&Math.abs(at-aisleZ)<(gap+W)/2)continue;
   const r={type:'island',U:orient,c,w:W,d:D,cat:0,lane};
   if(accepts(r))result.push(r);
  }
  return result;
 }
 const spec=[];
 if(across){
  const space=frontEnd-backStart,n=Math.max(0,Math.floor((space+gap+.035)/pitch));
  for(let j=0;j<n;j++)spec.push((frontEnd+backStart)/2+(j-(n-1)/2)*pitch);
 }else{
  for(const side of [-1,1]){
   const reach=side===1?right:-left;
   for(let a=middle*.5+D*.5+.015;a<reach;a+=pitch)spec.push(a*side);
  }
  if(box.w<5.95&&Math.abs(box.c[0])>.9)spec.push(box.c[0]);
 }
 spec.sort((a,b)=>a-b);
 if(mixed&&!across){
  const margin=(o.walls?wallDepth+.048:0)+gap+D/2+.018;
  for(const x of [left+margin,right-margin])if(spec.every(t=>Math.abs(x-t)>.03))spec.push(x);
 }
 spec.forEach((band,i)=>{
  let best=[];
  const shifts=[0,W*.25,W*.50,W*.75];
  const tryShift=shift=>{
   const rr=row(band,i,shift);
   if(rr.length>best.length)best=rr;
  };
  for(const shift of shifts)tryShift(shift);
  // 柱旁只排得下一节时，在原四个采样点前后各试约 3 cm。
  // 仍按整排核对主通道和前后间距，同数时保留原排法。
  if(plan.refine&&mixed&&!across&&blocks.length&&best.length===1&&hi-lo>=2*W){
   for(const shift of shifts){
    tryShift(shift+W/32);
    tryShift((shift||W)-W/32);
   }
  }
  for(const r of best){
   r.cat=modern&&mixed&&m.area>=450?
    cat(Math.floor((r.c[0]-left)*3/box.w)+3*Math.floor((r.c[1]-back)*2/box.d)):
    cat(i+(across?(r.c[0]<0?0:2):(r.c[1]<aisleZ?0:3)));
   include(r);
  }
 });
 if(!candidates.length&&box.w<6.65&&!across){
  // 窄店保留前场，尝试单排中岛及两侧通道。
  for(let z=backStart+W*.5;z<=frontEnd-W*.5;z+=W+(real&&!mixed&&o.series!=='center'?gap:0)){
   const r={type:'island',U:orient,c:[box.c[0],z],w:W,d:D,cat:cat(1),lane:0};
   if(fits(P,r,Math.min(gap,.98))&&clear(r,.22)&&!collidesFront(r)&&!solid.some(s=>s.type==='wall'&&overlap(r,s,gap)))candidates.push(r);
  }
 }
 candidates.forEach((r,i)=>{
  if(real&&!r.fixture)r.fixture=isleSpec.id;
  registered(r,i);
 });
 // 保留原有编号，避免删除一节后其他架的人工调整错位。
 const reachable=routeMap({...m,units},true);
 const removed=units.filter(r=>!reachable(r));
 if(removed.length){
  for(const r of removed)units.splice(units.indexOf(r),1);
  notes.push(format(uiText.unreachable,removed.length));
 }
 for(const r of units){
  r.angle=Math.atan2(r.U[1],r.U[0]);
  const def=r.fixture?specFor(fixtures[r.fixture]):r.type==='island'?isleSpec:r.type==='wall'?wallSpec:null;
  r.size=def?.h??1;r.levels=def?.levels??0;
 }
 if(modern&&mixed&&plan.areaOnly&&m.area>=38&&m.area<450){
  const store={...m,units,config:o};
  // 最后一轮复用手动放置的两个朝向。只接受满足目标间距、整店可达且不压主路的候选。
  for(const key of ['center','round','table','steps','end']){
   const f=specFor(byKey(key));
   if(units.some(r=>r.fixture===f.id))continue;
   for(const U of [[1,0],[0,1]]){
    const r={type:'island',id:'fill-'+key,fixture:f.id,w:f.w,d:f.d,size:f.h,levels:f.levels,
     cat:cat(units.length),U,angle:Math.atan2(U[1],U[0])};
    const place=q=>{
     if(main&&overlap(keepMain,q)||crosses(q)||overlap(m.apron,q,.06))return false;
     const list=units.concat(q);
     return list.every(routeMap({...m,units:list},true));
    };
    const c=suggest(store,r,null,place,false,true);
    if(c){units.push({...r,c});break}
   }
  }
 }
 return summarize({...m,units,config:o,middle,layoutNotes:notes,removed:removed.map(r=>r.id)});
}

// 手工和自动方案走同一条计算路径，避免明细、净距标记和报价沿用上一次结果。
export function summarize(m){
 const {units,blocks,outline:P,config:o}=m,gap=o.spacing,notes=[...m.layoutNotes];
 if(!units.some(r=>r.type==='island'))notes.push(uiText.noIsland);
 if(!units.some(x=>x.type==='wall'||x.type==='island'))notes.push(uiText.noFixtures);
 const groups=units.filter(t=>t.type!=='counter');
 if(groups.length>MAX_RACKS)throw Error(uiText.rackLimit);
 const info={
  wall:groups.filter(r=>r.type==='wall').length,island:groups.filter(r=>r.type==='island').length,cash:units.length-groups.length,
  length:+groups.reduce((s,r)=>s+faceSpan(r),0).toFixed(1),
  count:groups.length
 };
 // 两个矩形的最近角距只作复核提示，不把它冒充可通行宽度。
 let closest=null;
 for(const r of groups)for(const b of blocks){
  if(!overlap(r,b,closest?.d??gap))continue;
  if(isRound(r)){
   const hit=rim(r,b);
   if(hit.d<(closest?.d??gap))closest={...hit,obstacle:b.type};
   continue;
  }
  const A=footprint(r),B=footprint(b);
  for(const [corners,other] of [[A,B],[B,A]])for(const p of corners){
   const {d,point}=nearest(other,p);
   if(d<(closest?.d??gap))closest={d,p,point,rack:r.id,obstacle:b.type};
  }
 }
 if(closest)notes.push(format(closest.obstacle==='column'?uiText.columnDistance:uiText.blockDistance,closest.d.toFixed(2)));
 const facing=facingGap(units,blocks,P),radial=roundGap(units);
 if(radial&&radial.d<gap-1e-5)notes.unshift(format(uiText.roundTight,radial.d.toFixed(3),gap.toFixed(2)));
 if(facing&&facing.d<gap-1e-5)notes.unshift(format(uiText.tightAisle,facing.d.toFixed(3),gap.toFixed(2)));
 const checkout=checkoutGap(units);
 const cashTight=!!checkout&&checkout.d<checkoutReserve-1e-5;
 if(cashTight)notes.unshift(format(uiText.cashTight,checkout.d.toFixed(3),checkoutReserve.toFixed(2)));
 const review=m.drawn?reviewDrawing(m):null;
 if(review?.conflicts.length)notes.unshift(format(uiText.cadConflict,review.bad.size));
 if(m.loose)notes.unshift(format(uiText.cadLoose,m.loose));
 return classify({...m,review,notes,info,closest,facing,radial,checkout,cashTight});
}
