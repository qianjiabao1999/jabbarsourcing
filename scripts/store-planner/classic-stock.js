import {shelfCatalog,pickSKU,pitchFor,presentation,assortment,UNASSIGNED} from './models.js';
import {dist,plus,mul,dot} from './plan.js';
import {nearby} from './nearby.js';

// 端架占地和商品必须共用相同的连续货架判断，旋转后的正交邻架不能拼接。
const neighbors=new WeakMap();
export function adjacent(model,r,s){
 let index=neighbors.get(model.units);
 if(!index){index=nearby(model.units);neighbors.set(model.units,index)}
 const c=plus(r.c,mul(r.U,r.w*s));
 return index.around({c,w:0,d:0},.002).some(a=>a!==r&&a.type===r.type&&a.cat===r.cat&&
  dot(r.U,a.U)>.9999&&dist(a.c,c)<.002);
}
export function decks(r){
 return Array.from({length:r.levels},(_,i)=>{
  const t=i/Math.max(1,r.levels-1),step=(r.size-.21)/r.levels;
  return {i,y:.17+i*step,width:r.tiers?.[i][0]??r.w*(1-.24*t),depth:r.tiers?.[i][1]??r.d*(1-.44*t),head:step-.043};
 });
}
export function bay(model,r){
 const {w}=r,endL=!adjacent(model,r,-1),endR=!adjacent(model,r,1);
 const hasEnd=!r.drawing&&model.config.style!=='warm'&&r.type!=='wall';
 const cap=Math.min(.227,w*.24);
 const offset=hasEnd?cap*(Number(endL)-Number(endR))/2:0;
 const len=w-(hasEnd?cap*(Number(endL)+Number(endR)):0);
 return {endL,endR,hasEnd,cap,offset,len};
}

