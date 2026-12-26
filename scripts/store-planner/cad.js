import {MAX_AREA,MAX_RACKS} from './limits.js';
// 只有尺寸链和实物边线同时成立时才进入原图模式。计算全部在本机进行，
// 不保存 PDF 文件名、原始文字、图片或操作流。
import {checkoutMark,pairedLeaves,roomLabels} from './cad-details.js';
import {dimensionScale} from './dimension-scale.js';
import {stairBays} from './cad-stairs.js';
import {cabinetMarks} from './cabinet-marks.js';
import {measuredRooms,perimeter,separate} from './cad-boundary.js';
import {bounds,validate,signed,site,overlap,fits,edges,dist,minus,mix,norm,plus,mul,perpendicular,rectOf,inside,dot} from './plan.js';

const rack=(r,k)=>({c:[r.x,r.y],U:[r.u,r.v],w:r.w*k,d:r.d*k});
function obstacles({boxes,words,lines},P,k,racks,landings){
 const out=[],limits=bounds(P),walls=edges(P);
 function reserve(x,y,w,d,split=false,post=false){
  if(out.length>=192||Math.min(w,d)<.075*k||!inside(P,[x,y]))return;
  // 建筑柱在周边常跨过内墙线，只保留室内部分。
  let left=Math.max(limits.x,x-w/2),top=Math.max(limits.z,y-d/2);
  let right=Math.min(limits.x+limits.w,x+w/2),bottom=Math.min(limits.z+limits.d,y+d/2);
  for(const [a,b] of walls){
   if(a[0]===b[0]&&(a[1]-y)*(b[1]-y)<=0){
    if(a[0]<x)left=Math.max(left,a[0]);else right=Math.min(right,a[0]);
   }
   if(a[1]===b[1]&&(a[0]-x)*(b[0]-x)<=0){
    if(a[1]<y)top=Math.max(top,a[1]);else bottom=Math.min(bottom,a[1]);
   }
  }
  w=right-left;d=bottom-top;
  if(Math.min(w,d)<k*.074)return;
  x=left+w/2;y=top+d/2;
  const r={c:[x,y],w,d,U:[1,0]};
  if(!fits(P,r,-.002*k))return;
  const occupied=racks.filter(q=>overlap(r,q,-.035*k));
  // 柜体和柱是两种独立证据。保留实心柱，即使原图柜压在上面，由复核面板报告冲突。
  if(post&&occupied.some(q=>{
   const dw=Math.abs(q.U[0])*q.w+Math.abs(q.U[1])*q.d;
   const dd=Math.abs(q.U[0])*q.d+Math.abs(q.U[1])*q.w;
   return dist(r.c,q.c)<.018*k&&Math.abs(dw-w)<.025*k&&Math.abs(dd-d)<.025*k;
  }))return;
  if(occupied.length&&!post){
   if(split&&occupied.every(q=>Math.abs(q.U[1])<.01&&q.d<k*.48)){
    // 若柜位画在隔间前，柜背后的空隙才是禁放区，柜前必须可通行。
    const lo=Math.min(...occupied.map(q=>q.c[1]-q.d/2));
    const hi=Math.max(...occupied.map(q=>q.c[1]+q.d/2));
    if(lo-top>k*.5&&lo-top<bottom-hi)reserve(x,(top+lo)/2,w,lo-top);
    if(bottom-hi>k*.5&&lo-top>bottom-hi)reserve(x,(bottom+hi)/2,w,bottom-hi);
   }
   return;
  }
  if(out.some(b=>Math.abs(b[0]-left)+Math.abs(b[1]-top)+Math.abs(b[2]-right)+Math.abs(b[3]-bottom)<.03*k))return;
  out.push([x-w/2,y-d/2,x+w/2,y+d/2]);
 }
 for(const b of boxes){
  const {w,h,x,y}=b;
  if(!b.closed||b.arc)continue;
  const length=Math.max(w,h)/k,depth=Math.min(w,h)/k;
  if(b.solid&&(length<1.55&&depth>=.18||depth<.48&&length>1.55))reserve(x,y,w,h,false,depth>=.18&&length<=1.25&&depth/length>=.65);
  // 无标注的大型矩形保留空地，不猜测为可询价商品。
  else if(!b.solid&&depth>=.6&&depth<=1.4&&length>3.3&&length<6.5)reserve(x,y,w,h);
 }
 stairBays(lines,k,reserve,landings);
 const rooms=words.filter(p=>/^(办公(?:室|区域|区)?|仓库|仓储区|office|stockroom|storage)$/i.test(p.t)&&inside(P,[p.x,p.y])).slice(0,12);
 for(const p of rooms){
  const box=[-Infinity,-Infinity,Infinity,Infinity];
  for(const l of lines){
   if(l.l<k*1.8)continue;
   if(Math.abs(l.u)<.01&&Math.abs(l.y-p.y)<l.l/2){
    if(l.x<p.x)box[0]=Math.max(box[0],l.x);
    else box[2]=Math.min(box[2],l.x);
   }
   if(Math.abs(l.v)<.01&&Math.abs(l.x-p.x)<l.l/2+.4*k){
    if(l.y<p.y)box[1]=Math.max(box[1],l.y);
    else box[3]=Math.min(box[3],l.y);
   }
  }
  const r=rectOf(box);
  if(Math.min(r.w,r.d)>1.3*k&&Math.max(r.w,r.d)<16*k)reserve(...r.c,r.w,r.d);
 }
 return out;
}

