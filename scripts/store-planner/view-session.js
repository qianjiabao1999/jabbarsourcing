import {racksOf} from './rack-label.js';
import {zoomLimit} from './plan-view.js';

// 视角只在同一标签页续接一次。草稿修订号和方案编号都必须匹配，
// 不写入工程、报价或长期存储，也不复用全屏、对话框及编辑工具状态。
const key='jabbar.planner.preview';
const between=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
const pair=(v,max)=>Array.isArray(v)&&v.length===2&&v.every(n=>between(n,-max,max));
export const atSpot=(spot,eye)=>!!spot&&Math.hypot(eye[0]-spot.p[0],eye[1]-spot.p[1])<=.6;
// 存定位签名，不存旧距离。即使同一编号仍存在，测量对象或端点改变也只恢复镜头。
function measurement(model,key){
 if(!['facing','closest','checkout','radial'].includes(key))return;
 const gap=model[key];
 if(!gap||!gap.p||!gap.point)return;
 return JSON.stringify([key,gap.rack,gap.opposite,gap.obstacle,
  ...gap.p.concat(gap.point).map(x=>Math.round(x*10000))]);
}
export function rememberView(snapshot,state,rack,view,chart,scale,spot,visitRack){
 try{
  sessionStorage.removeItem(key);
  if(!snapshot)return;
  const {mode,zones,path,exportTag,model}=state;
  const data={snapshot,exportTag,mode,zones,path,time:Date.now(),number:rack?racksOf(model).indexOf(rack)+1:0};
  // 只续接尚未进入漫游的明确查柜动作；不把普通选中、测量和手动漫游解释为查柜。
  if(mode!=='inside'&&rack&&rack===visitRack&&(mode!=='plan'||!chart.mark))data.visit=true;
  if(mode==='plan'){
   if(!scale)return;
   data.zoom=chart.zoom;data.pan=chart.pan.map(v=>v/scale);
   if(chart.mark&&rack){
    data.measurement=measurement(model,chart.mark);
    data.mark=chart.mark;
   }
  }else{
   if(!view?.active||view.lost||view.mode!==mode)return;
   const {zoom,yaw,pitch,pan,panAspect,eye}=view.pose();
   // 刚移动便离页时，下一帧尚未清掉旧的高亮与柜号。
   if(mode==='inside'&&!atSpot(model.tour.spots[spot],eye)){spot=-1;data.number=0}
   Object.assign(data,{zoom,yaw,pitch},mode==='orbit'?{pan,panAspect}:{eye,spot});
  }
  sessionStorage.setItem(key,JSON.stringify(data));
 }catch{}
}

export function takeView(snapshot,state){
 try{
  const raw=sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  if(!snapshot||!raw||raw.length>1024)return;
  const v=JSON.parse(raw),m=state.model;
  if(v?.snapshot!==snapshot||v.exportTag!==state.exportTag||!between(v.time,Date.now()-1800000,Date.now()))return;
  const {mode,zoom,number,pan,yaw,pitch,eye,spot,panAspect,zones,path}=v;
  const rack=racksOf(m)[number-1]||null;
  if(!Number.isInteger(number)||number!==0&&!rack||typeof zones!=='boolean'||typeof path!=='boolean')return;
  const result={mode,rack,zones,path};
  if(v.visit===true&&rack&&mode!=='inside'&&!v.mark)result.visit=true;
  if(mode==='plan'){
   if(pair(pan,30000)&&between(zoom,1,zoomLimit(m))){
    if(rack&&v.measurement&&v.measurement===measurement(m,v.mark)&&
       [m[v.mark].rack,m[v.mark].opposite].includes(rack.id))result.mark=v.mark;
    return {...result,pan,zoom};
   }
   return;
  }
  if(!between(yaw,-1e6,1e6))return;
  if(mode==='orbit'){
   if(!between(zoom,.69,36)||!between(pitch,.2,1.48)||!pair(pan,20)||!between(panAspect,.01,100))return;
   return {...result,pose:{mode,zoom,yaw,pitch,pan,panAspect}};
  }
  if(mode!=='inside'||!between(zoom,.81,1.76)||!between(pitch,-1.09,.86)||!pair(eye,500)||
     !m.tour.spots.length||!m.tour.canStand(eye)||!Number.isInteger(spot)||spot< -1||spot>=m.tour.spots.length)return;
  const target=m.tour.spots[spot];
  if(rack&&!target?.close&&target?.unit!==rack.id)return;
  // 旧记录可能早于上一帧的高亮更新。动态近景在恢复时按柜号重算，不能用默认机位误判。
  const pose={mode,zoom,yaw,pitch,eye,pan:[0,0]};
  if(target&&!target.close&&!atSpot(target,eye))return {...result,rack:null,spot:-1,pose};
  return {...result,spot,pose};
 }catch{}
}