// 标准柜、专柜及自建模型均在这里试摆。三维、无显卡平面模式和导出只消费试摆结果。
export function classicSlots(model,r,library){
 if(r.cat===UNASSIGNED)return {output:[],checks:[],empty:[],misses:0,ends:0};
 const {exhibit:id,size:h,w,d,cat:k,levels,type}=r,wall=type==='wall';
 const {gap,depth:rowsMax}=presentation[k],variant=assortment(r);
 const mesh=!r.drawing&&model.config.assets?.[type],output=[],empty=new Set(),checks=[];
 const add=(item,x,y,z,az,level,j=0,qty=1,rear=false)=>output.push({item,x,y,z,az,level,j,qty,rear});
 function test(level,span,depth,room,offset=variant,end=false){
  const p=pickSKU(library,k,level+offset,span,depth,room);
  const d=Math.max(0,Math.floor(depth*1000-8)),h=Math.max(0,Math.floor(room*1000-10));
  if(!checks.some(q=>q.level===level+1&&q.d===d&&q.h===h&&q.end===end&&q.ok===!!p))checks.push({level:level+1,d,h,w:Math.floor(span*1000-8),end,ok:!!p});
  return p;
 }
 function row(level,span,depth,x,y,z,angle,room,front=false){
  const p=test(level,span,depth,room,variant,front&&!id);
  if(!p){empty.add(level+1);return}
  const qty=Math.max(1,Math.min(10,Math.floor(span*1000/(p.w+gap)))),cell=span/qty;
  const cs=Math.cos(angle),sn=Math.sin(angle);
  const rows=front?1:Math.max(1,Math.min(rowsMax,Math.floor(depth/(p.d/1000+.022))));
   // 长展示台按连续色块陈列。副款必须放得进原格，不能缩放、加深层板或增加数量。
   const alternate=r.drawing==='table'&&qty>=4?library.find(q=>!q.hangOnly&&q.cat===k&&q.id!==p.id&&
    q.w<=Math.min(p.w,cell*1000-8)&&q.d<=p.d&&q.h<=room*1000-10):null;
  for(let j=0;j<qty;j++)for(let n=0;n<rows;n++){
    const item=alternate&&j>=Math.ceil(qty*.6)?alternate:p;
    const offset=(j-(qty-1)/2)*cell,forward=-item.d*.0005-.005-(item.d*.001+.014)*n;
    add(item,x+offset*cs+forward*sn,y,z-offset*sn+forward*cs,angle,level,j,qty,n>0);
  }
 }
 const step=pitchFor(r);
 if(r.drawing==='round'||r.drawing==='table'){
  for(const shelf of decks(r)){
   const {i,y,width,depth,head}=shelf;
   if(r.drawing==='round'){
    // 让包装四个角均落在圆盘内，按最内侧半径计算相邻包装间隔。
    const radius=width/2-.024;
    const p=test(i,radius*.9,radius*.63,head);
    if(!p){empty.add(i+1);continue}
    const half=p.w/2000,offset=Math.sqrt(radius*radius-half*half)-p.d/2000;
    const count=Math.min(18,Math.floor(Math.PI/Math.atan2(half+gap/2000,offset-p.d/2000)));
    for(let j=0;j<count;j++){
     const a=2*Math.PI*j/count;
     add(p,Math.sin(a)*offset,y,Math.cos(a)*offset,a,i,j,count);
    }
   }else{
    for(const s of [1,-1])row(i,width-.055,depth/2-.055,0,y,s*(depth/2-.018),s===1?0:Math.PI,head);
   }
  }
 }else if(id){
  for(const s of [1,-1]){
   const angle=s===1?0:Math.PI;
   if(id==='beauty'){
    row(0,w*.86,d*.188,0,h*.6+.001,s*d*.477,angle,.273,true);
    row(1,w*.757,d*.155,0,h*(.976/1.50)+.001,s*d*.282,angle,.251,true);
   }else{
    row(1,w*.906,d*.433,0,h*.60+.001,s*d*.478,angle,h*.195,true);
    const p=test(2,w*.237,d*.281,h*.204,0);
    if(p)for(const side of [-1,1])add(p,side*w*.219,h*(1.2395/1.50)+.0005,s*d*.178,angle,2);
    else empty.add(3);
   }
  }
 }else if(mesh){
  const tops=mesh.levels.length===levels?mesh.levels.map(z=>z*h):Array.from({length:levels},(_,i)=>.168+step*i);
  for(const s of wall?[1]:[1,-1])for(let i=0;i<levels;i++){
   const top=tops[i],head=(tops[i+1]??(h-.098))-top;
   row(i,w-.083,wall?d-.075:d/2-.049,0,top+.001,s*(d/2-.034),s===1?0:Math.PI,head-.051);
  }
 }else{
  const {endL,endR,hasEnd,cap,offset,len}=bay(model,r);
  for(const s of wall?[1]:[1,-1])for(let t=0;t<levels;t++){
   const y=.168+t*step;
   if(hasEnd&&(s===1?endR:endL))row(t,d-.086,cap-.018,s*(w/2-.006),y+.001,0,s*Math.PI/2,step-.039,true);
   row(t,len-.066,wall?d-.06:d/2-.032,offset,y,s*(d/2-.011),s===1?0:Math.PI,step-.045);
  }
 }
 const ends=checks.filter(c=>c.end&&!c.ok&&checks.some(v=>!v.end&&v.ok&&v.level===c.level)).length;
 return {output,checks,empty:[...empty],misses:empty.size,ends};
}
export function classicInventory(model){
 const catalog=shelfCatalog(model.config);
 const rows=new Map(),counts=new Map(),shortages=[],cache=new Map();
 let misses=0,ends=0;
 for(const rack of model.units){
  if(rack.type==='counter'||rack.fixture)continue;
  const {endL,endR}=bay(model,rack);
  const key=[rack.type,rack.drawing,rack.w,rack.d,rack.size,rack.levels,rack.tiers,rack.mount?.pitch,rack.exhibit,rack.cat,assortment(rack),endL,endR].join('/');
  if(!cache.has(key))cache.set(key,classicSlots(model,rack,catalog));
  const slots=cache.get(key);rows.set(rack.id,slots);
  ends+=slots.ends;
  if(slots.misses){shortages.push({rack,levels:slots.empty});misses+=slots.misses}
  for(const {item} of slots.output)counts.set(item.id,(counts.get(item.id)||0)+1);
 }
 return {rows,counts,shortages,misses,ends};
}
