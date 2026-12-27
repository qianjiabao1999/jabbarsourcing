import {isRound} from './drawn-layout.js';
import {uiText} from './uiText.js';
import {CATS,bounds,dot,edges,dist,plus,mul,minus,mix,inside,clamp,footprint,touches,doorInfo,openingLine,rectOf,signed,norm,perpendicular} from './plan.js';
import {along} from './route.js';
import {FONT,fitText} from './merch.js';
export const ink='#163834',teal='#0f766e',coral='#d86735';
export function poly(g,points,fill,stroke,width=1,close=true){
 if(!points.length)return;
 g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));if(close)g.closePath();
 if(fill){g.fillStyle=fill;g.fill()}
 if(stroke){g.lineWidth=width;g.strokeStyle=stroke;g.stroke()}
}
export function tag(g,x,y,r,color,fill='#fff',lw=1){
 g.beginPath();g.arc(x,y,r,0,Math.PI*2);
 if(fill){g.fillStyle=fill;g.fill()}
 if(color){g.strokeStyle=color;g.lineWidth=lw;g.stroke()}
}
export function rounded(g,x,y,w,h,r,c){
 g.fillStyle=c;
 g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
}
export function text(g,msg,x,y,size,fill=ink,align='center',bold=500,limit=1e5){
 g.font=bold+' '+size+'px '+FONT;g.fillStyle=fill;g.textBaseline='middle';g.textAlign=align;if(limit<1e5)fitText(g,msg,x,y,limit);else g.fillText(msg,x,y);
}
export function fitView(g,w,h){
 const dpr=Math.min(2.35,window.devicePixelRatio||1);
 const a=Math.round(w*dpr),b=Math.round(h*dpr),c=g.canvas;
 if(c.width!==a||c.height!==b){c.width=a;c.height=b}
 g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
}
export function inkPlan(g,draft,view,editing){
 const {image,outline:P,blocks,door}=draft,{to}=view;
 const factor=view.factor/(draft.paper?.scale||1);
 g.save();
 const [x,z]=to(draft.paper?.origin||[0,0]);
 g.fillStyle='#fff';g.fillRect(x,z,image.width*factor,image.height*factor);
 g.drawImage(image,x,z,image.width*factor,image.height*factor);
 const closed=P.length>=3;
 poly(g,P.map(to),closed?'#14ac9220':null,teal,editing?2.3:1.5,closed);
 if(draft.cad&&closed){
  const part=draft.cad.parts[draft.cad.active];
  const scale=Math.sqrt(Math.abs(signed(P))/(view.area||part.area));
  if(part.candidates&&(editing||draft.cad.include&&draft.cad.original)){
   g.save();
   const indices=draft.cad.selected&&new Set(draft.cad.selected);
   for(const [i,{x,y,w,d,u,v}] of part.candidates.entries()){
    const active=draft.cad.original&&draft.cad.include&&(!indices||indices.has(i));
    if(!editing&&!active)continue;
    g.setLineDash(active?[]:[4,2]);
    const col=active?'#3059b2':'#ad5c0a';
    poly(g,footprint({c:[x,y],U:[u,v],w:w*scale,d:d*scale}).map(to),col+'39',col,1.6);
   }
   g.restore();
  }
  if(draft.cad.original)for(const {kind,x,y,w,d,u,v} of part.marks){
   const color=kind==='wall'?teal:kind==='end'?coral:'#3059b2';
   if(kind==='round'){
    g.beginPath();g.arc(...to([x,y]),w*scale*view.factor/2,0,2*Math.PI);
    g.fillStyle=color+'45';g.fill();g.strokeStyle=color;g.lineWidth=1;g.stroke();
   }else poly(g,footprint({c:[x,y],U:[u,v],w:w*scale,d:d*scale}).map(to),color+'45',color,1);
  }
 }
 if(editing&&view.blocked){
  g.save();g.setLineDash([6,4]);
  poly(g,view.blocked.entry.map(to),'#f8a33226','#975000',2.5);
  g.restore();
 }
 for(const b of blocks){
  poly(g,footprint(rectOf(b)).map(to),'#c74636a8','#9d3928',1.4);
  if(editing&&view.review?.overlaps.includes(b)){
   const points=footprint(rectOf(b)).map(to);
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
   const l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t;
   g.save();g.beginPath();g.rect(l,t,w,h);g.clip();g.beginPath();g.strokeStyle='#fff5cb';g.lineWidth=2;
   for(let x=-h;x<w;x+=7){g.moveTo(l+x,t);g.lineTo(l+x+h,t+h)}
   g.stroke();g.restore();
   if(view.review.active===b)poly(g,points,null,'#8b270f',4);
  }
  if(editing&&b===view.guide)poly(g,footprint(rectOf(b)).map(to),null,'#a25000',4);
  if(editing&&view.blocked?.marks.includes(b)){
   const [xx,zz]=to(rectOf(b).c),points=footprint(rectOf(b)).map(to);
   poly(g,points,null,'#fff',7);poly(g,points,null,'#a92316',4);
   tag(g,xx,zz,13,'#a92316','#fff',2);
   if(view.mode!=='block')text(g,'!',xx,zz,18,'#a92316','center',700);
  }
  if(editing&&view.mode==='block'){
   const [xx,zz]=to(rectOf(b).c);
   tag(g,xx,zz,9,null,'#b23528');text(g,'×',xx,zz,17,'white');
  }
 }
 for(const [i,d] of (draft.windows||[]).entries()){
  if(!closed||!P[d.edge]||Math.abs(signed(P))<=.001||dist(...edges(P)[d.edge])<=.001)continue;
  const [a,b]=edges(P)[d.edge];
  const {t,fraction}=doorInfo(P,d,view.area||120);
  if(!Number.isFinite(fraction))continue;
  g.save();g.setLineDash([6,3]);
  poly(g,[t-fraction,t+fraction].map(s=>to(mix(a,b,s))),null,'#245b98',view.selected===-2-i?8:5,false);
  g.restore();
 }
 for(const opening of door?[door,...(door.extra||[])]:[]){
  if(!closed||!P[opening.edge]&&!opening.landing||Math.abs(signed(P))<=.001||dist(...openingLine(P,opening))<=.001)continue;
  const {edge,t,fraction}=doorInfo(P,opening,view.area||120);
  if(!Number.isFinite(fraction))continue;
  const [a,b]=openingLine(P,opening),c=to(mix(a,b,t));
  const span=[to(mix(a,b,t-fraction)),to(mix(a,b,t+fraction))];
  g.lineCap='round';poly(g,span,null,'white',editing?10:6,false);poly(g,span,null,coral,editing?6:4,false);
  if(opening.glazed)poly(g,span,null,'#c0f5ff',editing?3:2,false);
  if(editing&&view.clash?.edge===edge&&t+fraction>view.clash.a&&t-fraction<view.clash.b){
   poly(g,[view.clash.a,view.clash.b].map(s=>to(mix(a,b,s))),null,'#a92316',9,false);
  }
  if(editing){
   const v=mul(perpendicular(norm(minus(a,b))),Math.sign(signed(P)));
   const {clientWidth:w,clientHeight:h}=g.canvas;
   if(c[0]<0||c[1]<0||c[0]>w||c[1]>h)continue;
   // 短屏、侧墙和放大后若外侧空间不足，改在门洞内侧标注。
   const offset=Math.abs(v[0])>.6?43:22;
   let [X,Y]=plus(c,mul(v,offset));
   if(X<36||X>w-36||Y<13||Y>h-13)[X,Y]=minus(c,mul(v,offset));
   X=clamp(X,36,w-36);Y=clamp(Y,13,h-13);
   rounded(g,X-34,Y-11,68,22,5,'#b4481a');
   text(g,opening===door?uiText.entrance:uiText.exitLabel,X,Y,13,'#fff','center',700,63);
  }
 }
 if(editing&&view.mode==='edge')P.forEach((p,i)=>{const [px,py]=to(p);tag(g,px,py,5.8,teal,i===0?teal:'#fff',2)});
 if(editing&&view.box){
  tag(g,...to(view.box[0]),5,'#b33428','#fff',2);
  if(view.box.length===2)poly(g,footprint(rectOf(view.box.flat())).map(to),'#b4332829','#b43328',2);
 }
 g.restore();
}
export function routeLine(g,pts,scale,t,night=false){
 if(pts.length<2||t<=0)return;
 g.save();g.lineJoin='round';g.lineCap='round';
 const route=along(pts,t);
 const thickness=Math.max(1.9,scale*.096);
 const bright=night?'#48ede1':'#046d84';
 poly(g,route,null,night?'#2bc8de40':'#fff',thickness*2.2,false);
 poly(g,route,null,bright,thickness,false);
 for(let j=1;j<route.length;j++){
  const a=route[j-1],b=route[j],v=minus(b,a),L=dist(a,b);
  if(L<scale*.72||L<9)continue;
  for(let i=0;i<Math.max(1,Math.round(L/scale/3));i++){
   g.save();g.translate(...mix(a,b,(i+.52)/Math.max(1,Math.round(L/scale/3))));
   g.rotate(Math.atan2(v[1],v[0]));g.scale(thickness,thickness);
   poly(g,[[-1,-1.22],[1.31,0],[-1,1.22]],null,night?'#ffffff':bright,.8,false);
   g.restore();
  }
 }
 const end=route.at(-1);
 tag(g,...end,thickness*1.72,night?'#fff':'#008998','#ffb044',1.5);
 g.restore();
}
export function planProjection(m){
 // 入口是漫游的原点，不应把查看平面图的方向也转到门口。
 // 原图坐标轴只用于显示；点选、拖动、标记和导出共用这对正逆变换。
 const A=m.drawn?m.U:[1,0],B=perpendicular(A);
 const turn=Math.atan2(A[1],A[0]);
 const paper=([x,y])=>[x*A[0]+y*B[0],x*A[1]+y*B[1]];
 const vector=v=>[dot(v,A),dot(v,B)];
 const b=m.drawn?bounds(m.outline.map(paper)):m.box;
 return {A,B,turn,paper,vector,b};
}
export function planFrame(m,w,h,options={}){
 const {technical=false,compact=false}=options,projection=planProjection(m),{b}=projection;
 const font=Math.max(11,Math.min(w*.026,h*.034,compact?17:26)),pad=options.thumbnail?6:font*(technical?2.2:2.9);
 return {...projection,font,pad,scale:Math.max(.1,Math.min((w-pad*2)/b.w,(h-pad*2)/b.d))};
}
export function drawPlan(g,m,w,h,options={}){
 const {dark=false,fraction=1,route=true,technical=false,compact=false}=options;
 g.save();
 const {B,turn,paper,vector,b,font,pad,scale}=options.frame||planFrame(m,w,h,options);
 const {zoom=1,pan=[0,0],selection,mark,center=vector(b.c)}=options;
 const s=scale*zoom;
 const anchorPoint=paper(center);
 const draw=([x,y])=>[(x-anchorPoint[0])*s+w/2+pan[0],(y-anchorPoint[1])*s+h/2+pan[1]];
 const to=p=>draw(paper(p));
 const from=([x,y])=>plus(center,vector([(x-w/2-pan[0])/s,(y-h/2-pan[1])/s]));
 const strokes=dark?'#d6e6ec':'#204346',dim=dark?'#9aadb7':'#607e7b';
 const thin=Math.max(.9,s*.012);
 g.lineJoin='round';g.lineCap='round';
 if(!dark){
  const [x,y]=draw([b.x,b.z]);
  for(let i=0;i<b.w;i+=1)poly(g,[[x+s*i,y],[x+s*i,y+b.d*s]],null,'#dde6e2',1,false);
  for(let i=0;i<b.d;i+=1)poly(g,[[x,y+i*s],[x+b.w*s,y+i*s]],null,'#dde6e2',1,false);
 }
 poly(g,m.outline.map(to),dark?'#1c3741':'#fcfcfaf0',strokes,Math.max(2.2,s*.088));
 for(const b of m.blocks){
  const P=footprint(b).map(to);
  poly(g,P,dark?'#d1c5b4':'#cc644b',dark?'#f1c783':'#a34630',thin);
  if(b.type==='zone'){
   poly(g,[P[0],P[2]],null,'#fff',thin,false);poly(g,[P[1],P[3]],null,'#fff',thin,false);
   if(b.w*s>font*4&&b.d*s>font*2)text(g,uiText.keepClear,...to(b.c),font,'#fff','center',500,b.w*s*.9);
  }
 }
 for(const r of m.units){
  const tint=r.type==='counter'?'#304653':CATS[r.cat].color;
  const p=to(r.c);g.save();g.translate(...p);g.rotate(r.angle+turn);
  const L=r.w*s,D=r.d*s;
  const round=isRound(r);
  g.fillStyle=technical?'#23444f':tint;
  g.strokeStyle=technical?'#b6dadd':'#ffffffe6';g.lineWidth=thin;
  g.beginPath();
  if(options.overview&&Math.min(L,D)<4){
   g.fillStyle=m.review?.bad.has(r.id)?'#b52311':tint;
   g.fillRect(-L*.5,-D*.5,L,D);g.restore();continue;
  }
  if(round)g.arc(0,0,L/2,0,Math.PI*2);
  else g.rect(-L*.5,-D*.5,L,D);
  g.fill();g.stroke();
  if(isRound(r)){
   g.beginPath();g.arc(0,0,L*.37,0,2*Math.PI);g.strokeStyle='#fff';g.lineWidth=thin;g.stroke();
  }else if(r.fixture==='real_hook'||r.mount){
   for(let j=-2;j<=2;j++)poly(g,[[L*j/6,-D*.22],[L*j/6,D*.26]],null,'#fff',thin,false);
  }else if(r.type==='island')poly(g,[[-L*.5,0],[L*.5,0]],null,technical?'#bfdddf':'#ffffffaa',thin,false);
  if(!round&&technical&&s>25)for(let j=-1;j<2;j++)poly(g,[[j*L/4,-D*.5],[j*L/4,D*.5]],null,'#84a8b67d',thin*.6,false);
  for(const {along,cross,w,d} of r.ends||[]){
   g.fillStyle=technical?'#23444f':coral;
   g.fillRect((along-d*.5)*s,(cross-w*.5)*s,d*s,w*s);
  }
  if(m.review?.bad.has(r.id)){
   g.strokeStyle='#b52311';g.lineWidth=3;
   g.strokeRect(-L/2,-D/2,L,D);
   poly(g,[[-L/2,-D/2],[L/2,D/2]],null,'#b52311',2,false);
  }
  if(r.id===selection||mark&&m[mark]&&(m[mark].rack===r.id||m[mark].opposite===r.id)||options.highlight?.has(r.id)){
   g.strokeStyle='#ffab26';g.lineWidth=3;
   if(round){g.beginPath();g.arc(0,0,L/2+2,0,2*Math.PI);g.stroke()}
   else g.strokeRect(-L/2-2,-D/2-2,L+4,D+4);
  }
  const num=options.numbers?.get(r.id);
  if(num&&L>30&&D>14){
   g.rotate(-r.angle-turn);
   text(g,'#'+num,0,0,Math.min(14,D*.8),'#fff','center',700,Math.max(25,Math.min(L,D)*.92));
  }
  if(!technical&&r.type==='counter'&&L>font*2.2)text(g,uiText.till,0,1,Math.min(D*.58,font),'#fff','center',500,L*.94);
  g.restore();
 }
 const a=to([-m.door.width*.5,0]),c=to([m.door.width*.5,0]);
 poly(g,[a,c],null,dark?'#1e3543':'#f8fbfb',Math.max(4,s*.117),false);
 for(const d of (m.openings||[]).slice(1)){
  const p=to(d.center),edge=mul(paper(d.pad.U),d.width*s/2);
  poly(g,[minus(p,edge),plus(p,edge)],null,coral,Math.max(4,s*.11),false);
  if(!technical)text(g,uiText.exitLabel,p[0],p[1]-font,font,coral,'center',700,font*5);
 }
 for(const win of m.windows||[]){
  const p=to(win.center),edge=mul(paper(win.pad.U),win.width*s/2),line=[minus(p,edge),plus(p,edge)];
  poly(g,line,null,'#12709b',Math.max(5,s*.13),false);
  poly(g,line,null,'#d6f7ff',Math.max(1.7,s*.055),false);
 }
 const door=to([0,0]);
 for(const d of m.openings||[])if(d.glazed){
  const p=to(d.center),edge=mul(paper(d.pad.U),d.width*s/2),line=[minus(p,edge),plus(p,edge)];
  poly(g,line,null,coral,Math.max(5,s*.12),false);
  poly(g,line,null,'#c0f5ff',Math.max(2,s*.052),false);
 }
 if(m.tour&&route)routeLine(g,m.tour.path.map(to),s,fraction,dark);
 for(const sign of m.door.landing?[]:[-1,1]){
  g.save();g.translate(...(sign<0?a:c));g.rotate(turn);
  const v=sign===-1?1:-1;
  g.strokeStyle=coral;g.lineWidth=thin;g.beginPath();g.moveTo(0,0);g.lineTo(0,-s*m.door.width*.45);
  g.arc(0,0,s*m.door.width*.45,-Math.PI/2,v===1?0:-Math.PI,v<0);g.stroke();
  g.restore();
 }
 if(mark&&m[mark]){
  const {p,point,d}=m[mark],A=to(p),B=to(point),[x,y]=mix(A,B,.5);
  poly(g,[A,B],null,'#aa3016',3,false);
  for(const v of [A,B])tag(g,...v,4,'#aa3016','#fff',1.5);
  rounded(g,x-38,y-33,76,24,6,'#792812');
  text(g,d.toFixed(mark==='closest'?2:3)+' m',x,y-21,14,'#fff','center',700);
 }
 let entrance;
 if(!technical&&door[0]>=0&&door[0]<=w&&door[1]>=0&&door[1]<=h){
  g.font='700 '+font+'px '+FONT;
  const width=clamp(g.measureText(uiText.entrance).width+font*1.1,font*3.24,w*.65);
  const xx=clamp(door[0]+B[0]*(width/2+font*.35),width/2+2,w-width/2-2);
  const yy=clamp(door[1]+B[1]*font*1.26,font*.8,h-font*.8);
  entrance={x:xx,y:yy,w:width,h:font*1.52};
  rounded(g,xx-width/2,yy-font*.75,width,font*1.52,font*.4,'#b4481a');
  text(g,uiText.entrance,xx,yy,font,'white','center',700,width-font*.6);
 }
 const [x,y]=draw([b.x,b.z]);
 function dimension(X,Y,L,val,rotate=false){
  g.save();g.direction='ltr';g.translate(X,Y);if(rotate)g.rotate(-Math.PI/2);
  poly(g,[[0,-font*.25],[0,font*.25],[0,0],[L,0],[L,-font*.25],[L,font*.25]],null,dim,thin,false);
  text(g,Number(val.toFixed(2))+' m',L/2,-font*.77,font,dim,'center',700);g.restore();
 }
 dimension(x,y-font*.68,b.w*s,b.w);dimension(x-font*.68,y+b.d*s,b.d*s,b.d,true);
 g.restore();return {from,to,s,vector,entrance};
}