// 沿墙找没有柜子、立柱或内隔墙的连续开口。若只有墙柜缺口而没有门弧，
// 仍作为候选而非真实入口，交给使用者移位、定宽、确认。
function entrance(P,blocks,racks,k,lines,landings=[]){
 const occupied=blocks.map(rectOf),sign=Math.sign(signed(P));
 let best;
 for(const [edge,[a,b]] of edges(P).entries()){
  const length=dist(a,b)/k;
  if(length<.7)continue;
  const U=mul(norm(minus(b,a)),sign),V=perpendicular(U);
  const intervals=[];
  for(const l of lines){
   if(l.l<.36*k||Math.abs(l.u*V[0]+l.v*V[1])>.02)continue;
   const delta=minus([l.x,l.y],a);
   if(Math.abs(dot(delta,V))>.075*k)continue;
   const mid=dot(delta,U)*sign/k;
   intervals.push([mid-l.l/k/2,mid+l.l/k/2]);
  }
  const cuts=[[0,0],[length,length]];
  const span=(r,u)=>(Math.abs(dot(r.U,u))*r.w+Math.abs(dot(perpendicular(r.U),u))*r.d)/2;
  for(const r of [...occupied,...racks]){
   const delta=minus(r.c,a),z=dot(delta,V),depth=span(r,V);
   if(z-depth>1.47*k||z+depth<-.03*k)continue;
   const mid=dot(delta,U)*sign/k,width=span(r,U)/k;
   cuts.push([mid-width-.031,mid+width+.031]);
  }
  // 先找外墙本身的断口，其次才考虑连续墙上的柜间空位。
  for(const [bonus,segments] of [[3,cuts.concat(intervals)],[0,cuts]]){
   let last=0;
   for(const [lo,hi] of segments.sort((l,r)=>l[0]-r[0])){
    const gap=Math.min(length,lo)-last;
    if(gap>=.65){
     const t=(last+gap/2)/length,fixed=Math.min(1.9,Math.floor(gap*100)/100);
     const pad={c:plus(mix(a,b,t),mul(V,.72*k)),w:fixed*k,d:1.44*k,U};
     const score=bonus+fixed-Math.abs(t-.5)*.245;
     if((!best||score>best.score)&&fits(P,pad,-.012*k))best={edge,t,fixed,score};
    }
    last=Math.max(last,hi);
    if(last>=length)break;
   }
  }
 }
 if(best)return {edge:best.edge,t:best.t,fixed:best.fixed};
 for(const [a,b] of landings){
  const U=norm(minus(b,a)),w=dist(a,b),pad={c:plus(mix(a,b,.5),mul(perpendicular(U),.72*k)),w,d:1.44*k,U};
  if(!fits(P,pad)||[...occupied,...racks].some(r=>overlap(r,pad,.03*k)))continue;
  return {edge:-1,t:.5,landing:[...a,...b],ratio:1};
 }
 // 若图中连最小通道也放不下，先避开结构，保留所有原柜并标出冲突。
 if(racks.length)return entrance(P,blocks,[],k,lines);
}

