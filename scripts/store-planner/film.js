import {uiText,format} from './uiText.js';
import {CATS,clamp,mix,plus,minus,mul,norm,dist,perpendicular} from './plan.js';
import {text,tag,poly,rounded,drawPlan,flatBackground,routeLine} from './draw.js';
import {FONT} from './merch.js';
export const DURATION=34;
const smooth=t=>t*t*(3-2*t);
const bound=x=>clamp(x,0,1);
const zoneOrder=new WeakMap();
export function labelOrder(m){
 if(zoneOrder.has(m))return zoneOrder.get(m);
 const islands=m.units.filter(r=>r.type==='island');
 if(m.info.count>=450){
  // 用每个分区最靠近本区中心的实际货架做锚点，遮挡时再尝试其他柜位。
  const mean=new Map();
  for(const r of islands){
   if(!mean.has(r.cat))mean.set(r.cat,[0,0,0]);
   const p=mean.get(r.cat);p[0]+=r.c[0];p[1]+=r.c[1];p[2]++;
  }
  const d=r=>{
   const [x,z,n]=mean.get(r.cat);
   return (r.c[0]-x/n)**2+(r.c[1]-z/n)**2;
  };
  islands.sort((a,b)=>d(a)-d(b));
 }else islands.sort((a,b)=>b.c[1]-a.c[1]);
 const ordered=islands.concat(m.units.filter(r=>r.type!=='island'));
 zoneOrder.set(m,ordered);
 return ordered;
}
export function labelZones(g,view,m,w,h,alpha=1){
 const visited=[],tagSize=Math.max(11,Math.round(Math.min(w/54,h/30,31)));
 const padding=tagSize*.56;
 const arr=labelOrder(m);
 const seen=new Set();g.save();g.globalAlpha=alpha;
 for(const r of arr){
  if(seen.has(r.cat)||r.type==='wall'&&!view.shop.pickables.find(p=>p.userData.row===r)?.userData?.group?.visible)continue;
  const shade=r.type==='counter'?'#384860':CATS[r.cat].color;
  const txt=r.type==='counter'?uiText.checkoutZone:CATS[r.cat].name;
  const [x,y]=view.project(r.c,r.size+.03,w,h);
  g.font='700 '+tagSize+'px '+FONT;
  const L=g.measureText(txt).width+1.76*tagSize,H=tagSize*1.76;
  if(x<L*.5||x>w-L/2||y>h*.94)continue;
  let yy=y-tagSize*1.87;
  if(yy<2*tagSize||yy<.156*h&&x>.69*w)continue;
  if(visited.some(([a,b,width])=>Math.abs(a-x)<(width+L)*.5+4&&Math.abs(b-yy)<H+4))continue;
  visited.push([x,yy,L]);seen.add(r.cat);
  poly(g,[[x,y],[x,yy]],null,'#fff',tagSize*.09,false);
  tag(g,x,y,tagSize*.16,'#fff',shade,tagSize*.084);
  g.save();g.shadowColor='#061e2644';g.shadowBlur=tagSize*.55;g.shadowOffsetY=tagSize*.23;
  rounded(g,x-L/2,yy-H/2,L,H,tagSize*.32,'#102e3af2');g.restore();
  rounded(g,x-L/2+padding,yy-tagSize*.37,tagSize*.38,tagSize*.74,tagSize*.12,shade);
  text(g,txt,x+tagSize*.32,yy,tagSize,'#fff','center',700);
 }
 g.restore();
}
function caption(g,w,h,i,title,sub,fade,shop){
 g.save();g.globalAlpha=fade;
 const f=Math.max(9,h/22),x=w*.052,y=h*.865,space=h*.029;
 const shadow=g.createLinearGradient(0,.705*h,0,h);
 shadow.addColorStop(0,'rgba(5,18,28,0)');shadow.addColorStop(1,'rgba(5,18,28,.56)');
 g.fillStyle=shadow;g.fillRect(0,0,w,h);
 const radial=g.createRadialGradient(x,h*.91,0,x,h*.91,h*.51);
 radial.addColorStop(0,'rgba(5,18,28,.72)');radial.addColorStop(1,'rgba(5,18,28,0)');
 g.fillStyle=radial;g.fillRect(0,0,w,h);
 g.globalAlpha=fade;
 rounded(g,x,y-.67*f,f*.096,1.61*f,.8,'#e9b96d');
 text(g,title,x+space,y-f*.2,f,'white','left',700);
 text(g,sub,x+space,y+f*.65,f*.5,'#f4f5f3','left',500,w*.68);
 const a=w*.95;
 rounded(g,a-7.95*f,.057*h,f*7.95,f*1.08,.54*f,'#112b35d9');
 text(g,'Jabbar Sourcing   /   '+shop.area+' m²',a-f*4,.057*h+.54*f,f*.483,'#fff','center',700);
 for(let k=0;k<9;k++)rounded(g,a-6.75*f+k*.754*f,y+.37*f,f*.61,f*.083,.04*f,k<=i?'#ffc980':'#ffffff86');
 g.restore();
}
function pointMove(view,m,spot,t,early){
 const F=[Math.sin(spot.yaw),-Math.cos(spot.yaw)],V=perpendicular(F);
 const sweep=early?mul(F,Math.min(m.box.d*.44,5.35)):mul(V,.8);
 function room(q){
  const step=sweep.map(v=>v*q);
  for(let k=1;k<=36;k++){
   const a=plus(spot.p,mul(step,k/36));
   if(!m.tour.canStand?.(a)||(!early&&!m.tour.cameraSafe(a,spot.target)))return (k-1)/36;
  }
  return 1;
 }
 const from=early?0:-room(-1),end=room(1);
 const p=plus(spot.p,mul(sweep,from+(end-from)*t));
 const target=spot.target;
 const yaw=early?Math.sin(Math.PI*(t-.29))*.088:Math.atan2(target[0]-p[0],p[1]-target[1]);
 const pitch=early?-.032-.096*t:spot.pitch-.03+Math.sin(t*Math.PI)*.047;
 view.place({mode:'inside',eye:p,yaw,pitch,zoom:early?.97:1.04+t*.055,altitude:early?1.53:1.47,progress:1,pan:[0,0]});
}
export function drawFilm(canvas,view,m,sec){
 const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 const timeline=[0,3.2,8.85,12.7,16.8,21.5,24.85,28.2,31.1,DURATION];
 const time=clamp(sec,0,DURATION-.00001);
 const i=timeline.findIndex(t=>t>time)-1;
 const span=timeline[i+1]-timeline[i],local=time-timeline[i],p=bound(local/span),q=smooth(p);
 let title='',sub='';
 const orbit=(yaw,pitch,zoom=1,progress=1)=>view.place({mode:'orbit',yaw,pitch,progress,pan:[0,-.01],zoom});
 const corners=m.tour.spots;
 const names=[
  [uiText.floorPlanning,format(uiText.entranceZone,m.area)],
  [uiText.fitOut,uiText.buildSteps],
  [uiText.zoning,uiText.wallUnitsShort+': '+m.info.wall+' · '+(m.drawn||m.config.series!=='classic'?uiText.fixtureUnits:m.info.special?uiText.customUnits:uiText.gondolas)+': '+m.info.island],
  [m.tour.path.length?uiText.route:uiText.layout,m.tour.path.length?uiText.routeHint:uiText.layoutHint],
  [uiText.entryView,uiText.customerEye],
  [uiText.sections,uiText.sectionDemo],[uiText.sections,uiText.sectionDemo],[uiText.checkoutZone,uiText.exitStore],
  [uiText.proposal,format(uiText.frontageEstimate,m.info.length)]
 ];
 [title,sub]=names[i];
 flatBackground(g,w,h,true);
 if(i===0){
  const scale=.82+smooth(p)*.061;
  g.save();g.translate(w*.5,h*.45);g.scale(scale,scale);g.translate(-w*.5,-h*.5);
  drawPlan(g,m,w,h,{route:false,dark:true,technical:true});g.restore();
 }else{
  if(i===1){
   orbit(-.27+.73*q,1.48-.89*q,.94+.046*q,smooth(bound((p-.03)/.88)));
   title=p<.36?uiText.wallsPhase:p<.59?uiText.shelvesPhase:uiText.productsPhase;
  }else if(i===2){
   orbit(.46-.26*q,.59+.21*q,1.02);
  }else if(i===3){
   orbit(.2*(1-smooth(bound(p/.32))),.8+.766*smooth(bound(p/.32)),1.02-.075*p);
  }else if(i===8||!corners.length){
   orbit(-.56+.258*p,.669+.10*p,.953);
   if(!corners.length){title=uiText.fullView;sub=uiText.checkEntry}
  }else{
   const stations=corners.filter(a=>a.key>=0);
   const a=stations.find(x=>x.key===3)||stations[0];
   const b=stations.find(x=>x.key===0&&x!==a)||stations.find(x=>x!==a)||a;
   const station=[corners[0],a,b,corners.find(x=>x.key===-1)||stations.at(-1)][i-4]||corners[0];
   pointMove(view,m,station,p*.78+q*.22,i===4||station===corners[0]);
   if(i!==4){title=station.name;sub=station.key===-1?uiText.checkoutEntry:uiText.closeUp}
  }
  g.drawImage(view.canvas,0,0,w,h);
  if(i===2)labelZones(g,view,m,w,h,Math.min(bound(local/.41),bound((span-local)/.36)));
  if(i===3){
   routeLine(g,m.tour.path.map(pt=>view.project(pt,.13,w,h)),Math.min(w/m.box.w,h/m.box.d),smooth(bound((p-.22)/.7)),true);
  }
 }
 const fade=Math.min(bound(local/.325),bound((span-local)/.26));
 caption(g,w,h,i,title,sub,fade,m);
 if(i!==2&&i!==3&&i!==8){
  const a=Math.max(1-bound(local/.265),1-bound((span-local)/.18));
  if(a>0){g.fillStyle='rgba(12,26,35,'+a*.59+')';g.fillRect(0,0,w,h)}
 }
 return {i,title,p};
}
