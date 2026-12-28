import {racksOf} from './rack-label.js';
import {zoomLimit} from './plan-view.js';

// 视角只在同一标签页续接一次。草稿修订号和方案编号都必须匹配，
// 不写入工程、报价或长期存储，也不复用全屏、对话框及编辑工具状态。
const key='jabbar.planner.preview';
const between=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
const pair=(v,max)=>Array.isArray(v)&&v.length===2&&v.every(n=>between(n,-max,max));
export function rememberView(snapshot,state,rack,view,chart,scale,spot){
 try{
  sessionStorage.removeItem(key);
  if(!snapshot)return;
  const {mode,zones,path,exportTag,model}=state;
  const data={snapshot,exportTag,mode,zones,path,time:Date.now(),number:rack?racksOf(model).indexOf(rack)+1:0};
  if(mode==='plan'){
   if(!scale)return;
   data.zoom=chart.zoom;data.pan=chart.pan.map(v=>v/scale);
  }else{
   if(!view?.active||view.lost||view.mode!==mode)return;
   const {zoom,yaw,pitch,pan,panAspect,eye}=view.pose();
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
  if(mode==='plan'){
   if(pair(pan,30000)&&between(zoom,1,zoomLimit(m)))return {...result,pan,zoom};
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
  return {...result,spot,pose:{mode,zoom,yaw,pitch,eye,pan:[0,0]}};
 }catch{}
}