// 连续柜常只标第一节。只找同方向、等尺寸、边缘相接的闭合矩形；
// 单个相似图形、填色柱、端头、套框不计入。仅作待确认建议，不生成采购量。
function repeated(page,P,k,marks,capacity){
 if(capacity<1||P.length>64)return [];
 const rows=new Map(),key=(x,y)=>Math.round(x/k*100)+':'+Math.round(y/k*100);
 const labelled=new Map(marks.map(r=>[key(r.x,r.y),r]));
 const occupied=new Set(labelled.keys());
 for(const b of page.boxes){
  if(!b.closed||b.solid||b.arc||b.corners!==4)continue;
  const turn=b.w<b.h,w=Math.max(b.w,b.h)/k,d=Math.min(b.w,b.h)/k;
  if(w<.55||w>1.5||d<.29||d>.95||w-d<.12||!inside(P,[b.x,b.y]))continue;
  const id=[+turn,Math.round(w*100),Math.round(d*100),Math.round((turn?b.x:b.y)/k*50)].join(':');
  if(!rows.has(id))rows.set(id,[]);
  rows.get(id).push({b,w,d,turn,x:turn?b.y:b.x});
 }
 const out=[];
 for(const row of rows.values()){
  row.sort((a,b)=>a.x-b.x);
  const group=[];
  const save=()=>{
   if(group.length<3)return;
   const sample=group.find(({b})=>labelled.has(key(b.x,b.y)));
   const ref=sample&&labelled.get(key(sample.b.x,sample.b.y));
   if(ref&&(!['island','wall'].includes(ref.kind)||Math.abs(ref.w-sample.w)>.03||Math.abs(ref.d-sample.d)>.03))return;
   const run=out.length;
   for(const {b,w,d,turn} of group){
    const id=key(b.x,b.y);
    if(occupied.has(id))continue;
    const r={run,x:b.x,y:b.y,w:+w.toFixed(3),d:+d.toFixed(3),kind:d<.47?'wall':'island',u:turn?0:1,v:turn?1:0};
    if(ref)Object.assign(r,{u:ref.u,v:ref.v,w:ref.w,d:ref.d,kind:ref.kind});
    if(!fits(P,rack(r,k),-.001*k))continue;
    occupied.add(id);out.push(r);
   }
  };
  for(const item of row){
   const prev=group.at(-1);
   if(prev&&item.x-prev.x<k*.03)continue;
   if(prev&&Math.abs((item.x-prev.x)/k-prev.w)>.085){save();group.length=0}
   group.push(item);
  }
  save();
  if(out.length>capacity)return [];
 }
 return out;
}
function zone(page,section,scale,factor,excluded,remaining){
 const P=section.P||perimeter(page,section,scale),{k}=scale;
 if(validate(P)||section.list.some(r=>!inside(P,[r.x,r.y])))return;
 const area=Math.round(Math.abs(signed(P))/k/k*10)/10;
 if(area>MAX_AREA){
  if(Number.isFinite(area))excluded.push(area);
  return;
 }
 if(area<8)return;
 const racks=section.list.map(r=>rack(r,k));
 const landings=[],blocks=obstacles(page,P,k,racks,landings);
 const door=entrance(P,blocks,racks,k,page.lines,landings);
 if(!door)return;
 const {x,z:y,w,d}=bounds(P);
 const margin=Math.max(8/factor,k*.7);
 const start=(n,low)=>Math.floor(Math.max(0,n-margin,low)*factor);
 const end=(n,high)=>Math.ceil(Math.min(n+margin,high)*factor);
 const {left,top,right,bottom}=section.box,ox=start(x,left),oy=start(y,top);
 const rect=[ox,oy,end(x+w,right)-ox,end(y+d,bottom)-oy];
 if(rect.some(n=>!Number.isInteger(n)||n<0||n>2400)||!rect[2]||!rect[3])return;
 const pos=(n,i)=>n*factor-(i%2?oy:ox);
 if(door.landing)door.landing=door.landing.map(pos);
 const marks=section.list.map(r=>({...r,x:pos(r.x,0),y:pos(r.y,1)}));
 const part={area,rect,outline:P.map(p=>p.map(pos)),blocks:blocks.map(b=>b.map(pos)),door,marks};
 const opening=pairedLeaves(page,P,k,door);
 if(opening){door.t=opening.t;door.fixed=opening.fixed;part.swing=opening.depth}
 const till=checkoutMark(page,P,k,racks,blocks.map(rectOf));
 if(till)part.till={...till,x:pos(till.x,0),y:pos(till.y,1)};
 const candidates=repeated(page,P,k,section.list,remaining.n);
 if(candidates.length){
  part.candidates=candidates.map(r=>({...r,x:pos(r.x,0),y:pos(r.y,1)}));
  remaining.n-=candidates.length;
 }
 try{site(part,{area})}catch{return}
 return part;
}

