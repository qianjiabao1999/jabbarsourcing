import {accessories} from './drawn-layout.js';
import {UNASSIGNED} from './models.js';
import {uiText} from './uiText.js';
import {CATS,inside,edges,dist,norm,plus,minus,perpendicular,dot,mul,mix,clamp,touches} from './plan.js';
// 行走网格只在店内建立。避开货架、收银台、柱子与禁放区。
// 不可到达的分区不作为快捷参观点，不能用直线穿过障碍物。
export function routeMap(m,accessOnly=false){
 const b=m.box,step=Math.max(.142,Math.min(.24,Math.max(b.w,b.d)/225));
 const W=Math.ceil(b.w/step),H=Math.ceil(b.d/step),size=W*H;
 const world=k=>[b.x+(k%W+.5)*step,b.z+(Math.floor(k/W)+.5)*step];
 const grid=p=>[clamp(Math.floor((p[0]-b.x)/step),0,W-1),clamp(Math.floor((p[1]-b.z)/step),0,H-1)];
 const open=new Uint8Array(size),area=m.outline;
 const shelters=m.units.concat(m.blocks,m.drawn?m.units.flatMap(accessories):[]);
 const margin=Math.max(.21,step*.63);
 const perimeter=edges(area);
 const region=area.map(([x,y])=>[x,y]);
 const vectors=perimeter.map(([[x,y],[u,v]])=>{
  const dx=u-x,dy=v-y;
  return {x,y,dx,dy,inv:1/(dx*dx+dy*dy||1)};
 });
 const roomAt=([x,y],buffer)=>{
  for(const v of vectors){
   const dx=x-v.x,dy=y-v.y;
   const t=clamp((dx*v.dx+dy*v.dy)*v.inv,0,1);
   if((dx-v.dx*t)**2+(dy-v.dy*t)**2<buffer*buffer)return false;
  }
  return true;
 };
 const obstacles=shelters.map(r=>({...r,w:r.w+margin*2,d:r.d+margin*2}));
 for(let k=0;k<size;k++){
  const p=world(k);
  let ok=false;
  for(const [[x,y],[a,v]] of perimeter){
   if((y>p[1])!==(v>p[1])&&p[0]<(a-x)*(p[1]-y)/(v-y)+x)ok=!ok;
  }
  if(ok)open[k]=1;
 }
 for(const r of obstacles){
  const radius=(r.w+r.d)*.5+.01;
  const [l,t]=grid(minus(r.c,[radius,radius])),[a,z]=grid(plus(r.c,[radius,radius]));
  for(let y=t;y<=z;y++)for(let x=l;x<=a;x++){
   const i=y*W+x;if(open[i]&&touches(world(i),r))open[i]=0;
  }
 }
 for(let k=0;k<size;k++)if(open[k]){
  const x=k%W,y=Math.floor(k/W),a=world(k);
  if(x===0||x===W-1||y===0||y===H-1||!roomAt(a,margin))open[k]=0;
 }
 function closest(p,values){
  const [x0,y0]=grid(p);
  let best=-1,score=1e9;
  for(let r=0;r<Math.max(W,H)&&r*step<score+step;r++){
   for(let y=Math.max(0,y0-r);y<=Math.min(H-1,y0+r);y++){
    for(let x=Math.max(0,x0-r);x<=Math.min(W-1,x0+r);x++){
     if(Math.abs(y-y0)!==r&&Math.abs(x-x0)!==r)continue;
     const k=y*W+x;if(!values[k])continue;
     const d=dist(p,world(k));if(d<score){best=k;score=d}
    }
   }
  }
  return best;
 }
 const start=closest([0,-.53],open),queue=new Int32Array(size);
 function explore(from){
  const seen=new Uint8Array(size),prev=new Int32Array(size).fill(-1);
  let i=0,N=1;seen[from]=1;queue[0]=from;
  while(i<N){
   const v=queue[i++];
   for(const off of [-W,-1,1,W]){
    const u=v+off;
    if(open[u]&&!seen[u]){seen[u]=1;queue[N++]=u;prev[u]=v}
   }
  }
  return {prev,seen};
 }
 const noTour={spots:[],path:[],length:0};
 if(start===-1||dist(world(start),[0,0])>1.65)return accessOnly?()=>false:noTour;
 const {seen}=explore(start),eye=world(start);
 const solids=shelters.map(r=>({...r,w:r.w+.34,d:r.d+.34}));
 // 以 1 米网格索引实际阻挡范围；大型店内每个采样点只需检查周边货架。
 const cells=new Map();
 const key=(x,z)=>x*512+z;
 for(const r of solids){
  const [x,z]=r.c;
  const [u,v]=r.U.map(Math.abs);
  const dx=(u*r.w+v*r.d)*.5,dz=(u*r.d+v*r.w)*.5;
  for(let a=Math.floor(x-dx);a<=Math.floor(x+dx);a++)for(let j=Math.floor(z-dz);j<=Math.floor(z+dz);j++){
   const k=key(a,j);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(r);
  }
 }
 const canStand=p=>inside(region,p)&&roomAt(p,.17)&&!cells.get(key(Math.floor(p[0]),Math.floor(p[1])))?.some(r=>touches(p,r));
 function visible(a,c){
  const n=Math.max(1,Math.ceil(dist(a,c)/.085));
  for(let i=1;i<n;i++)if(!canStand(mix(a,c,i/n)))return false;
  return true;
 }
 // 与漫游使用同一网格。不以分区中任意一架能到达，代替逐架判断。
 // 货架正面的左、中、右各试一个站位；只接受连通且中间没有隔断的站位。
 if(accessOnly)return r=>{
  const v=perpendicular(r.U);
  const sides=r.type==='wall'?[v]:[v,mul(v,-1)];
  if(r.type==='counter'||r.drawing==='round'||r.drawing==='table'||r.fixture&&!r.fixture.endsWith('center')&&r.type==='island')sides.push(r.U,mul(r.U,-1));
  for(const dir of sides){
   const face=Math.abs(dot(dir,v))>.5,depth=face?r.d:r.w,span=face?r.w:r.d;
   for(const t of [0,-.33,.33]){
    const edge=plus(plus(r.c,mul(dir,depth/2)),mul(perpendicular(dir),t*span));
    const [gx,gy]=grid(plus(edge,mul(dir,margin+step*.62)));
    for(let y=Math.max(0,gy-1);y<=Math.min(H-1,gy+1);y++)for(let x=Math.max(0,gx-1);x<=Math.min(W-1,gx+1);x++){
     const k=y*W+x;if(!seen[k])continue;
     const p=world(k);
     if(dot(minus(p,edge),dir)>=margin-.001&&visible(plus(edge,mul(dir,.18)),p))return true;
    }
   }
  }
  return false;
 };
 // 静止点和横移镜头都要给取景留出前景空间，不能仅保证相机中心可通行。
 function cameraSafe(p,target){
  const forward=norm(minus(target,p)),side=perpendicular(forward);
  for(const s of [1,-1])for(const x of [.11,.42,.72]){
   if(!canStand(plus(p,plus(mul(forward,x),mul(side,s*(.16+.63*x))))))return false;
  }
  return true;
 }
 function walk(from,end){
  if(from===end)return [];
  const {prev}=explore(from),path=[];
  for(let k=end;k!==-1;k=prev[k])path.unshift(world(k));
  const rr=[];
  for(let i=0;i<path.length-1;){
   let j=path.length-1;
   while(j>i+1&&!visible(path[i],path[j]))j--;
   rr.push(path[j]);i=j;
  }
  return rr;
 }
 const R=b.x+b.w,Z=b.z+b.d;
 // 主通道、后区、侧通道、收银、出口；依照实际可走区域连接。
 const corners=[[0,Z-2.12],[b.x+1.26,Z-2.12],[b.x+1.26,b.z+1.10],[R-1.26,b.z+1.10],[R-1.26,Z-2.12],[0,Z-2.12]];
 const way=[eye];let last=start;
 for(const p of corners.concat([eye])){
  const end=closest(p,seen);
  if(end<0)continue;
  way.push(...walk(last,end));last=end;
 }
 const spots=[{name:uiText.entrance,title:'ENTRANCE',p:eye,yaw:0,pitch:-.095,target:[0,Math.min(-1,b.z+.65)]}];
 const groups=new Map();
 for(const r of m.units){
  const key=r.type==='counter'?-1:r.cat;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(r);
 }
 for(const [key,list] of [...groups].sort(([a],[b])=>a-b)){
  let candidate=null;
  // 路网和逐柜可达性仍全量计算；为漫游挑选代表机位不必把几千个同款柜逐个试拍。
  const sample=list.length>90?list.filter((r,i)=>i%Math.ceil(list.length/60)===0||
    r.fixture&&r.type==='island'&&r.fixture!=='real_center'&&i%Math.ceil(list.length/600)===0):list;
  for(const r of sample){
   const V=perpendicular(r.U),U=r.U;
   const vectors=r.type==='island'?[V,mul(V,-1),U,mul(U,-1)]:r.type==='counter'?[V,mul(V,-1),mul(U,-1)]:[V];
   for(const dir of vectors)for(const scale of [0,-1,1]){
    const deep=Math.abs(dot(V,dir))>.5?r.d:r.w;
    const f=plus(r.c,mul(dir,deep/2));
    const prefer=r.type==='counter'?1.75:r.type==='island'?1.62:1.55;
    const dest=plus(f,plus(mul(dir,prefer),mul(perpendicular(dir),scale*1.11)));
    const [gx,gy]=grid(dest);
    if(!seen[gy*W+gx]&&dist(dest,world(gy*W+gx))>.5)continue;
    let at=-1,best=1e6;
    for(let y=-3;y<=3;y++)for(let x=-3;x<=3;x++){
     if(gx+x<0||gx+x>=W)continue;
     const j=(gy+y)*W+gx+x;
     if(!seen[j])continue;const d2=dist(dest,world(j));if(d2<best){at=j;best=d2}
    }
    if(at===-1||best>1.02)continue;
    const p=world(at),v=minus(p,f),depth=dot(v,dir);
    if(depth<.68||!visible(plus(f,mul(dir,.205)),p))continue;
    const dd=dist(p,r.c);
    const score=(r.exhibit||r.fixture&&r.type==='island'&&r.fixture!=='real_center'?3.1:r.type==='wall'?1.02:.86)+(cameraSafe(p,r.c)?1.35:0)-Math.abs(prefer-depth)*.75+Math.abs(scale)*.31-Math.abs(dd-2)*.27;
    if(candidate&&candidate.score>=score)continue;
    const target=mix(r.c,f,.42);
    candidate={p,key,target,score,unit:r.id,name:key<0?uiText.checkoutZone:CATS[key].name,title:key<0?'CHECKOUT':CATS[key].title,
      yaw:Math.atan2(target[0]-p[0],p[1]-target[1]),pitch:Math.atan2((r.exhibit?1.11:r.type==='counter'?.96:r.type==='wall'?1.35:1.09)-1.59,dd)};
   }
  }
  if(candidate)spots.push(candidate);
 }
 // 入口依据图纸推测，可能朝向墙面。只从入口可达的站位取景，沿主轴寻找
 // 有纵深、左右均有货品的通道；不穿透隔断、柱子或空柜来计算商品可见性。
 // 独立选择可达的正面机位，不把品类导览镜头复制为近景。优先指定柜，再考虑附近挂摆架。
 function closeUp(id,from=eye){
  const allowed=r=>r.type!=='counter'&&r.cat!==UNASSIGNED;
  const rank=r=>r.id===id?0:r.mount||r.fixture==='real_hook'?1:2;
  const racks=m.units.filter(allowed).sort((a,b)=>rank(a)-rank(b)||dist(from,a.c)-dist(from,b.c));
  for(const r of racks.slice(0,32)){
   const v=perpendicular(r.U);
   const faces=r.type==='wall'?[v]:[v,mul(v,-1)].sort((a,b)=>dot(minus(r.c,from),minus(a,b)));
   for(const dir of faces)for(const offset of [0,-.22,.22])for(const d of [1.08,.93,.8,.68,.57,.47,.37]){
    const edge=plus(plus(r.c,mul(dir,r.d/2)),mul(r.U,r.w*offset));
    const p=plus(edge,mul(dir,d)),[gx,gy]=grid(p);
    if(gx<0||gx>=W||gy<0||gy>=H||!seen[gy*W+gx]||!canStand(p)||!visible(plus(edge,mul(dir,.18)),p))continue;
    const target=plus(r.c,mul(dir,r.d*.28));
    const y=r.mount?r.mount.first+(r.mount.rows-1)*r.mount.hookStep*.25-.12:r.size*.57;
    return {unit:r.id,name:uiText.goodsClose,close:true,p,target,yaw:Math.atan2(target[0]-p[0],p[1]-target[1]),
     pitch:Math.atan2(y-1.59,dist(p,target)),zoom:d<.75?.9:1.06};
   }
  }
 }
 let featured=0;
 if(m.drawn){
  const stocked=new Set(m.units.filter(r=>r.type!=='counter'&&r.cat!==UNASSIGNED).map(r=>r.id));
  const close=spots.filter(s=>stocked.has(s.unit)).sort((a,b)=>b.score-a.score)[0];
  const U=m.U||[1,0],axis=Math.atan2(U[0],-U[1]);
  let aisle;
  function ray(p,yaw){
   const f=[Math.sin(yaw),-Math.cos(yaw)];
   for(let d=.32;d<=8;d+=.14){
    const q=plus(p,mul(f,d));
    if(!inside(region,q)||!roomAt(q,.12))return {d};
    const hit=cells.get(key(Math.floor(q[0]),Math.floor(q[1])))?.find(r=>touches(q,r));
    if(hit)return {d,rack:stocked.has(hit.id)?hit.id:null};
   }
   return {d:8};
  }
  if(close)for(const {p} of spots)for(let j=0;j<4;j++)for(const tilt of [0,.17,-.17]){
   const yaw=axis+j*Math.PI/2+tilt,dir=[Math.sin(yaw),-Math.cos(yaw)];
   const target=plus(p,mul(dir,3.6));
   if(!cameraSafe(p,target))continue;
   const center=ray(p,yaw);
   if(center.d<2.4)continue;
   const sides=[-.52,-.28,.28,.52].map(x=>ray(p,yaw+x));
   const hits=sides.filter(r=>r.rack&&r.d>=1&&r.d<6);
   if(hits.length<2)continue;
   const score=hits.length+new Set(hits.map(x=>x.rack)).size*.7+center.d*.23;
   if(!aisle||score>aisle.score)aisle={name:uiText.mainAisle,p,target,yaw,pitch:-.14,score};
  }
  if(close){
   const near=closeUp()||{...close,name:uiText.goodsClose,key:undefined,close:true,zoom:1.35,pitch:close.pitch-.16};
   spots.splice(1,0,...(aisle?[aisle,near]:[near]));featured=1;
  }
 }
 const length=way.slice(1).reduce((s,p,i)=>s+dist(way[i],p),0);
 const path=length>2.15?way:[];
 return {spots,featured,path,length,canStand,visible,cameraSafe,closeUp};
}

export function along(path,value){
 const seg=path.slice(1).map((p,i)=>dist(p,path[i]));
 const len=seg.reduce((a,b)=>a+b,0);let left=clamp(value,0,1)*len;
 const points=path.length?[path[0]]:[];
 for(let i=0;i<seg.length;i++){
  if(left<=seg[i]){points.push(mix(path[i],path[i+1],left/(seg[i]||1)));break;}
  left-=seg[i];points.push(path[i+1]);
 }
 return points;
}
