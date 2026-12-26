import {uiText} from './uiText.js';
// 七款实物货架。外廓和承货面来自独立测量，单位毫米；禁止用普通柜的尺寸拉伸这些网格。
export const FIXTURES=[
 ['display',uiText.displayWall,1030,360,2660,[55,504.92,895,1315,1735]],
 ['hook',uiText.hookWall,1030,360,2660,[55,504.92]],
 ['center',uiText.center,1020,680,1420,[55,472.13,829.87,1203.01]],
 ['end',uiText.end,2400,1200,1275,[150,525,900,1275]],
 ['table',uiText.table,2406,1206,1295,[130.05,522.05,875.05,1238.05]],
 ['steps',uiText.steps,2400,1200,1250,[335,600,925,1250]],
 ['round',uiText.round,1204,1204,1017,[52,454,757,960]]
].map(([key,name,w,d,h,decks],i)=>({id:'real_'+key,key,name,w,d,h,decks,wall:i<2,fixture:true,color:'#fcfcfc',accent:'#ffffff'}));
export const fixtures=Object.fromEntries(FIXTURES.map(p=>[p.id,p]));
export const realMeshes={};
export const byKey=k=>fixtures['real_'+k];
// 原图仅按完整的毫米外廓和用途配型，缺高度或同尺寸无依据时保留图纸模型。
export function matchingModels(mark){
 if(!mark.h||mark.tiers||mark.use||mark.kind==='acrylic'||mark.kind==='end')return [];
 return FIXTURES.filter(f=>
  Math.abs(f.w-mark.w*1000)<.5&&Math.abs(f.d-mark.d*1000)<.5&&Math.abs(f.h-mark.h*1000)<.5&&
  (f.wall?'wall':f.key==='center'?'island':f.key==='round'?'round':'table')===mark.kind&&
  (!mark.mixed||f.key==='hook')&&(!mark.hint||mark.hint===f.key));
}
export const series=['real','center','end','table','steps','round','classic'];
export const fronts=['mix','display','hook'];
export const faceSpan=r=>{
 if(r.drawing==='round')return Math.PI*r.w;
 if(!r.fixture)return r.w*(r.type==='wall'?1:2);
 if(r.fixture==='real_round')return Math.PI*r.w;
 if(r.type==='wall')return 1;
 return r.fixture==='real_center'?2:r.w*2;
};
export const specFor=p=>({...p,w:p.w/1000,h:p.h/1000,d:p.d/1000,levels:p.decks.length});