// 缩略图只作定位和返回全店。高亮范围来自当前画布反投影，不参与碰撞或导出。
export function overview(button,m,map,w,h,zoom,id){
 const {b}=planProjection(m);
 button.hidden=zoom<=1||Math.max(b.w,b.d)<2.4*Math.min(b.w,b.d)||button.parentElement.clientWidth<408||h<270||innerWidth<861;
 if(button.hidden)return;
 const c=button.querySelector('canvas'),g=c.getContext('2d');
 const vertical=b.d>b.w;
 button.classList.toggle('vertical',vertical);
 const a=c.clientWidth,d=c.clientHeight;if(!a||!d)return;
 fitView(g,a,d);
 const mini=drawPlan(g,m,a,d,{route:false,selection:id,thumbnail:true,compact:true,overview:true});
 const p=mini.to(map.from([0,0])),q=mini.to(map.from([w,h]));
 g.fillStyle='#08786924';g.strokeStyle=teal;g.lineWidth=2;
 const x=clamp(p[0],2,a-2),y=clamp(p[1],2,d-2);
 const dx=clamp(q[0],2,a-2)-x,dy=clamp(q[1],2,d-2)-y;
 g.fillRect(x,y,dx,dy);g.strokeRect(x,y,dx,dy);
}
export function flatBackground(g,w,h,night=false){
 const grad=g.createRadialGradient(w*.48,h*.38,0,w*.5,h*.57,Math.max(w,h)*.71);
 grad.addColorStop(0,night?'#324c56':'#f8faf8');grad.addColorStop(1,night?'#11212d':'#e4ebe9');
 g.fillStyle=grad;g.fillRect(0,0,w,h);
 const gap=Math.max(w,h)/38;
 g.lineWidth=.6;g.strokeStyle=night?'#e0f6ff0a':'#375f6109';
 g.beginPath();for(let x=w/2%gap;x<w;x+=gap){g.moveTo(x,0);g.lineTo(x,h)}
 for(let y=h/2%gap;y<h;y+=gap){g.moveTo(0,y);g.lineTo(w,y)}
 g.stroke();
}