// 标题栏可能写的是合同面积、某层面积或多区总数。只提取带面积单位的
// 数值供本机对照，不用于缩放、划分楼层或生成询价内容。
function references(words){
 const values=new Set();
 for(const {t} of words){
  const found=t.match(/(?:^|[^\d.,*])(\d{1,5}(?:[.,]\d{1,2})?)(?:平方米|平米|平(?![面方])|m2|sqm)(?![\dA-Za-z])/i);
  if(!found)continue;
  const area=Number(found[1].replace(',','.'));
  if(area>=8&&area<=MAX_AREA)values.add(area);
 }
 return values.size&&values.size<=4?[...values]:undefined;
}
export function recognize(page,factor){
 if(!page||!Number.isFinite(factor)||factor<=0)return;
 const scale=dimensionScale(page);
 if(!scale)return;
 const labels=cabinetMarks(page,scale.k);
 if(!labels)return;
 // 有双向尺寸和闭合墙线时，先尊重整间店的外轮廓。少量柜位不能充当外墙；
 // 同一页可以同时有原柜区和空场区，分别按本区证据决定排法。
 const rooms=measuredRooms(page,scale);
 let groups=[];
 if(rooms.length&&labels.hits.every(r=>rooms.some(room=>inside(room.P,[r.x,r.y])))){
  groups=rooms.map(room=>{
   const list=labels.hits.filter(r=>inside(room.P,[r.x,r.y]));
   return {...room,list:list.some(r=>r.kind!=='end')?list:[]};
  });
 }else if(labels.hits.length>=4&&labels.hits.length>=labels.missed.length){
  groups=separate(labels.hits,scale.k,page.width,page.height);
 }
 const excluded=[],remaining={n:MAX_RACKS-labels.hits.length};
 const parts=groups.map(group=>zone(page,group,scale,factor,excluded,remaining)).filter(Boolean);
 // 两块独立图纸按阅读方向命名。仅在楼梯为唯一候选入口时推测楼层，允许在校图时改正。
 if(parts.length===2){
  const [a,b]=parts;
  if(!!a.door.landing!==!!b.door.landing){
   for(const part of parts)part.role=part.door.landing?'upperFloor':'lowerFloor';
  }else if(a.rect[0]+a.rect[2]<=b.rect[0]||b.rect[0]+b.rect[2]<=a.rect[0]){
   a.role=a.rect[0]<b.rect[0]?'leftZone':'rightZone';
   b.role=a.role==='leftZone'?'rightZone':'leftZone';
  }
 }
 if(!parts.length&&!excluded.length)return;
 roomLabels(page,parts,scale.k,factor);
 const skipped=labels.hits.length+labels.missed.length-parts.reduce((s,p)=>s+p.marks.length,0);
 return {parts,active:0,fit:'auto',original:!!parts[0]?.marks.length,dimensions:scale.matched.length,skipped,references:references(page.words),
  ...(excluded.length?{excluded}:{})};
}
